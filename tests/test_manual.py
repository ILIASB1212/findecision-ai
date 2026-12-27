from decimal import Decimal

import pytest
from pydantic import ValidationError

from server.domain import simulate
from server.models import CASES, SCOPE, Loan
from server.sensitivity import curve


def loan(case="atlas", principal="100000", rate="0", term=5, **values):
    return Loan.model_validate(
        dict(
            case_id=case,
            period="FY2025",
            principal_mad=principal,
            annual_rate_pct=rate,
            term_years=term,
            overrides=values,
        )
    )


def test_manual_stress_and_cache():
    s = CASES["atlas"]
    a = loan()
    b = loan(cash_flow="201600")
    c = loan(cash_flow="224000", debt_service="204000")
    original = simulate(s, a)
    stress = simulate(s, b)
    assert original["payment"] == "20000.00"
    assert original["current"]["service"] == "200000.00"
    for req, ratio, margin, rule, limit in [
        (a, "1.02", "4000.00", "R4", "120000.00"),
        (b, "0.92", "-18400.00", "R3", "8000.00"),
        (c, "1.00", "0.00", "R4", "100000.00"),
        (loan(principal="120000"), "1.00", "0.00", "R4", "120000.00"),
        (loan(principal="120001"), "1.00", "-0.20", "R3", "120000.00"),
    ]:
        result = simulate(s, req)
        assert result["liquidity"] == original["liquidity"]
        assert result["original_baseline"] == original["current"]
        projected = result["projected"]
        assert (projected["dscr"], projected["margin"], projected["rule"]) == (ratio, margin, rule)
        chart = curve(req, SCOPE)
        assert chart["company_assumptions"] == result["company_assumptions"]
        assert chart["crossings"]["1.00"]["principal"] == limit
        for p in chart["points"]:
            point = simulate(s, req.model_copy(update={"principal_mad": p["principal"]}))
            assert all(p[k] == point["projected"][k] for k in ("dscr_exact", "margin_exact"))
            assert p["payment"] == point["payment"]
    assert (
        Decimal(stress["projected"]["margin"]) - Decimal(original["projected"]["margin"]) == -22400
    )
    assert simulate(s, a) == original and s.cash_flow == 224000
    assert (
        curve(loan(cash_flow="224000"), SCOPE)["company_assumptions"]["provenance"]["cash_flow"]
        == "hypothetical"
    )
    with pytest.raises(ValueError):
        curve(b, ("cedar",))


def test_cedar_boundary():
    for cents, rule in [("19", "R6"), ("20", "R4")]:
        v = simulate(CASES["cedar"], loan("cedar", "1242105." + cents, "6.5", 8))
        assert v["payment"] == "204000.00"
        assert v["projected"]["rule"] == rule
        assert (Decimal(v["projected"]["dscr_exact"]) > Decimal("1.25")) == (rule == "R6")


def test_missing_zero_and_limits():
    s = CASES["dune"]
    assert simulate(s, loan("dune"))["projected"]["rule"] == "R1"
    v = simulate(s, loan("dune", cash_flow="0"))
    assert v["company_assumptions"]["original"]["cash_flow"] is None
    assert v["projected"]["dscr"] == "0.00" and s.cash_flow is None
    for req, state, value in [
        (loan(cash_flow="-100000000"), "below", None),
        (loan(cash_flow="200000"), "found", "0.00"),
        (loan(cash_flow="100000000"), "limit", "10000000.00"),
        (loan(debt_service="0", principal="0"), "found", "1120000.00"),
        (loan(debt_service="0", cash_flow="0"), "undefined", None),
    ]:
        assert curve(req, SCOPE)["crossings"]["1.00"] == dict(state=state, principal=value)
    assert (
        simulate(CASES["atlas"], loan(debt_service="0", principal="0"))["projected"]["dscr"] is None
    )


@pytest.mark.parametrize(
    "fields",
    [
        {"cash_flow": None},
        {"cash_flow": 0},
        {"debt_service": "-1"},
        {"cash_flow": "0.001"},
        {"cash_flow": "-100000000.01"},
        {"debt_service": "100000000.01"},
        {"treasury": "5"},
        {"cash_flow": "NaN"},
    ],
)
def test_bad_override(fields):
    with pytest.raises(ValidationError):
        loan(**fields)
