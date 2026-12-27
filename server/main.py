import asyncio
import json
import logging
from contextlib import asynccontextmanager
from html import escape
from typing import Literal

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse
from mcp import types
from mcp.server.lowlevel import Server
from mcp.server.streamable_http_manager import StreamableHTTPSessionManager
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from starlette.routing import Route

from . import operations as ops
from .access import HOSTS, MAX_BODY, ORIGINS, Boundary, issue
from .evidence import documents
from .french import NOTICE_FR
from .models import CASES, NOTICE, PERIOD, SCOPE, Loan
from .sensitivity import curve
from .service import TOOLS, Problem, execute, validate

logging.getLogger("mcp").setLevel(logging.CRITICAL)
protocol: Server = Server("FinDecision")
manager = StreamableHTTPSessionManager(
    protocol,
    json_response=True,
    stateless=True,
    max_request_body_size=MAX_BODY,
    security_settings=TransportSecuritySettings(
        enable_dns_rebinding_protection=True, allowed_hosts=HOSTS, allowed_origins=ORIGINS
    ),
)


@protocol.list_tools()
async def list_tools() -> list[types.Tool]:
    return [
        types.Tool(
            name=name,
            description=desc,
            inputSchema=model.model_json_schema(),
            annotations=types.ToolAnnotations(
                readOnlyHint=True, destructiveHint=False, openWorldHint=False
            ),
        )
        for name, (model, desc) in TOOLS.items()
    ]


@protocol.call_tool(validate_input=False)
async def call_tool(name: str, arguments: dict) -> types.CallToolResult:
    try:
        request = protocol.request_context.request
        if request is None:
            raise Problem(401, "Start a demo session.")
        scope = request.scope
        result = await execute(name, arguments, scope["cases"], scope["request_id"])
    except Problem as problem:
        result = {"error": problem.message, "status": problem.code}
        if problem.issues:
            result["issues"] = problem.issues
    except Exception:
        result = {"error": "Financial service unavailable. Retry.", "status": 503}
    return types.CallToolResult(
        content=[types.TextContent(type="text", text=json.dumps(result, ensure_ascii=False))],
        structuredContent=result,
        isError="error" in result,
    )


class McpEndpoint:
    async def __call__(self, scope, receive, send):
        await manager.handle_request(scope, receive, send)


@asynccontextmanager
async def lifespan(app):
    ops.configure()
    try:
        async with manager.run():
            yield
    finally:
        await asyncio.to_thread(ops.flush)


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(Boundary)
app.router.routes.append(Route("/api/mcp", McpEndpoint(), methods=["GET", "POST", "DELETE"]))


@app.exception_handler(Problem)
async def handle_problem(request: Request, exc: Problem):
    return JSONResponse({"error": exc.message}, exc.code)


@app.get("/api/health")
async def health():
    return {"status": "ok", "telemetry": dict(ops.delivery)}


class ChatEvent(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    outcome: Literal["answered", "blocked", "empty", "error", "stopped", "timeout"]
    duration_ms: int = Field(ge=0, le=3600000)


@app.post("/api/events/chat")
async def chat_event(request: Request):
    try:
        event = ChatEvent.model_validate(await request.json())
    except ValidationError:
        raise Problem(422, "Invalid chat event.") from None
    ops.record_chat(request.scope["request_id"], event.outcome, event.duration_ms)
    return {"ok": True}


@app.post("/api/session")
async def session():
    response = JSONResponse(
        {
            "cases": [{"id": k, "name": CASES[k].name} for k in SCOPE],
            "period": PERIOD,
            "notice": NOTICE,
        }
    )
    response.set_cookie(
        "demo", issue(), httponly=True, samesite="strict", path="/api", max_age=3600
    )
    return response


@app.post("/api/sensitivity")
async def sensitivity(request: Request):
    if request.headers.get("content-type", "").split(";")[0] != "application/json":
        raise Problem(415, "Send JSON.")
    loan = validate("simulate_loan", await request.json(), request.scope["cases"])
    if not isinstance(loan, Loan):
        raise Problem(422, "Check scenario inputs.")
    return await asyncio.to_thread(curve, loan, request.scope["cases"])


@app.post("/api/tools/{name}")
async def rest(name: str, request: Request):
    if request.headers.get("content-type", "").split(";")[0] != "application/json":
        raise Problem(415, "Send JSON.")
    return await execute(
        name, await request.json(), request.scope["cases"], request.scope["request_id"]
    )


@app.get("/api/docs/{case_id}/{period}", response_class=HTMLResponse)
async def notes(request: Request, case_id: str, period: str, lang: Literal["en", "fr"] = "en"):
    validate(
        "get_financial_snapshot", {"case_id": case_id, "period": period}, request.scope["cases"]
    )
    french = lang == "fr"
    title = "Méthodologie et données financières" if french else "Financial notes and methodology"
    sections = []
    for key, doc in documents(case_id).items():
        copy = doc["fr"] if french else doc
        sections.append(
            f'<section id="{key}"><h2>{escape(copy["section"])}</h2><p>{escape(copy["excerpt"])}</p><small>{escape(doc["document_id"])} · {key}</small></section>'
        )
    return f"""<!doctype html><html lang="{lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>{title}</title><style>body{{margin:auto;padding:0 4% 75vh;max-width:740px;color:#122f29;font:17px/1.55 system-ui}}header{{position:sticky;top:0;padding:12px;background:#14352e;color:white;font-size:14px}}section{{scroll-margin-top:6rem;padding:16px}}section:target{{background:#ecffc8}}small{{color:#475e57}}</style>
    <header>{NOTICE_FR if french else NOTICE}</header><h1>{escape(CASES[case_id].name)} · {PERIOD}</h1><p>{title}</p>{"".join(sections)}</html>"""
