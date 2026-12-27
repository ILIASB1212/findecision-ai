"""Exact cent search and bounded, case-authorized sensitivity sampling."""

from decimal import Decimal
from functools import lru_cache

from .domain import Result, company_context, effective_snapshot, simulate
from .models import CASES, POLICY, VERSION, CompanyOverrides, Loan, Snapshot

LIMIT = 1_000_000_000  # cents
SAMPLES = 64


def at_cents(snapshot: Snapshot, loan: Loan, cents: int) -> Result:
    amount = format(Decimal(cents).scaleb(-2), "f")
    return simulate(snapshot, loan.model_copy(update={"principal_mad": amount}))


def boundary(snapshot: Snapshot, loan: Loan, target: Decimal = Decimal(1)) -> Result:
    effective = effective_snapshot(snapshot, loan)
    if effective.cash_flow is None or effective.debt_service is None:
        return {"state": "missing", "principal": None}
    # With zero existing service only positive principals have defined coverage.
    first = 1 if effective.debt_service == 0 else 0

    def covered(cents: int) -> bool:
        return Decimal(at_cents(snapshot, loan, cents)["projected"]["dscr_exact"]) >= target

    if not covered(first):
        return {"state": "undefined" if first else "below", "principal": None}
    if covered(LIMIT):
        return {"state": "limit", "principal": "10000000.00"}
    # Positive annuity factor makes coverage monotone. Search discrete cents directly.
    low, high = first, LIMIT
    while high - low > 1:
        mid = (low + high) // 2
        if covered(mid):
            low = mid
        else:
            high = mid
    if not covered(low) or covered(low + 1):
        raise ArithmeticError("Could not verify coverage crossing")
    return {"state": "found", "principal": format(Decimal(low).scaleb(-2), "f")}


def curve(loan: Loan, scope: tuple[str, ...]) -> Result:
    if loan.case_id not in scope:
        raise ValueError("Unauthorized case")
    # Stable plotting buckets allow different selections to reuse the same series.
    cents = int(Decimal(loan.principal_mad) * 100)
    ceiling = next(
        n
        for n in (
            5_000_000,
            15_000_000,
            30_000_000,
            60_000_000,
            120_000_000,
            250_000_000,
            500_000_000,
            LIMIT,
        )
        if n >= cents
    )
    return _series(
        scope,
        VERSION,
        POLICY,
        loan.case_id,
        loan.period,
        loan.annual_rate_pct,
        loan.term_years,
        loan.overrides,
        ceiling,
    )


@lru_cache(maxsize=96)
def _series(
    scope: tuple[str, ...],
    version: str,
    policy: str,
    case_id: str,
    period: str,
    rate: str,
    term: int,
    overrides: CompanyOverrides | None,
    ceiling: int,
) -> Result:
    snapshot = CASES[case_id]
    loan = Loan.model_validate(
        dict(
            case_id=case_id,
            period=period,
            annual_rate_pct=rate,
            term_years=term,
            overrides=overrides,
            principal_mad="0",
        )
    )
    crossings = {key: boundary(snapshot, loan, Decimal(key)) for key in ("1.00", "1.25")}
    hits = {int(Decimal(v["principal"]) * 100) for v in crossings.values() if v["state"] == "found"}
    maximum = min(LIMIT, max([ceiling, *(x * 6 // 5 for x in hits)]))
    points = []
    if crossings["1.00"]["state"] != "missing":
        amounts = {maximum * i * i // (SAMPLES * SAMPLES) for i in range(SAMPLES + 1)} | hits
        if effective_snapshot(snapshot, loan).debt_service == 0:
            amounts.discard(0)
            amounts.add(1)
        for cents in sorted(amounts):
            v = at_cents(snapshot, loan, cents)
            b = v["projected"]
            if b["dscr"] is None:
                continue
            points.append(
                dict(
                    principal=v["inputs"]["principal_mad"],
                    payment=v["payment"],
                    dscr=b["dscr"],
                    dscr_exact=b["dscr_exact"],
                    margin=b["margin"],
                    margin_exact=b["margin_exact"],
                )
            )
    return dict(
        case_id=case_id,
        period=period,
        snapshot_version=version,
        company_assumptions=company_context(snapshot, loan),
        policy=policy,
        annual_rate_pct=rate,
        term_years=term,
        maximum=format(Decimal(maximum).scaleb(-2), "f"),
        crossings=crossings,
        points=points,
    )
