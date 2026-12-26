import { ChevronDown, RotateCcw } from "lucide-react";
import { group, parseFlow, section, type CompanyOverrides } from "./api";
import type { Scenario } from "./useScenario";

const labels = {
  cash_flow: "Annual cash flow available for debt service",
  debt_service: "Existing annual principal plus interest",
};
type Key = keyof CompanyOverrides;

function adjust(original: string, percent: number) {
  const cents = BigInt(original.replace(".", ""));
  const scaled =
    ((cents < 0n ? -cents : cents) * BigInt(100 + percent) + 50n) / 100n;
  return (
    (cents < 0n ? "-" : "") +
    String(scaled / 100n) +
    "." +
    String(scaled % 100n).padStart(2, "0")
  );
}
function errorFor(key: Key, value?: string) {
  if (value === undefined) return "";
  try {
    parseFlow(key, value);
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : "Check this amount.";
  }
}
export function CompanyAssumptions({ model: m }: { model: Scenario }) {
  const v = m.latest;
  if (!v) return null;
  const { original, effective } = v.company_assumptions;
  const overrides = m.draft.overrides;
  const open = m.companyOpen;
  const absent = original.cash_flow === null;
  function edit(key: Key, value?: string, immediate = false) {
    const next = { ...overrides };
    if (value === undefined) delete next[key];
    else next[key] = value;
    m.edit(
      { ...m.draft, overrides: Object.keys(next).length ? next : undefined },
      immediate,
    );
  }
  return (
    <div className="business">
      <p className="context-line">
        {!m.current && "Last calculation · "}
        {v.inputs.overrides && <b className="hypo">Hypothetical</b>} Cash flow{" "}
        <b>{group(effective.cash_flow)}</b> · Existing service{" "}
        <b>{group(effective.debt_service)}</b> · Historical treasury{" "}
        <b>{group(v.liquidity.treasury)}</b> MAD
      </p>
      <div className="business-tools">
        <button
          className="plain disclosure"
          aria-controls="company-panel"
          aria-expanded={open}
          onClick={() => m.setCompanyOpen(!open)}
        >
          Edit company assumptions <ChevronDown />
        </button>
        {(open || overrides) && (
          <button
            className="plain"
            disabled={!overrides}
            onClick={() => m.edit({ ...m.draft, overrides: undefined }, true)}
          >
            <RotateCcw /> Reset assumptions
          </button>
        )}
      </div>
      {absent && (
        <p className="source-warning">
          Annual cash flow is missing from the original snapshot.{" "}
          {overrides?.cash_flow === undefined && (
            <button className="plain" onClick={m.showMissing}>
              Supply a hypothetical cash flow
            </button>
          )}
        </p>
      )}
      <div id="company-panel" hidden={!open}>
        <div className="business-grid">
          {(["cash_flow", "debt_service"] as const).map((key) => {
            const raw = overrides?.[key],
              error = errorFor(key, raw);
            const originalValue = original[key];
            const reset =
              key === "cash_flow" ? "Reset cash flow" : "Reset debt payments";
            return (
              <div key={key}>
                <label htmlFor={key}>{labels[key]}</label>
                <div className="field">
                  <input
                    id={key}
                    form="loan-form"
                    inputMode="decimal"
                    maxLength={22}
                    aria-invalid={!!error}
                    aria-describedby={key + "-info"}
                    placeholder="Missing"
                    value={
                      raw ??
                      (originalValue === null ? "" : group(originalValue))
                    }
                    onChange={(e) => edit(key, e.target.value)}
                  />{" "}
                  MAD
                  <button
                    className="plain"
                    disabled={raw === undefined}
                    aria-label={reset}
                    title={reset}
                    onClick={() => edit(key, undefined, true)}
                  >
                    <RotateCcw />
                  </button>
                </div>
                <div id={key + "-info"}>
                  <small>
                    Original · {group(originalValue)}{" "}
                    {raw !== undefined && <b className="hypo">Hypothetical</b>}
                  </small>
                  {error && <p className="field-error">{error}</p>}
                </div>
              </div>
            );
          })}
        </div>
        <div
          className="shortcuts"
          role="group"
          aria-label="Cash flow relative to original"
        >
          <span>Cash flow</span>
          {[-20, -10, 0, 10].map((p) => {
            const value =
              p && original.cash_flow !== null
                ? adjust(original.cash_flow, p)
                : undefined;
            return (
              <button
                key={p}
                disabled={absent && p !== 0}
                aria-pressed={
                  p === 0
                    ? overrides?.cash_flow === undefined
                    : value !== undefined && overrides?.cash_flow === value
                }
                onClick={() => edit("cash_flow", value, true)}
              >
                {p === 0 ? "Original" : (p < 0 ? "−" : "+") + Math.abs(p) + "%"}
              </button>
            );
          })}
        </div>
        <p className="snapshot">
          <a href={section(m.id, "flows")} target="_blank" rel="noreferrer">
            Original FY2025 evidence
          </a>{" "}
          · {v.sources.find((s) => s.id === "flows")?.excerpt}
        </p>
        <small>
          Edits affect this scenario only. Zero debt service makes DSCR
          undefined until there is a payment.
        </small>
      </div>
    </div>
  );
}
