from decimal import Decimal as D

import pytest
from pydantic import ValidationError

from server.domain import decision, display, simulate
from server.models import CASES, Loan

ATLAS = CASES["atlas"]
BASE = {
    "case_id": "atlas",
    "period": "FY2025",
    "principal_mad": "500000",
    "annual_rate_pct": "6",
    "term_years": 5,
}
LOAN = Loan(**BASE)


def test_reference():
    result = simulate(ATLAS, LOAN)
    liq = result["liquidity"]
    assert liq["balanced"] and liq["assets"] == liq["funding"] == "1450000.00"
    assert (liq["fr"], liq["bfr"]) == ("350000.00", "420000.00")
    assert liq["treasury"] == liq["cash_less_overdraft"] == "-70000.00"
    assert result["payment"] == "118698.20"
    assert result["change"] == "-0.42"
    for key, service, dscr, status, rule in [
        ("current", "200000.00", "1.12", "Manual review", "R4"),
        ("projected", "318698.20", "0.70", "High repayment risk", "R3"),
    ]:
        v = result[key]
        assert (v["service"], v["dscr"], v["status"], v["rule"]) == (service, dscr, status, rule)
        assert v["policy"] == "demo-v1" and v["warnings"] == ["Negative net treasury"]


@pytest.mark.parametrize(
    "ratio,equity,net,rule",
    [
        (None, -1, -1, "R1"),
        ("0.2", -1, -1, "R2"),
        ("0.99999", 2, -1, "R3"),
        ("1", 2, 1, "R4"),
        ("1.24999", 2, 1, "R4"),
        ("1.25", 2, 0, "R5"),
        ("1.25", 2, 1, "R6"),
        ("3", 2, -1, "R5"),
    ],
)
def test_rules(ratio, equity, net, rule):
    v = decision(D(ratio) if ratio else None, D(equity), D(net))
    assert v["rule"] == rule
    assert bool(v["warnings"]) == (net < 0)


def test_precision():
    assert display(D("1.245")) == "1.25"
    result = simulate(ATLAS.model_copy(update={"cash_flow": D("199999.99")}), LOAN)
    assert result["current"]["dscr"] == "1.00" and result["current"]["rule"] == "R3"


@pytest.mark.parametrize(
    "field,value",
    [
        ("term_years", 0),
        ("term_years", 31),
        ("term_years", True),
        ("term_years", 1.5),
        ("term_years", "5"),
        ("annual_rate_pct", "NaN"),
        ("annual_rate_pct", "Infinity"),
        ("annual_rate_pct", "50.1"),
        ("annual_rate_pct", "-1"),
        ("annual_rate_pct", False),
        ("principal_mad", None),
        ("principal_mad", 500),
        ("principal_mad", "10000000.01"),
        ("principal_mad", "-1"),
        ("principal_mad", "0.001"),
        ("policy", "fake"),
    ],
)
def test_invalid(field, value):
    with pytest.raises(ValidationError):
        Loan(**{**BASE, field: value})


def test_boundaries():
    with pytest.raises(ValidationError):
        Loan(**{k: v for k, v in BASE.items() if k != "principal_mad"})
    assert simulate(ATLAS, Loan(**{**BASE, "annual_rate_pct": "0"}))["payment"] == "100000.00"
    assert simulate(ATLAS, Loan(**{**BASE, "principal_mad": "0"}))["change"] == "0.00"
    assert (
        simulate(
            ATLAS,
            Loan(
                **{**BASE, "term_years": 30, "annual_rate_pct": "50", "principal_mad": "10000000"}
            ),
        )["projected"]["rule"]
        == "R3"
    )


def test_incomplete():
    assert simulate(CASES["cedar"], LOAN)["projected"]["rule"] == "R6"
    assert simulate(CASES["dune"], LOAN)["projected"]["rule"] == "R1"
    for update in ({"cash": D(0)}, {"debt_service": None}, {"debt_service": D(0)}):
        v = simulate(ATLAS.model_copy(update=update), LOAN)["current"]
        assert v["rule"] == "R1"
        if "debt_service" in update:
            assert v["dscr"] is None
