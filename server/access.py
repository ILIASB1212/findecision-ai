"""Single-process, scoped local demo sessions. Never use wallet identity as authorization."""

import asyncio
import secrets
import time
from collections import OrderedDict
from dataclasses import dataclass, field
from uuid import uuid4

from starlette.datastructures import Headers
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from .models import SCOPE
from .operations import annotate, record, span

HOSTS = [f"{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5173, 8000, 4173)]
ORIGINS = [f"http://{host}" for host in HOSTS]
MAX_BODY = 16384


@dataclass
class Session:
    scope: tuple[str, ...] = SCOPE
    expires: float = field(default_factory=lambda: time.monotonic() + 3600)
    window: float = field(default_factory=time.monotonic)
    count: int = 0

    def allowed(self) -> bool:
        now = time.monotonic()
        if now - self.window >= 60:
            self.count = 0
            self.window = now
        self.count += 1
        return self.count <= 120


sessions: OrderedDict[str, Session] = OrderedDict()


def issue() -> str:
    if len(sessions) >= 512:
        sessions.popitem(last=False)
    sid = secrets.token_urlsafe(32)
    sessions[sid] = Session()
    return sid


class Boundary:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        request_id = uuid4().hex
        scope["request_id"] = request_id
        route = scope["path"].split("/")[2:3]
        endpoint = (
            route[0]
            if route
            and route[0] in {"mcp", "sensitivity", "session", "health", "docs", "tools", "events"}
            else "other"
        )
        with span("HTTP {endpoint}", request_id=request_id, endpoint=endpoint) as active:
            await self._handle(scope, receive, send, active)

    async def _handle(self, scope: Scope, receive: Receive, send: Send, active):
        headers = Headers(scope=scope)
        start = time.perf_counter()
        request_id = scope["request_id"]
        started = False

        async def respond(message):
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
                annotate(active, message["status"])
                message["headers"].extend(
                    [
                        (b"x-request-id", request_id.encode()),
                        (b"cache-control", b"no-store"),
                        (b"x-content-type-options", b"nosniff"),
                        (b"referrer-policy", b"no-referrer"),
                    ]
                )
            await send(message)

        async def reject(status: int, message: str):
            record(request_id, "http", start, status, "off")
            if not started:
                await JSONResponse({"error": message}, status)(scope, receive, respond)

        if (
            headers.get("host") not in HOSTS
            or headers.get("origin") not in [None, *ORIGINS]
            or headers.get("sec-fetch-site") == "cross-site"
        ):
            return await reject(403, "Use the local demo origin.")
        if scope["path"] not in ("/api/session", "/api/health"):
            session = sessions.get(Request(scope).cookies.get("demo", ""))
            if not session or session.expires <= time.monotonic():
                return await reject(401, "Demo session expired. Reload the page.")
            if not session.allowed():
                return await reject(429, "Demo limit reached. Retry in one minute.")
            scope["cases"] = session.scope
        size = 0

        async def bounded():
            nonlocal size
            message = await receive()
            size += len(message.get("body", b""))
            if size > MAX_BODY:
                raise OverflowError
            return message

        try:
            async with asyncio.timeout(10):
                if int(headers.get("content-length", "0")) > MAX_BODY:
                    raise OverflowError
                await self.app(scope, bounded, respond)
        except OverflowError:
            await reject(413, "Request exceeds 16 KiB.")
        except TimeoutError:
            await reject(504, "Request timed out. Retry.")
        except (ValueError, RecursionError):
            await reject(400, "Invalid request.")
        except Exception:
            await reject(500, "Service unavailable. Retry shortly.")
