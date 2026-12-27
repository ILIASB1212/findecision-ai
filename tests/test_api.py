import asyncio
import json
import os
from contextlib import AsyncExitStack

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

from server.main import app
from server.service import TOOLS

CASE = {"case_id": "atlas", "period": "FY2025"}
LOAN = dict(**CASE, principal_mad="500000", annual_rate_pct="6", term_years=5)


def test_http(monkeypatch):
    monkeypatch.setenv("ENABLE_REMOTE_TELEMETRY", "false")
    asyncio.run(check_http())


async def check_http():
    url = os.getenv("DEMO_TEST_ORIGIN")
    async with AsyncExitStack() as stack:
        transport = None
        if not url:
            url = "http://127.0.0.1:8000"
            transport = httpx.ASGITransport(app=app)
            await stack.enter_async_context(app.router.lifespan_context(app))
        http = await stack.enter_async_context(
            httpx.AsyncClient(base_url=url, transport=transport, trust_env=False)
        )
        path = "/api/tools/simulate_loan"
        assert (await http.post(path, json=LOAN)).status_code == 401
        assert (
            await http.post("/api/session", headers={"origin": "https://example.invalid"})
        ).status_code == 403
        assert (await http.post("/api/session")).status_code == 200
        assert (await http.post("/api/sensitivity", json=LOAN)).status_code == 200
        assert (
            await http.post("/api/sensitivity", json=dict(LOAN, case_id="restricted"))
        ).status_code == 403
        assert (
            await http.post("/api/sensitivity", json=dict(LOAN, term_years=0))
        ).status_code == 422
        event = {"outcome": "answered", "duration_ms": 20}
        assert (await http.post("/api/events/chat", json=event)).status_code == 200
        for invalid in [
            dict(event, prompt="private"),
            dict(event, duration_ms=-1),
            dict(event, outcome="other"),
        ]:
            response = await http.post("/api/events/chat", json=invalid)
            assert response.status_code == 422 and "private" not in response.text
        assert (await http.post(path, content="x" * 17000)).status_code == 413
        assert (await http.post(path, json={**LOAN, "term_years": False})).status_code == 422
        assert (await http.get("/api/docs/restricted/FY2025")).status_code == 403
        assert 'id="treasury"' in (await http.get("/api/docs/atlas/FY2025")).text
        french = await http.get("/api/docs/atlas/FY2025?lang=fr")
        assert french.status_code == 200 and '<html lang="fr">' in french.text
        assert 'id="coverage"' in french.text and "Ratio de couverture" in french.text
        assert "Annual cash flow" not in french.text
        assert (await http.get("/api/docs/atlas/FY2025?lang=de")).status_code == 422
        assert (await http.get("/api/docs/restricted/FY2025?lang=fr")).status_code == 403
        read, write, _ = await stack.enter_async_context(
            streamable_http_client(url + "/api/mcp", http_client=http)
        )
        client = await stack.enter_async_context(ClientSession(read, write))
        await client.initialize()
        assert {t.name for t in (await client.list_tools()).tools} == set(TOOLS)
        await check_comparison(client, http)
        for name, args in [
            ("simulate_loan", LOAN),
            (
                "simulate_loan",
                dict(LOAN, overrides={"cash_flow": "201600", "debt_service": "204000.25"}),
            ),
            ("simulate_loan", dict(LOAN, case_id="dune", overrides={"cash_flow": "0"})),
            ("analyze_liquidity", CASE),
            ("get_financial_snapshot", CASE),
            ("search_evidence", dict(**CASE, query="fonds de roulement", top_k=3)),
        ]:
            result = await client.call_tool(name, args)
            assert not result.isError, result
            expected = (await http.post("/api/tools/" + name, json=args)).json()
            assert json.loads(result.content[0].text) == result.structuredContent == expected
        for values in ({"cash_flow": "201600"}, {"debt_service": "204000.25"}, {"cash_flow": "0"}):
            body = dict(LOAN, overrides=values)
            series = (await http.post("/api/sensitivity", json=body)).json()
            sample = series["points"][10]
            body["principal_mad"] = sample["principal"]
            rest = (await http.post(path, json=body)).json()
            mcp = await client.call_tool("simulate_loan", body)
            assert rest == mcp.structuredContent
            assert rest["company_assumptions"] == series["company_assumptions"]
            assert rest["projected"]["margin_exact"] == sample["margin_exact"]
            assert rest["projected"]["dscr_exact"] == sample["dscr_exact"]
        for extra, status in [
            ({"case_id": "restricted"}, 403),
            ({"term_years": True}, 422),
            ({"policy": "override"}, 422),
            ({"overrides": {"debt_service": "-1"}}, 422),
            ({"overrides": {"equity": "0"}}, 422),
            ({"overrides": {"policy": "R6"}}, 422),
        ]:
            malformed = {**LOAN, **extra}
            assert (await http.post(path, json=malformed)).status_code == status
            result = await client.call_tool("simulate_loan", malformed)
            assert result.isError and result.structuredContent["status"] == status
        assert (await client.call_tool("simulate_loan", LOAN)).structuredContent[
            "payment"
        ] == "118698.20"


async def check_comparison(client: ClientSession, http: httpx.AsyncClient):
    """Replay the live Atlas inputs through actual MCP discovery and transport."""
    schema = next(
        t.inputSchema for t in (await client.list_tools()).tools if t.name == "simulate_loan"
    )
    flows = schema["$defs"]["CompanyOverrides"]["properties"]
    for key in ("cash_flow", "debt_service"):
        assert flows[key]["type"] == "string" and "pattern" in flows[key]
        assert "default" not in flows[key]

    a = dict(LOAN, principal_mad="100000", annual_rate_pct="0")
    b = dict(a, overrides={"cash_flow": "201600.00"})
    for args in [
        b,
        a,
        a,
        b,
        dict(a, overrides={"debt_service": "200000.01"}),
        dict(
            b,
            principal_mad="100000.01",
            annual_rate_pct="0.00000001",
            overrides={"cash_flow": "201600.01", "debt_service": "199999.99"},
        ),
    ]:
        call = await client.call_tool("simulate_loan", args)
        rest = await http.post("/api/tools/simulate_loan", json=args)
        assert not call.isError and call.structuredContent == rest.json()
        v = call.structuredContent
        assert v["inputs"] == args
        if args in (a, b):
            projected = v["projected"]
            assert v["payment"] == "20000.00"
            assert (v["cash_flow"], projected["dscr"], projected["margin"], projected["rule"]) == (
                ("224000.00", "1.02", "4000.00", "R4")
                if args == a
                else ("201600.00", "0.92", "-18400.00", "R3")
            )

    for extra, issue in [
        (
            {"overrides": {"cash_flow": "201600", "debt_service": None}},
            "overrides.debt_service.value_error",
        ),
        ({"overrides": {"cash_flow": 201600}}, "overrides.cash_flow.string_type"),
        ({"overrides": {"cash_flow": "201600.001"}}, "overrides.cash_flow.string_pattern_mismatch"),
        ({"overrides": "private"}, "overrides.model_type"),
        ({"overrides": {"private": "private"}}, "overrides.extra_forbidden"),
        ({"cash_flow": "201600"}, "arguments.extra_forbidden"),
    ]:
        failed = await client.call_tool("simulate_loan", {**a, **extra})
        assert failed.isError and failed.structuredContent["status"] == 422
        assert failed.structuredContent["issues"] == [issue]
        assert "private" not in failed.content[0].text and "201600" not in failed.content[0].text
