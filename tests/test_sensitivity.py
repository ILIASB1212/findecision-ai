from decimal import Decimal as D

import pytest

from server.domain import simulate
from server.evidence import documents
from server.models import CASES, Loan
from server.sensitivity import at_cents, boundary, curve


def loan(principal, rate="0", case="atlas"):
    return Loan(
        case_id=case, period="FY2025", principal_mad=principal, annual_rate_pct=rate, term_years=5
    )


@pytest.mark.parametrize(
    "amount,rate,payment,total,margin,ratio,rule",
    [
        ("500000", "6", "118698.20", "318698.20", "-94698.20", "0.70", "R3"),
        ("100000", "0", "20000.00", "220000.00", "4000.00", "1.02", "R4"),
        ("120000", "0", "24000.00", "224000.00", "0.00", "1.00", "R4"),
        ("120001", "0", "24000.20", "224000.20", "-0.20", "1.00", "R3"),
    ],
)
def test_regression(amount, rate, payment, total, margin, ratio, rule):
    v = simulate(CASES["atlas"], loan(amount, rate))
    b = v["projected"]
    assert v["current"]["margin"] == "24000.00"
    assert (v["payment"], b["service"], b["margin"], b["dscr"], b["rule"]) == (
        payment,
        total,
        margin,
        ratio,
        rule,
    )
    assert (D(b["dscr_exact"]) < 1) == (rule == "R3")


@pytest.mark.parametrize(
    "case,target,amount", [("atlas", "1", "120000.00"), ("cedar", "1.25", "1020000.00")]
)
def test_both_sides(case, target, amount):
    s = CASES[case]
    args = loan("0", case=case)
    assert boundary(s, args, D(target)) == {"state": "found", "principal": amount}
    cents = int(D(amount) * 100)
    a, b, c = [at_cents(s, args, cents + i)["projected"] for i in (-1, 0, 1)]
    assert D(a["dscr_exact"]) > D(b["dscr_exact"]) == D(target) > D(c["dscr_exact"])
    assert c["rule"] != b["rule"] and a["rule"] == b["rule"]
    if case == "atlas":
        assert D(a["margin_exact"]) == D("0.002") and D(c["margin_exact"]) == D("-0.002")


def test_states():
    args = loan("0")
    for patch, state in [
        ({"cash_flow": None}, "missing"),
        ({"debt_service": D(0), "cash_flow": D(0)}, "undefined"),
        ({"cash_flow": D(1)}, "below"),
        ({"cash_flow": D("100000000")}, "limit"),
    ]:
        assert boundary(CASES["atlas"].model_copy(update=patch), args)["state"] == state
    assert "missing MAD" not in documents("dune")["flows"]["excerpt"]
    assert simulate(CASES["dune"], args)["projected"]["margin"] is None
    with pytest.raises(ValueError):
        curve(args, ("cedar",))


@pytest.mark.parametrize("case", ["atlas", "cedar", "dune"])
def test_curve(case):
    args = loan("120001", "6.45", case)
    series = curve(args, (case,))
    assert series is curve(loan("120002", "6.450", case), (case,))
    if case == "dune":
        assert series["points"] == []
        return
    assert 2 <= len(series["points"]) <= 67
    assert D(series["points"][0]["principal"]) == 0
    for point in series["points"]:
        v = simulate(CASES[case], loan(point["principal"], "6.45", case))
        assert point["payment"] == v["payment"]
        for k in ("dscr", "dscr_exact", "margin", "margin_exact"):
            assert point[k] == v["projected"][k]
    amount = series["crossings"]["1.00"]["principal"]
    assert D(amount) > 0
    for offset in (0, 1):
        check = at_cents(CASES[case], args, int(D(amount) * 100) + offset)
        assert (D(check["projected"]["dscr_exact"]) >= 1) == (offset == 0)
