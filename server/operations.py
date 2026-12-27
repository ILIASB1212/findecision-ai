"""Metadata-only telemetry and optional integrity-checked process-scoped demo cache."""

import hashlib
import hmac
import json
import logging
import os
import secrets
import time
from contextlib import ExitStack, contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from queue import Full, Queue
from threading import Thread
from typing import Any
from uuid import uuid4

from dotenv import dotenv_values
from redis.asyncio import Redis
from redis.exceptions import RedisError

from .models import POLICY, VERSION, Case

# Read configuration without exporting credentials into child environments.
_env = dotenv_values(Path(__file__).parents[1] / ".env", interpolate=False)


def setting(key: str, default: str = "") -> str:
    return os.getenv(key, _env.get(key) or default)


def enabled(key: str, default: str = "false") -> bool:
    return setting(key, default).lower() in {"true", "1", "yes"}


audit = logging.getLogger("findecision")
if not audit.handlers:
    audit.addHandler(logging.StreamHandler())
audit.propagate = False
audit.setLevel(logging.INFO)
fire: Any = None
smith: Any = None


delivery = {"logfire": "off", "langsmith": "off"}


def logfire_response(helper: Any):
    if not helper.response.ok:
        delivery["logfire"] = "error"
    elif helper.response.request.method == "POST":
        delivery["logfire"] = "accepted"
    if helper.warning_header or not helper.response.ok:
        audit.warning('{"error_category":"logfire_response"}')


class RunExporter:
    """Keep slow or unreachable tracing services off the ASGI event loop."""

    def __init__(self, client: Any):
        self.client = client
        self.queue: Queue[dict[str, Any] | None] = Queue(maxsize=128)
        self.worker = Thread(target=self._send, daemon=True, name="langsmith-export")
        self.worker.start()

    def create_run(self, **kwargs):
        self.queue.put_nowait(kwargs)

    def _send(self):
        while (run := self.queue.get()) is not None:
            try:
                self.client.create_run(**run)
                delivery["langsmith"] = "accepted"
            except Exception:
                delivery["langsmith"] = "error"
                audit.warning('{"error_category":"langsmith_export"}')
        try:
            self.client.close()
        except Exception:
            audit.warning('{"error_category":"langsmith_close"}')

    def flush(self):
        self.queue.put(None, timeout=0.2)
        self.worker.join(timeout=2)
        if self.worker.is_alive():
            audit.warning('{"error_category":"langsmith_flush_timeout"}')


def configure():
    global fire, smith
    fire = smith = None
    remote = enabled("ENABLE_REMOTE_TELEMETRY")
    delivery.update(logfire="off", langsmith="off")
    if not remote:
        audit.warning('{"event":"remote_telemetry_disabled"}')
    # Avoid dumping exporter diagnostics containing request details.
    logging.getLogger("langsmith").setLevel(logging.CRITICAL)
    try:
        import logfire

        token = setting("LOGFIRE_TOKEN") if remote else ""
        fire = logfire.configure(
            local=True,
            send_to_logfire=bool(token),
            token=token or None,
            service_name="findecision",
            console=logfire.ConsoleOptions(
                show_project_link=False, colors="never", verbose=True, include_attributes=False
            )
            if enabled("LOGFIRE_CONSOLE", "true")
            else False,
            metrics=False,
            inspect_arguments=False,
            advanced=logfire.AdvancedOptions(server_response_hook=logfire_response),
        )
        if token:
            delivery["logfire"] = "configured"
        elif remote:
            audit.warning('{"error_category":"missing_logfire_token"}')
        fire.info("FinDecision started", remote_export=bool(token))
    except Exception:
        delivery["logfire"] = "error"
        audit.warning('{"error_category":"logfire_setup"}')
    if remote and enabled("LANGSMITH_TRACING") and setting("LANGSMITH_API_KEY"):
        try:
            from langsmith import Client
            from urllib3.util import Retry

            smith = RunExporter(
                Client(
                    api_key=setting("LANGSMITH_API_KEY"),
                    api_url=setting("LANGSMITH_ENDPOINT") or None,
                    auto_batch_tracing=False,
                    retry_config=Retry(total=0),
                    timeout_ms=1500,
                    omit_traced_runtime_info=True,
                    hide_inputs=True,
                    hide_outputs=True,
                )
            )
            delivery["langsmith"] = "configured"
        except Exception:
            delivery["langsmith"] = "error"
            audit.warning('{"error_category":"langsmith_setup"}')
    elif remote:
        audit.warning('{"event":"langsmith_disabled_or_key_missing"}')
    audit.info(json.dumps({"event": "telemetry_setup", **delivery}))


def flush():
    try:
        if fire and not fire.force_flush(timeout_millis=2000):
            audit.warning('{"error_category":"logfire_flush_timeout"}')
    except Exception:
        audit.warning('{"error_category":"logfire_flush"}')
    try:
        if smith:
            smith.flush()
    except Exception:
        audit.warning('{"error_category":"langsmith_flush"}')


@contextmanager
def span(label: str, **fields):
    # Close without passing exceptions into the SDK. Validation errors may contain inputs.
    stack = ExitStack()
    active = None
    try:
        if fire:
            active = stack.enter_context(fire.span(label, **fields))
    except Exception:
        audit.warning('{"error_category":"logfire_span"}')
    try:
        yield active
    finally:
        try:
            stack.close()
        except Exception:
            audit.warning('{"error_category":"logfire_close"}')


def annotate(active: Any, status: int, **fields):
    if active is None:
        return
    try:
        active.set_attributes({"status": status, **fields})
        if status >= 400 or fields.get("cache") == "unavailable":
            active.set_level("error" if status >= 500 else "warn")
    except Exception:
        audit.warning('{"error_category":"logfire_attributes"}')


def record(
    request_id: str,
    tool: str,
    started: float,
    status: int,
    cache: str,
):
    elapsed = round((time.perf_counter() - started) * 1000, 3)
    category = {
        401: "session",
        403: "access",
        404: "unknown",
        413: "size",
        422: "validation",
        429: "limit",
        504: "timeout",
    }.get(status, "service" if status >= 400 else None)
    event = dict(
        request_id=request_id,
        tool=tool,
        duration_ms=elapsed,
        status=status,
        cache=cache,
        error_category=category,
    )
    level = (
        "error" if status >= 500 else "warn" if status >= 400 or cache == "unavailable" else "info"
    )
    _export(tool, event, elapsed, level, "tool")


def record_chat(request_id: str, outcome: str, duration_ms: int):
    # Only a browser outcome is known. Do not infer an upstream HTTP status.
    level = (
        "info"
        if outcome == "answered"
        else "warn"
        if outcome in {"blocked", "stopped"}
        else "error"
    )
    event = dict(
        request_id=request_id,
        tool="browser_chat",
        duration_ms=duration_ms,
        status=outcome,
        outcome=outcome,
        cache="off",
        timing_source="browser",
        error_category=None if outcome == "answered" else outcome,
    )
    _export("browser_chat", event, duration_ms, level, "chain")


def _export(tool: str, event: dict[str, Any], elapsed: float, level: str, run_type: str):
    audit.log(
        {"error": logging.ERROR, "warn": logging.WARNING, "info": logging.INFO}[level],
        json.dumps({"level": level, **event}),
    )
    try:
        if fire:
            getattr(fire, level)("FinDecision {tool} completed", **event)
    except Exception:
        audit.warning('{"error_category":"logfire_export"}')
    try:
        if smith:
            end = datetime.now(timezone.utc)
            start = end - timedelta(milliseconds=elapsed)
            run_id = uuid4()
            smith.create_run(
                name=tool,
                inputs={},
                outputs={},
                run_type=run_type,
                id=run_id,
                trace_id=run_id,
                dotted_order=f"{start:%Y%m%dT%H%M%S%fZ}{run_id}",
                project_name=setting("LANGSMITH_PROJECT", "findecision"),
                start_time=start,
                end_time=end,
                error=event["error_category"],
                extra={"metadata": event},
            )
    except Full:
        audit.warning('{"error_category":"langsmith_queue_full"}')
    except Exception:
        audit.warning('{"error_category":"langsmith_enqueue"}')


def cache_client() -> Redis | None:
    if not setting("REDIS_URL"):
        return None
    try:
        return Redis.from_url(
            setting("REDIS_URL"),
            socket_connect_timeout=0.15,
            socket_timeout=0.15,
            retry_on_timeout=False,
        )
    except (TypeError, ValueError, RedisError):
        return None


client = cache_client()
try:
    TTL = max(0, min(int(setting("CACHE_TTL_SECONDS", "43200")), 43200))
except ValueError:
    TTL = 0

_secret = secrets.token_bytes(32)


def cache_key(name: str, request: Case, scope: tuple[str, ...], index: str) -> str:
    key = [sorted(scope), name, request.model_dump(), VERSION, POLICY, index]
    return "findecision:" + hashlib.sha256(json.dumps(key, sort_keys=True).encode()).hexdigest()


def signature(key: str, data: bytes) -> bytes:
    return hmac.digest(_secret, key.encode() + data, "sha256")


async def read(key: str) -> dict[str, Any] | None:
    if client:
        raw = await client.get(key)
        if (
            isinstance(raw, bytes)
            and len(raw) < 65536
            and hmac.compare_digest(raw[:32], signature(key, raw[32:]))
        ):
            return json.loads(raw[32:])
    return None


async def write(key: str, value: dict[str, Any]):
    if client:
        payload = json.dumps(value).encode()
        await client.set(key, signature(key, payload) + payload, ex=TTL)
