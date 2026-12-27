import { language, localDecimal, t } from "./locale";
import { ArrowRight, RotateCcw, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { ExportReport } from "./ExportReport";
import { CompanyAssumptions } from "./CompanyAssumptions";
import { group, type defaults } from "./api";
import { Results, type Ask } from "./Results";
import type { Scenario } from "./useScenario";

const fields = [
  ["principal_mad", "Loan amount", "MAD", 0, 10000000, 0.01],
  ["annual_rate_pct", "Annual rate", "%", 0, 50, 0.00000001],
  ["term_years", "Term", "years", 1, 30, 1],
] as const;

function numeric(key: keyof typeof defaults, text: string) {
  const value =
    key === "principal_mad"
      ? text.replace(/\s/g, "").replace(/,(?=\d{3}(?:,|\.|$))/g, "")
      : text;
  return Number(value.replace(",", "."));
}
export function Calculator({
  model: m,
  ask,
  company,
}: {
  model: Scenario;
  ask?: Ask;
  company: string;
}) {
  const [large, toggle] = useState(false);
  const wide =
    large || numeric("principal_mad", m.draft.principal_mad) > 1000000;
  const latest = m.latest;
  const busy = m.phase === "loading";
  function update(key: keyof typeof defaults, value: string) {
    m.edit({ ...m.draft, [key]: value });
  }
  return (
    <section className="panel calculator" id="calculator">
      <div className="between">
        <h2>
          <SlidersHorizontal />
          {t("Local calculator")}
        </h2>
        <div className="calc-tools">
          <ExportReport company={company} model={m} />
          <button
            className="plain"
            onClick={() => {
              toggle(false);
              m.reset();
            }}
          >
            <RotateCcw />
            {t("Reset")}
          </button>
        </div>
      </div>
      <CompanyAssumptions model={m} />
      <form
        id="loan-form"
        onSubmit={(e) => {
          e.preventDefault();
          m.flush();
        }}
      >
        {fields.map(([key, name, unit, min, limit, step]) => {
          const label = t(name),
            suffix = t(unit);
          const value = numeric(key, m.draft[key]);
          const max = key === "principal_mad" && !wide ? 1000000 : limit;
          const valid = Number.isFinite(value) && value >= min && value <= max;
          return (
            <div className="assumption" key={key}>
              <label>
                {label}
                <span className="field">
                  <input
                    aria-label={label}
                    inputMode={key === "term_years" ? "numeric" : "decimal"}
                    value={
                      language() === "fr" &&
                      key === "principal_mad" &&
                      /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(m.draft[key])
                        ? localDecimal(m.draft[key])
                        : m.draft[key]
                    }
                    maxLength={20}
                    onChange={(e) => update(key, e.target.value)}
                  />
                  {suffix}
                </span>
              </label>
              <input
                className="range"
                type="range"
                aria-label={label + " " + t("slider")}
                aria-valuetext={
                  valid ? m.draft[key] + " " + suffix : t("Enter a valid value")
                }
                min={min}
                max={max}
                step={step}
                value={valid ? value : min}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  m.dragStart();
                  if (wide && key === "principal_mad") toggle(true);
                }}
                onLostPointerCapture={m.dragEnd}
                onChange={(e) => {
                  const v = e.currentTarget.valueAsNumber;
                  const str =
                    key === "principal_mad"
                      ? group(String(Math.round(v)))
                      : key === "annual_rate_pct"
                        ? String(Math.round(v * 100) / 100)
                        : String(v);
                  update(key, str);
                }}
                onKeyDown={(e) => {
                  if (
                    ![
                      "ArrowUp",
                      "ArrowRight",
                      "ArrowDown",
                      "ArrowLeft",
                    ].includes(e.key)
                  )
                    return;
                  e.preventDefault();
                  const delta =
                    key === "principal_mad"
                      ? e.shiftKey
                        ? 1000
                        : 1
                      : key === "term_years"
                        ? 1
                        : 0.1;
                  const next = Math.min(
                    max,
                    Math.max(
                      min,
                      (valid ? value : min) +
                        (["ArrowUp", "ArrowRight"].includes(e.key) ? 1 : -1) *
                          delta,
                    ),
                  );
                  update(
                    key,
                    key === "principal_mad"
                      ? group(String(Number(next.toFixed(2))))
                      : String(Number(next.toFixed(8))),
                  );
                }}
              />
            </div>
          );
        })}
        <button className="run" type="submit" disabled={busy}>
          {t("Run scenario")}
          <ArrowRight />
        </button>
      </form>
      <div className="between mode-line">
        <button
          className="plain"
          disabled={numeric("principal_mad", m.draft.principal_mad) > 1000000}
          onClick={() => toggle(!large)}
        >
          {t("Slider range ·")} {wide ? "10M" : "1M"} MAD
        </button>
        <span role="status" className={busy ? "updating" : undefined}>
          {busy
            ? t("Updating…")
            : m.phase === "pending"
              ? t("Inputs changed · Updating")
              : t("Auto-calculate on")}
        </span>
      </div>
      {m.message && (
        <div role="alert">
          {m.phase === "invalid"
            ? t("Check inputs · ")
            : t("Request failed · ")}
          {m.message}
          {m.phase === "failed" && (
            <button className="plain" onClick={m.flush}>
              {t("Retry calculation")}
            </button>
          )}
        </div>
      )}
      {latest && <Results model={m} data={latest} ask={ask} />}
    </section>
  );
}
