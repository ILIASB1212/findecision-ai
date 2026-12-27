"""One application boundary for REST and MCP."""

import asyncio
import re
import time
from typing import Any

from pydantic import ValidationError

from . import operations as ops
from .domain import Result, display, liquidity, simulate
from .evidence import INDEX, documents, public, retrieval_mode, search
from .models import CASES, NOTICE, VERSION, Case, CompanyOverrides, Loan, Search

TOOLS: dict[str, tuple[type[Case], str]] = {
    "get_financial_snapshot": (
        Case,
        "Read approved synthetic balance sheet and annual flow fields in MAD.",
    ),
    "analyze_liquidity": (Case, "Explain historical FR, BFR and net treasury with calculations."),
    "simulate_loan": (
        Loan,
        "Calculate annual loan payments, current and projected DSCR and demo policy. Use decimal strings. Optional overrides.cash_flow and overrides.debt_service are hypothetical annual MAD. Omit each original field. Never cite overrides as source facts.",
    ),
    "search_evidence": (
        Search,
        "Find up to five synthetic financial or policy passages in English or French.",
    ),
}


class Problem(Exception):
    def __init__(self, code: int, message: str, issues: list[str] | None = None):
        self.code = code
        self.message = message
        self.issues = issues
        super().__init__(message)


def validate(name: str, args: dict[str, Any], scope: tuple[str, ...]) -> Case:
    if name not in TOOLS:
        raise Problem(404, "Choose a listed financial tool.")
    schema = TOOLS[name][0]
    try:
        request = schema.model_validate(args)
    except ValidationError as err:
        # Never echo untrusted keys, raw values or exception messages.
        issues = set()
        for error in err.errors(include_input=False, include_context=False, include_url=False):
            if error["type"] == "none_required":
                # A union branch for omitted defaults, never a suggestion to submit null.
                continue
            path = error["loc"]
            field = str(path[0]) if path and path[0] in schema.model_fields else "arguments"
            if field == "overrides" and len(path) > 1 and path[1] in CompanyOverrides.model_fields:
                field += "." + str(path[1])
            issues.add(f"{field}.{error['type']}")
            if len(issues) == 8:
                break
        message = "Check required fields and ranges. Remove unknown fields."
        raise Problem(422, message, sorted(issues)) from None
    if request.case_id not in scope or request.case_id not in CASES:
        raise Problem(403, "Choose a case in your demo session.")
    if isinstance(request, Search) and re.search(r"(?:\d[ -]?){10,}|[^\s]+@[^\s]+", request.query):
        raise Problem(422, "Remove identifiers from the search.")
    return request


def calculate(name: str, request: Case) -> Result:
    s = CASES[request.case_id]
    if isinstance(request, Loan):
        result = simulate(s, request)
    elif isinstance(request, Search):
        result = search(request)
    elif name == "analyze_liquidity":
        result = liquidity(s)
    else:
        result = {
            "fields": {k: display(v) for k, v in s.model_dump(exclude={"name"}).items()},
            "evidence": ["balance", "flows"],
        }
    docs = documents(request.case_id)
    return dict(
        notice=NOTICE,
        case_id=request.case_id,
        company=s.name,
        period=request.period,
        snapshot_version=VERSION,
        unit="MAD",
        tool=name,
        **result,
        sources=[public(docs[k]) for k in result.get("evidence", [])],
    )


async def execute(
    name: str, args: dict[str, Any], scope: tuple[str, ...], request_id: str = "local"
) -> Result:
    tool = name if name in TOOLS else "unknown"
    with ops.span("Financial tool {tool}", request_id=request_id, tool=tool) as active:
        start = time.perf_counter()
        status = 500
        outcome = "off"
        try:
            request = validate(name, args, scope)
            if not ops.TTL or ops.client is None:
                result = calculate(name, request)
            else:
                key = ops.cache_key(name, request, scope, INDEX + retrieval_mode())
                try:
                    async with asyncio.timeout(0.3):
                        cached = await ops.read(key)
                    if cached is not None:
                        outcome = "hit"
                        status = 200
                        return cached
                    outcome = "miss"
                except (ops.RedisError, TimeoutError, OSError, ValueError):
                    outcome = "unavailable"
                result = calculate(name, request)
                if outcome == "miss" and result.get("mode", retrieval_mode()) == retrieval_mode():
                    try:
                        async with asyncio.timeout(0.3):
                            await ops.write(key, result)
                    except (ops.RedisError, TimeoutError, OSError):
                        outcome = "unavailable"
            status = 200
            return result
        except Problem as err:
            status = err.code
            raise
        finally:
            ops.annotate(active, status, cache=outcome)
            ops.record(request_id, tool, start, status, outcome)
