"""Pure calculations shared by both HTTP interfaces."""

from decimal import ROUND_HALF_UP, Decimal, localcontext
from typing import Any

from .models import POLICY, Loan, Snapshot

D = Decimal
Result = dict[str, Any]
ASSUMPTIONS = [
    "Constant annual cash flow and existing debt service.",
    "Fully amortizing fixed rate with end-of-year payments.",
    "No fees or grace period.",
    "Historical treasury held fixed. No balance sheet forecast.",
]
RULES = (
    (
        "R1",
        "Insufficient information",
        "Required facts missing, inconsistent or coverage undefined.",
    ),
    ("R2", "Escalate for review", "Equity is negative."),
    ("R3", "High repayment risk", "DSCR is below 1.00."),
    ("R4", "Manual review", "DSCR is at least 1.00 and below 1.25."),
    ("R5", "Manual review", "DSCR is at least 1.25 and historical net treasury is nonpositive."),
    ("R6", "Pass initial screen", "DSCR is at least 1.25 and historical net treasury is positive."),
)


def display(value: Decimal | None) -> str | None:
    return None if value is None else str(value.quantize(D(".01"), rounding=ROUND_HALF_UP))


def precise(value: Decimal | None) -> str | None:
    """Lossless decimal text for boundary labels and scenario differences."""
    return format(value, "f") if value is not None else None


def decision(
    dscr: Decimal | None,
    equity: Decimal | None,
    treasury: Decimal | None,
    problems: tuple[str, ...] = (),
) -> Result:
    conditions = (
        bool(problems) or dscr is None or equity is None or treasury is None,
        equity is not None and equity < 0,
        dscr is not None and dscr < 1,
        dscr is not None and dscr < D("1.25"),
        treasury is not None and treasury <= 0,
        True,
    )
    rule, status, reason = next(
        row for row, matched in zip(RULES, conditions, strict=True) if matched
    )
    return {
        "status": status,
        "rule": rule,
        "reasons": [reason, *problems],
        "policy": POLICY,
        "warnings": ["Negative net treasury"] if treasury is not None and treasury < 0 else [],
        "evidence": [rule, "coverage", "treasury"],
    }


def liquidity(s: Snapshot) -> Result:
    assets = s.fixed_assets + s.inventory + s.receivables + s.cash
    funding = s.equity + s.debt + s.payables + s.overdraft
    fr = s.equity + s.debt - s.fixed_assets
    bfr = s.inventory + s.receivables - s.payables
    net = fr - bfr
    cash_net = s.cash - s.overdraft
    valid = assets == funding and net == cash_net
    return {
        "assets": display(assets),
        "funding": display(funding),
        "balanced": valid,
        "fr": display(fr),
        "bfr": display(bfr),
        "treasury": display(net) if valid else None,
        "cash_less_overdraft": display(cash_net),
        "warnings": (
            ["Inconsistent balance sheet"]
            if not valid
            else ["Negative net treasury"]
            if net < 0
            else []
        ),
        "calculations": [
            f"FR = {s.equity} + {s.debt} − {s.fixed_assets} = {display(fr)}",
            f"BFR = {s.inventory} + {s.receivables} − {s.payables} = {display(bfr)}",
            f"FR − BFR = {display(net)}. Cash − overdraft = {s.cash} − {s.overdraft} = {display(cash_net)}.",
        ],
        "evidence": ["balance", "treasury"],
    }


def effective_snapshot(original: Snapshot, loan: Loan) -> Snapshot:
    if loan.overrides is None:
        return original
    return original.model_copy(
        update={
            field: D(value) for field, value in loan.overrides.model_dump(exclude_none=True).items()
        }
    )


def company_context(original: Snapshot, loan: Loan) -> Result:
    effective = effective_snapshot(original, loan)
    fields = ("cash_flow", "debt_service")
    overrides = loan.overrides.model_dump(exclude_none=True) if loan.overrides else {}
    return {
        "original": {f: display(getattr(original, f)) for f in fields},
        "effective": {f: display(getattr(effective, f)) for f in fields},
        "provenance": {
            f: "hypothetical"
            if f in overrides
            else "missing"
            if getattr(original, f) is None
            else "snapshot"
            for f in fields
        },
    }


def simulate(original: Snapshot, loan: Loan) -> Result:
    s = effective_snapshot(original, loan)
    with localcontext() as ctx:
        ctx.prec = 50
        p, r, n = D(loan.principal_mad), D(loan.annual_rate_pct) / 100, loan.term_years
        payment = p * r / (1 - (1 + r) ** (-n)) if r else p / n
        liq = liquidity(s)
        treasury = s.cash - s.overdraft if liq["balanced"] else None
        service = s.debt_service
        total = service + payment if service is not None else None

        def assess(amount: Decimal | None, flow: Decimal | None) -> tuple[Decimal | None, Result]:
            errors = []
            if treasury is None:
                errors.append("Inconsistent balance sheet.")
            if flow is None:
                errors.append("Annual cash flow is missing.")
            if amount is None:
                errors.append("Annual debt service is missing.")
            elif not amount:
                errors.append("Not applicable because annual debt service is zero.")
            ratio = flow / amount if flow is not None and amount else None
            margin = flow - amount if flow is not None and amount is not None else None
            return ratio, dict(
                margin=display(margin),
                margin_exact=precise(margin),
                dscr_exact=precise(ratio),
                service=display(amount),
                service_exact=precise(amount),
                dscr=display(ratio),
                **decision(ratio, s.equity, treasury, tuple(errors)),
            )

        before, current = assess(service, s.cash_flow)
        original_baseline = (
            assess(original.debt_service, original.cash_flow)[1] if loan.overrides else current
        )
        after, projected = assess(total, s.cash_flow)
        change = after - before if after is not None and before is not None else None
        return {
            "inputs": loan.model_dump(exclude_none=True),
            "company_assumptions": company_context(original, loan),
            "original_baseline": original_baseline,
            "payment": display(payment),
            "payment_exact": precise(payment),
            "cash_flow": display(s.cash_flow),
            "change": display(change),
            "current": current,
            "projected": projected,
            "liquidity": liq,
            "assumptions": ASSUMPTIONS,
            "evidence": list(
                dict.fromkeys(
                    [
                        "flows",
                        "annuity",
                        "coverage",
                        "balance",
                        "treasury",
                        original_baseline["rule"],
                        current["rule"],
                        projected["rule"],
                    ]
                )
            ),
        }
