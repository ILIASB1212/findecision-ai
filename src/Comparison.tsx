import { language } from "./locale";
import {
  businessText,
  money,
  describe,
  draftOf,
  group,
  type Analysis,
  type Draft,
} from "./api";
import {
  direction,
  transition,
  difference,
  margin,
  ratio,
  reason,
} from "./finance";

export type Pair = [Draft, Draft];

function driver(a: Analysis, b: Analysis) {
  const before = a.projected.margin_exact,
    after = b.projected.margin_exact;
  if (
    before === null ||
    after === null ||
    a.cash_flow === null ||
    b.cash_flow === null ||
    a.current.service === null ||
    b.current.service === null
  )
    return "A missing input prevents a comparison of annual margins.";
  const factors = [
    ["cash flow", direction(b.cash_flow, a.cash_flow)],
    ["existing debt payments", direction(b.current.service, a.current.service)],
    ["new annual payment", direction(b.payment_exact, a.payment_exact)],
  ]
    .filter(([, change]) => change)
    .map(([name, change]) => change + " " + name);
  if (!factors.length) return "Annual cash flow and payments are unchanged.";
  const subject = new Intl.ListFormat("en").format(factors);
  const change = direction(after, before);
  const amount = difference(after, before).replace(
    /^[+−]|^(Up|Down) by | MAD$/g,
    "",
  );
  const outcome = !change
    ? "left the annual margin unchanged"
    : (change === "higher" ? "increased" : "reduced") +
      " the annual margin by " +
      amount +
      " MAD";
  return subject[0].toUpperCase() + subject.slice(1) + " " + outcome + ".";
}
export function Comparison({
  a,
  b,
  expected,
}: {
  a?: Analysis;
  b?: Analysis;
  expected?: Pair;
}) {
  const rows = [
    ["Loan amount", a?.inputs.principal_mad, b?.inputs.principal_mad],
    ["Rate", a?.inputs.annual_rate_pct, b?.inputs.annual_rate_pct, "%"],
    [
      "Term",
      a?.inputs.term_years.toString(),
      b?.inputs.term_years.toString(),
      " yr",
    ],
    ["Annual payment", a?.payment, b?.payment],
    ["Total service", a?.projected.service, b?.projected.service],
  ] as const;
  return (
    <div className="comparison">
      <div className="compare-line">
        <b>Annual · MAD</b>
        <b>
          A{" "}
          {a?.inputs.overrides && <small className="hypo">Hypothetical</small>}
        </b>
        <b>
          B{" "}
          {b?.inputs.overrides && <small className="hypo">Hypothetical</small>}
        </b>
        <b>B − A</b>
      </div>
      {rows.map(([name, x, y, unit = ""], index) => (
        <div className="compare-line" key={name}>
          <span>{name}</span>
          <span>{x ? (index === 0 ? money(x) : group(x)) + unit : "—"}</span>
          <span>{y ? (index === 0 ? money(y) : group(y)) + unit : "—"}</span>
          <span>
            {!x || !y
              ? "—"
              : index === 3 && a && b
                ? difference(b.payment_exact, a.payment_exact)
                : index === 4 && a && b
                  ? difference(
                      b.projected.service_exact,
                      a.projected.service_exact,
                    )
                  : difference(y, x, unit === "%" ? " pp" : unit)}
          </span>
        </div>
      ))}
      {(["cash_flow", "debt_service"] as const).map((k) => (
        <div className="compare-line" key={k}>
          <span>{k === "cash_flow" ? "Cash flow" : "Existing service"}</span>
          {[a, b].map((v, i) => (
            <span key={i}>
              {v ? (
                <>
                  {group(v.company_assumptions.effective[k])}
                  <small>{v.company_assumptions.provenance[k]}</small>
                </>
              ) : (
                "—"
              )}
            </span>
          ))}
          <span>
            {a && b
              ? difference(
                  b.company_assumptions.effective[k],
                  a.company_assumptions.effective[k],
                )
              : "—"}
          </span>
        </div>
      ))}
      <div className="compare-line">
        <span>Margin</span>
        <span>{a ? margin(a.projected).label : "—"}</span>
        <span>{b ? margin(b.projected).label : "—"}</span>
        <span>
          {a && b
            ? difference(b.projected.margin_exact, a.projected.margin_exact)
            : "—"}
        </span>
      </div>
      <div className="compare-line">
        <span>DSCR</span>
        <span>{a ? ratio(a.projected) : "—"}</span>
        <span>{b ? ratio(b.projected) : "—"}</span>
        <span>
          {a && b
            ? difference(b.projected.dscr_exact, a.projected.dscr_exact, "×")
            : "—"}
        </span>
      </div>
      <div className="compare-line">
        <span>Rule</span>
        <b>{a?.projected.rule ?? "—"}</b>
        <b>{b?.projected.rule ?? "—"}</b>
        <span>—</span>
      </div>
      {a && b && (
        <p className="driver">
          {driver(a, b)} {transition(a, b)}
        </p>
      )}
      {[a, b].map((v, i) =>
        v ? (
          <p key={i} className="rule-reason">
            {i ? "B" : "A"} · {reason(v)}
          </p>
        ) : expected ? (
          <p key={i}>
            Missing result for {i ? "B" : "A"} · {describe(expected[i])}
          </p>
        ) : null,
      )}
    </div>
  );
}

export function comparisonQuestion(a: Analysis, b: Analysis) {
  const label = (v: Analysis) => {
    const d = draftOf(v),
      assumptions = businessText(d);
    return (
      describe(d) +
      (assumptions
        ? " · " +
          (language() === "fr" ? "hypothèse de " : "assumed ") +
          assumptions
        : "")
    );
  };
  return language() === "fr"
    ? "Entre A (" +
        label(a) +
        ") et B (" +
        label(b) +
        "), comment évoluent la marge, la couverture et la règle applicable ?"
    : "Compare A (" +
        label(a) +
        ") with B (" +
        label(b) +
        "). What explains the change in margin, coverage and policy?";
}
