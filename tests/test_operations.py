import asyncio
import json
from unittest.mock import AsyncMock, Mock

import pytest

from server import operations as ops
from server.access import Session
from server.evidence import search
from server.models import Search
from server.service import Problem, execute, validate

NAME = "simulate_loan"
ARGS = dict(
    case_id="atlas", period="FY2025", principal_mad="500000", annual_rate_pct="6", term_years=5
)
SCOPE = ("atlas",)


def run(args=ARGS, scope=SCOPE):
    return asyncio.run(execute(NAME, args, scope))


def test_cache_after_access(monkeypatch):
    cache = AsyncMock()
    cache.get.return_value = None
    monkeypatch.setattr(ops, "client", cache)
    monkeypatch.setattr(ops, "TTL", 43200)
    first = run()
    key, signed = cache.set.await_args.args
    assert cache.set.await_args.kwargs["ex"] == 43200
    assert "atlas" not in key
    cache.get.return_value = signed
    assert run({**ARGS, "annual_rate_pct": "6.00"}) == first
    cache.set.assert_awaited_once()
    assert cache.get.await_args.args == (key,)
    with pytest.raises(Problem, match="session"):
        run(scope=("cedar",))
    with pytest.raises(Problem, match="Check required"):
        run({**ARGS, "decision": "Override"})
    assert cache.get.await_count == 2
    cache.get.return_value = signed + b"bad"
    assert run() == first
    assert cache.set.await_count == 2
    cache.get.side_effect = ops.RedisError()
    assert run() == first


def test_cache_key_versions():
    request = validate(NAME, ARGS, SCOPE)
    key = ops.cache_key(NAME, request, SCOPE, "v1")
    assert key != ops.cache_key(NAME, request, ("atlas", "dune"), "v1")
    assert key != ops.cache_key(NAME, request, SCOPE, "v2")

    def scenario_key(**overrides):
        request = validate(NAME, dict(ARGS, overrides=overrides), SCOPE)
        return ops.cache_key(NAME, request, SCOPE, "v1")

    assert scenario_key(cash_flow="201600") == scenario_key(cash_flow="201600.00")
    assert (
        len(
            {
                key,
                scenario_key(cash_flow="0"),
                scenario_key(debt_service="0"),
                scenario_key(cash_flow="224000"),
                scenario_key(cash_flow="201600"),
            }
        )
        == 5
    )


def test_no_raw_data_in_telemetry(monkeypatch):
    log, fire, smith = Mock(), Mock(), Mock()
    for attr, value in [("audit", log), ("fire", fire), ("smith", smith)]:
        monkeypatch.setattr(ops, attr, value)
    asyncio.run(
        execute(
            "search_evidence",
            dict(case_id="atlas", period="FY2025", query="DSCR private phrase"),
            SCOPE,
        )
    )
    attrs = json.loads(log.log.call_args.args[1])
    assert set(attrs) == {
        "level",
        "request_id",
        "tool",
        "duration_ms",
        "status",
        "error_category",
        "cache",
    }
    fire.info.assert_called_once()
    smith.create_run.assert_called_once()
    for target in (log, fire, smith):
        assert "private phrase" not in str(target.mock_calls)
    fire.info.side_effect = RuntimeError()
    assert run()["payment"] == "118698.20"
    assert smith.create_run.call_count == 2


def test_rate_limit():
    session = Session()
    assert all(session.allowed() for _ in range(120))
    assert not session.allowed()


def test_index_outage(monkeypatch):
    monkeypatch.setenv("EMBEDDINGS", "true")
    monkeypatch.setattr("server.embedding.nearest", Mock(side_effect=ImportError))
    v = search(Search(case_id="cedar", period="FY2025", query="cash flow"))
    assert v["mode"] == "bm25"
    assert all(p["document_id"].startswith("cedar-FY2025") for p in v["passages"])


def test_stable_calculation_across_callers(monkeypatch):
    # No provider/model is accepted over either interface.
    monkeypatch.setattr(ops, "client", None)
    expected = run()
    for provider in ("A", "B"):
        assert asyncio.run(execute(NAME, ARGS, ("atlas", "cedar"), provider)) == expected
        with pytest.raises(Problem):
            run({**ARGS, "provider": provider})


def test_failed_export_is_isolated_and_redacted(monkeypatch):
    client, log = Mock(), Mock()
    client.create_run.side_effect = RuntimeError("private-phrase")
    monkeypatch.setattr(ops, "delivery", {})
    monkeypatch.setattr(ops, "audit", log)
    exporter = ops.RunExporter(client)
    monkeypatch.setattr(ops, "smith", exporter)
    fire = Mock()
    fire.span.side_effect = RuntimeError("private-phrase")
    monkeypatch.setattr(ops, "fire", fire)
    assert run()["payment"] == "118698.20"
    exporter.flush()
    assert not exporter.worker.is_alive()
    assert ops.delivery["langsmith"] == "error"
    client.close.assert_called_once()
    assert "private-phrase" not in str(log.mock_calls)
    assert "langsmith_export" in str(log.mock_calls)


def test_cache_outage_warns_without_financial_data(monkeypatch):
    cache = AsyncMock()
    cache.get.side_effect = ops.RedisError()
    fire = Mock()
    monkeypatch.setattr(ops, "client", cache)
    monkeypatch.setattr(ops, "TTL", 60)
    monkeypatch.setattr(ops, "fire", fire)
    assert run()["payment"] == "118698.20"
    assert fire.warn.call_args.kwargs["cache"] == "unavailable"
    assert "118698" not in str(fire.mock_calls)
