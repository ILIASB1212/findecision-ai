"""Exercise both production SDKs against localhost, without developer credentials."""

import asyncio
import gzip
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

import httpx
import logfire
from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import ExportTraceServiceRequest

from server import operations as ops
from server.main import app


def test_export(monkeypatch):
    from secrets import token_hex

    received = []

    class Receiver(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"project_name":"test","project_url":"http://localhost"}')

        def do_POST(self):
            data = self.rfile.read(int(self.headers["content-length"]))
            if self.headers.get("content-encoding") == "gzip":
                data = gzip.decompress(data)
            received.append((self.path, data))
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"{}")

    with ThreadingHTTPServer(("127.0.0.1", 0), Receiver) as server:
        url = f"http://127.0.0.1:{server.server_port}"
        Thread(target=server.serve_forever, daemon=True).start()
        for k, v in dict(
            ENABLE_REMOTE_TELEMETRY="true",
            LOGFIRE_TOKEN="pylf_v2_us_" + token_hex(4),
            LANGSMITH_TRACING="true",
            LANGSMITH_API_KEY=token_hex(8),
            LANGSMITH_ENDPOINT=url,
            LANGSMITH_PROJECT="test-local",
        ).items():
            monkeypatch.setenv(k, v)
        configure = logfire.configure

        def local_configure(**kwargs):
            kwargs["advanced"].base_url = url
            return configure(**kwargs)

        monkeypatch.setattr(logfire, "configure", local_configure)
        monkeypatch.setattr(ops, "fire", None)
        monkeypatch.setattr(ops, "smith", None)
        monkeypatch.setattr(ops, "delivery", {})
        try:
            ops.configure()
            asyncio.run(exercise())
            ops.flush()
        finally:
            server.shutdown()
    assert ops.delivery == {"logfire": "accepted", "langsmith": "accepted"}
    assert all(b"private-phrase" not in data for _, data in received)
    runs = [json.loads(data) for path, data in received if path == "/runs"]
    assert [r["name"] for r in runs] == ["search_evidence", "simulate_loan", "browser_chat"]
    assert all(
        r["session_name"] == "test-local" and not r.get("inputs") and not r.get("outputs")
        for r in runs
    )
    assert runs[1]["error"] == "validation"
    assert runs[2]["run_type"] == "chain" and runs[2]["extra"]["metadata"]["outcome"] == "timeout"
    spans = [
        s
        for path, data in received
        if path == "/v1/traces"
        for resource in ExportTraceServiceRequest.FromString(data).resource_spans
        for scope in resource.scope_spans
        for s in scope.spans
    ]
    levels = {
        a.value.int_value for s in spans for a in s.attributes if a.key == "logfire.level_num"
    }
    assert {9, 13, 17} <= levels
    assert any(
        s.name.startswith("Financial tool")
        and s.parent_span_id in {p.span_id for p in spans if p.name.startswith("HTTP")}
        for s in spans
    )


async def exercise():
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1:8000"
    ) as client:
        await client.post("/api/session")
        args = {"case_id": "atlas", "period": "FY2025", "query": "private-phrase"}
        assert (await client.post("/api/tools/search_evidence", json=args)).status_code == 200
        assert (await client.post("/api/tools/simulate_loan", json=args)).status_code == 422
        assert (
            await client.post("/api/events/chat", json={"outcome": "timeout", "duration_ms": 90000})
        ).status_code == 200
