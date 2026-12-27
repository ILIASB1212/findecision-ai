import { language, t } from "./locale";
import {
  BookOpen,
  ChevronDown,
  Calculator,
  FileText,
  Pin,
  TriangleAlert,
  ArrowUpRight,
  ShieldCheck,
  MessagesSquare,
} from "lucide-react";
import {
  group,
  companySummary,
  localSource,
  loanQuestion,
  section,
  same,
  describe,
  draftOf,
  type Analysis,
  type Output,
} from "./api";

import {
  ratio,
  margin,
  reason,
  missing,
  difference,
  transition,
} from "./finance";
import { Comparison, comparisonQuestion, type Pair } from "./Comparison";
import { Sensitivity } from "./Sensitivity";
import type { Scenario } from "./useScenario";

export function Sources({ data }: { data: Output }) {
  const docs = data.tool === "search_evidence" ? data.passages : data.sources;
  return (
    <div className="sources">
      {data.tool === "simulate_loan" && data.inputs.overrides && (
        <p>
          <b className="hypo">{t("Hypothetical")}</b> {companySummary(data)}
          {t(". The passages below describe the original snapshot and policy.")}
        </p>
      )}
      {docs.map(localSource).map((doc) => (
        <article key={doc.id}>
          <a
            href={section(data.case_id, doc.id)}
            target="_blank"
            rel="noreferrer"
          >
            {doc.section}
            <ArrowUpRight size={15} />
          </a>
          <p>{doc.excerpt}</p>
          <small>
            {doc.document_id} · {doc.id}
          </small>
        </article>
      ))}
    </div>
  );
}

export function Verified({ data: v }: { data: Output }) {
  if (v.tool === "simulate_loan")
    return (
      <p>
        {v.inputs.overrides && (
          <>
            <b className="hypo">{t("Hypothetical")}</b> {companySummary(v)}
            .{" "}
          </>
        )}
        {describe(draftOf(v))}
        {t(". Annual payment adds")} {group(v.payment)} MAD.{" "}
        {missing(v) || (
          <>
            DSCR {v.current.dscr !== null ? ratio(v.current) + " → " : ""}
            {ratio(v.projected)}. {margin(v.projected).title}.
          </>
        )}{" "}
        {v.projected.rule} · {t(v.projected.status)}.
      </p>
    );
  if (v.tool === "analyze_liquidity")
    return (
      <p>
        {t("Working capital")} {group(v.fr)} {t("MAD less funding needs of")}{" "}
        {group(v.bfr)} {t("MAD gives net treasury of")} {group(v.treasury)} MAD.
      </p>
    );
  return null;
}

export type Ask = (question: string, pair?: Pair) => void;

export function Results({
  data: v,
  model: m,
  ask,
}: {
  data: Analysis;
  model: Scenario;
  ask?: Ask;
}) {
  const { current: a, projected: b, liquidity: l } = v;
  const hypothetical = !!v.inputs.overrides;
  const original = v.original_baseline;
  const previous = m.pin ?? m.previous;
  const compare = previous && !same(draftOf(previous), draftOf(v));
  const incomplete = missing(v);
  const cash = margin(b);
  const amount = (value: string | null) =>
    value === null ? t("Unavailable") : group(value) + " MAD";
  const active = !!m.current;
  return (
    <div className={"results" + (active ? "" : " historical")}>
      <div className="between">
        <h2>{active ? t("Debt service coverage") : t("Last calculation")}</h2>
        <span className={!active || incomplete ? "stale" : "verified"}>
          <ShieldCheck />
          {!active
            ? t("Historical · ") + describe(draftOf(v))
            : incomplete
              ? t("Incomplete data")
              : t("Verified calculation")}
        </span>
      </div>
      <div className={"chart " + cash.kind} key={JSON.stringify(v.inputs)}>
        <div>
          <span className="muted">
            {t("Projected DSCR")}{" "}
            {hypothetical && <b className="hypo">{t("Hypothetical")}</b>}
          </span>
          <div
            title={b.dscr === null ? missing(v) : group(b.dscr) + "×"}
            className={"metric" + (ratio(b).length > 9 ? " compact" : "")}
          >
            {ratio(b)}
          </div>
          <strong className={"risk " + b.rule}>
            {b.rule} · {t(b.status)}
          </strong>
        </div>
        <div>
          <strong className="margin-title">{incomplete || cash.title}</strong>
          <p>
            {incomplete
              ? t("Annual payment ") + amount(v.payment)
              : cash.detail}
          </p>
          {!incomplete && (
            <small>
              {t("Baseline")} {margin(a).label} {t("MAD · Change")}{" "}
              {difference(b.margin_exact, a.margin_exact).replace(/ MAD$/, "")}{" "}
              MAD
            </small>
          )}
        </div>
      </div>
      {!incomplete && <p className="rule-reason">{reason(v)}</p>}
      <Sensitivity
        v={v}
        enabled={active}
        load={(value) =>
          m.edit(
            { ...m.draft, principal_mad: group(value.replace(/\.00$/, "")) },
            true,
          )
        }
      />
      <div className="scenario-actions">
        {!m.pin && (
          <button
            className="plain"
            disabled={!active || !!incomplete}
            onClick={m.save}
          >
            <Pin />
            {t("Pin A")}
          </button>
        )}
        {m.pin && (
          <>
            <b>
              {t("Pinned A ·")} {describe(draftOf(m.pin))}{" "}
              {m.pin.inputs.overrides && (
                <span className="hypo">{t("Hypothetical")}</span>
              )}
            </b>
            <button
              className="plain"
              disabled={!active || !compare}
              onClick={m.swap}
            >
              {t("Swap A and B")}
            </button>
            <button className="plain" onClick={m.restore}>
              {t("Restore A")}
            </button>
            <button className="plain" onClick={m.remove}>
              {t("Remove pin")}
            </button>
          </>
        )}
        {ask && active && (
          <button
            className="plain prepare-question"
            onClick={() => {
              if (incomplete)
                ask(
                  t("For ") +
                    describe(draftOf(v)) +
                    t(
                      ", explain why coverage is unavailable. Which figures can we still calculate? ",
                    ),
                );
              else if (previous && compare)
                ask(comparisonQuestion(previous, v), [
                  draftOf(previous),
                  draftOf(v),
                ]);
              else ask(loanQuestion(draftOf(v), v.case_id));
            }}
          >
            <MessagesSquare />
            {incomplete
              ? t("Ask about missing data")
              : compare
                ? t("Ask AI to compare scenarios")
                : t("Ask AI about this scenario")}
          </button>
        )}
      </div>
      {m.pin && active && (
        <aside className="previous">
          <b>{t("Pinned A and live B")}</b>
          <Comparison a={m.pin} b={v} />
        </aside>
      )}
      {!m.pin && previous && compare && active && (
        <aside className="previous">
          <b>{t("Previous scenario")}</b> · {describe(draftOf(previous))}{" "}
          {previous.inputs.overrides && (
            <b className="hypo">{t("Hypothetical")}</b>
          )}
          {(hypothetical || previous.inputs.overrides) && (
            <p>{companySummary(previous)}</p>
          )}
          <br />
          {t("Annual payment")} {amount(previous.payment)} → {amount(v.payment)}{" "}
          {previous.projected.dscr !== null && b.dscr !== null && (
            <>
              · DSCR {ratio(previous.projected)} → {ratio(b)}
            </>
          )}
          <br />
          {t("Margin")} {margin(previous.projected).label} → {cash.label} MAD
          {transition(previous, v) && <p>{transition(previous, v)}</p>}
        </aside>
      )}
      <div className="table-wrap">
        <table>
          <caption>
            {t("Annual comparison for")} {describe(draftOf(v))}{" "}
            {hypothetical && <b className="hypo">{t("Hypothetical")}</b>}
          </caption>
          <thead>
            <tr>
              <th>{t("Annual figures · MAD")}</th>
              {hypothetical && <th>{t("Original")}</th>}
              <th>{t("Baseline")}</th>
              <th>{m.pin ? t("B · Projected") : t("Projected")}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>{t("Available cash flow")}</th>
              {hypothetical && (
                <td>{group(v.company_assumptions.original.cash_flow)}</td>
              )}
              <td>{group(v.cash_flow)}</td>
              <td>{group(v.cash_flow)}</td>
            </tr>
            <tr>
              <th>{t("New loan payment")}</th>
              {hypothetical && <td>—</td>}
              <td>—</td>
              <td>{group(v.payment)}</td>
            </tr>
            <tr>
              <th>{t("Total debt service")}</th>
              {hypothetical && <td>{group(original.service)}</td>}
              <td>{group(a.service)}</td>
              <td>{group(b.service)}</td>
            </tr>
            <tr>
              <th>{t("Annual margin")}</th>
              {hypothetical && <td>{margin(original).label}</td>}
              <td>{margin(a).label}</td>
              <td>{cash.label}</td>
            </tr>
            <tr>
              <th>DSCR</th>
              {hypothetical && <td>{ratio(original)}</td>}
              <td>{ratio(a)}</td>
              <td>{ratio(b)}</td>
            </tr>
            <tr>
              <th>
                {t("Policy ·")} {a.policy}
              </th>
              {(hypothetical ? [original, a, b] : [a, b]).map((point, i) => (
                <td key={i}>
                  <a
                    href={section(v.case_id, point.rule)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {point.rule}
                    <ArrowUpRight size={13} />
                  </a>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="used">
        {t("Inputs used ·")} {describe(draftOf(v))}{" "}
        {hypothetical && (
          <>
            · {companySummary(v)}
            {t(". Baseline uses these values before adding the loan.")}
          </>
        )}
      </p>
      {a.warnings.length > 0 && (
        <p className="alert">
          <TriangleAlert />
          {t("Negative net treasury of")} {amount(l.treasury)}{" "}
          {t("is held fixed.")}
        </p>
      )}
      {a.service_exact !== null &&
        Number(a.service_exact) === 0 &&
        b.dscr !== null && (
          <p className="alert">
            {t(
              "Baseline DSCR is undefined because existing service is zero. The new payment makes projected coverage calculable.",
            )}
          </p>
        )}
      <details>
        <summary>
          <Calculator />
          {t("Show calculations")}
          <ChevronDown />
        </summary>
        <Verified data={v} />
        <p>
          {t(
            "Annual payment = P × r ÷ (1 − (1 + r)⁻ⁿ), or P ÷ n at zero interest. P is principal, r is the annual rate divided by 100 and n is years.",
          )}
        </p>
        {a.dscr !== null && b.dscr !== null && (
          <p>
            {t("Current DSCR =")} {group(v.cash_flow)} ÷ {group(a.service)} ={" "}
            {group(a.dscr)}×
            <br />
            {t("Projected DSCR =")} {group(v.cash_flow)} ÷ ({group(a.service)} +{" "}
            {group(v.payment)}) ={" "}
            {ratio(b).includes("≈") ? group(b.dscr) + "×" : ratio(b)}
          </p>
        )}
        <p>{v.assumptions.map(t).join(" ")}</p>
        <b>{t("Historical liquidity · MAD")}</b>
        {l.calculations.map((line) => (
          <p key={line}>
            {language() === "fr"
              ? line
                  .replace("Cash − overdraft", "Disponibilités − découvert")
                  .replace(/-?\d+(?:\.\d+)?/g, group)
              : line}
          </p>
        ))}
        <p>
          {t(
            "Working capital (FR) less working capital requirements (BFR) gives net treasury.",
          )}
        </p>
      </details>
      <details>
        <summary>
          <BookOpen />
          {t("View policy")}
          <ChevronDown />
        </summary>
        <p>
          {t(
            "First match wins using unrounded values. Negative treasury is always flagged independently.",
          )}
        </p>
        {[a, b].map((point, i) => (
          <p key={i}>
            <b>
              {i ? t("Projected") : t("Current")} · {point.rule}
            </b>{" "}
            {point.reasons.map(t).join(" ")}
          </p>
        ))}
        <a href={section(v.case_id, "R1")} target="_blank" rel="noreferrer">
          {t("All six rules · demo-v1")} <ArrowUpRight />
        </a>
      </details>
      <details>
        <summary>
          <FileText />
          {t("Source passages")}
          <ChevronDown />
        </summary>
        <Sources data={v} />
      </details>
    </div>
  );
}
