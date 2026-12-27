import { language, localDecimal, t } from "./locale";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import {
  companySchema,
  money,
  amount,
  decimal,
  group,
  post,
  type Analysis,
} from "./api";
import { margin, ratio, curveExplanation } from "./finance";

const crossing = z.object({
  state: z.enum(["found", "missing", "undefined", "limit", "below"]),
  principal: amount.nullable(),
});
const point = z.object({
  principal: amount,
  payment: amount,
  dscr: amount,
  dscr_exact: decimal,
  margin: amount,
  margin_exact: decimal,
});
const shape = z.object({
  case_id: z.string(),
  period: z.string(),
  snapshot_version: z.string(),
  company_assumptions: companySchema,
  policy: z.string(),
  annual_rate_pct: decimal,
  term_years: z.number(),
  maximum: amount,
  crossings: z.object({ "1.00": crossing, "1.25": crossing }),
  points: z.array(point).max(67),
});
type Series = z.infer<typeof shape>;
type Point = z.infer<typeof point>;
type Props = { v: Analysis; enabled: boolean; load: (value: string) => void };

function matches(s: Series, v: Analysis) {
  return (
    s.case_id === v.case_id &&
    s.period === v.period &&
    s.snapshot_version === v.snapshot_version &&
    JSON.stringify(s.company_assumptions) ===
      JSON.stringify(v.company_assumptions) &&
    s.policy === v.projected.policy &&
    s.annual_rate_pct === v.inputs.annual_rate_pct &&
    s.term_years === v.inputs.term_years &&
    Number(s.maximum) >= Number(v.inputs.principal_mad)
  );
}

export async function reportSeries(v: Analysis, signal: AbortSignal) {
  const s = shape.parse(await post("sensitivity", v.inputs, signal));
  if (!matches(s, v)) throw Error("Unexpected sensitivity response");
  return s;
}
export function Sensitivity({ v, enabled, load }: Props) {
  const cache = useRef<Series[]>([]);
  const [series, setSeries] = useState<Series>();
  const [failed, fail] = useState(false);
  const [retry, setRetry] = useState(0);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!enabled || v.cash_flow === null || v.current.service === null) return;
    const hit = cache.current.find((s) => matches(s, v));
    fail(false);
    if (hit) {
      setSeries(hit);
      return;
    }
    const ctl = new AbortController();
    void post("sensitivity", v.inputs, ctl.signal)
      .then((raw) => {
        if (ctl.signal.aborted) return;
        const s = shape.parse(raw);
        if (!matches(s, v) || !s.points.length)
          throw new Error("Invalid curve");
        cache.current = [s, ...cache.current.slice(0, 5)];
        setSeries(s);
      })
      .catch(() => {
        if (!ctl.signal.aborted) fail(true);
      });
    return () => ctl.abort();
  }, [v, enabled, retry]);
  if (!enabled && (!series || !matches(series, v))) return null;
  if (v.cash_flow === null || v.current.service === null)
    return (
      <p className="muted">
        {t(
          "Sensitivity and break-even require both annual cash flow and debt service.",
        )}
      </p>
    );
  if (failed)
    return (
      <p role="alert">
        {t("Sensitivity unavailable.")}{" "}
        <button className="plain" onClick={() => setRetry((n) => n + 1)}>
          {t("Retry chart")}
        </button>
      </p>
    );
  if (!series || !matches(series, v))
    return (
      <div className="curve-loading" role="status">
        {t("Calculating sensitivity…")}
      </div>
    );
  const limit = series.crossings["1.00"];
  const messages = {
    below: t(
      "Cash flow is below existing service. No nonnegative additional principal achieves 1.00× coverage.",
    ),
    missing: t("Annual inputs are missing."),
    undefined: t(
      "Coverage at zero principal is undefined because annual debt service is zero. No nonnegative additional principal achieves 1.00× coverage.",
    ),
    limit: t("Coverage holds through the 10,000,000 MAD application limit."),
    found: t("Largest loan with at least 1.00× coverage"),
  };
  return (
    <section
      className="sensitivity"
      aria-label={t("Loan sensitivity")}
      aria-disabled={!enabled}
    >
      <div className="between">
        <h3>
          {t("Coverage by loan amount")}{" "}
          {v.inputs.overrides && (
            <span className="hypo">{t("Hypothetical")}</span>
          )}
        </h3>
        <button
          className="plain"
          disabled={!enabled}
          aria-expanded={show}
          onClick={() => setShow(!show)}
        >
          {t("Find 1.00× break-even")}
        </button>
      </div>
      {!show && (limit.state === "below" || limit.state === "undefined") && (
        <p className="source-warning">{messages[limit.state]}</p>
      )}
      {show && (
        <div className="break-even">
          <div>
            {messages[limit.state]}{" "}
            {limit.state === "found" && <b>{group(limit.principal)} MAD</b>}
            <small>
              {t("At")} {localDecimal(series.annual_rate_pct)}%{" "}
              {language() === "fr" ? "sur" : "for"} {series.term_years}{" "}
              {t("years. Analytical limit only, not a credit recommendation.")}
            </small>
          </div>
          {limit.principal !== null && (
            <button
              className="run"
              disabled={!enabled}
              onClick={() => load(limit.principal!)}
            >
              {t("Use this amount")}
            </button>
          )}
        </div>
      )}
      {v.projected.dscr_exact === null ? (
        <p className="muted curve-empty" role="status">
          {curveExplanation(v)}
        </p>
      ) : (
        series.points.length > 0 && (
          <Plot enabled={enabled} v={v} series={series} load={load} />
        )
      )}
    </section>
  );
}

function Plot({
  enabled,
  v,
  series,
  load,
}: {
  enabled: boolean;
  v: Analysis;
  series: Series;
  load: Props["load"];
}) {
  const [width, setWidth] = useState(520);
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setWidth(entry.contentRect.width);
    });
    observer.observe(svg.current!);
    return () => observer.disconnect();
  }, []);
  const [preview, setPreview] = useState<number>();
  const selected = Number(v.inputs.principal_mad);
  useEffect(() => setPreview(undefined), [v]);
  const exact: Point | undefined =
    v.projected.dscr === null
      ? undefined
      : {
          principal: v.inputs.principal_mad,
          payment: v.payment,
          dscr: v.projected.dscr!,
          dscr_exact: v.projected.dscr_exact!,
          margin: v.projected.margin!,
          margin_exact: v.projected.margin_exact!,
        };
  const hits = Object.values(series.crossings)
    .filter((c) => c.state === "found")
    .map((c) => Number(c.principal));
  const max = Math.min(
    Number(series.maximum),
    Math.max(50000, selected * 1.15, ...hits.map((h) => h * 1.2)),
  );
  const points = [
    ...series.points.filter(
      (p) => Number(p.principal) !== selected && Number(p.principal) <= max,
    ),
    ...(exact ? [exact] : []),
  ].sort((a, b) => Number(a.principal) - Number(b.principal));
  const index = exact ? points.indexOf(exact) : 0;
  const active = points[preview ?? index] ?? points[index];
  const left = 44,
    right = width - 10,
    top = 14,
    bottom = 138;
  // Compress extreme tails only, preserving linear space around policy thresholds.
  const peak = Math.max(...points.map((p) => Math.abs(Number(p.dscr_exact))));
  const compression = 0.65 / Math.max(1, Math.log1p(peak));
  const scale = (n: number) =>
    n > 1.5
      ? 1.5 + compression * Math.log1p(n - 1.5)
      : n < 0
        ? -compression * Math.log1p(-n)
        : n;
  const values = points.map((p) => scale(Number(p.dscr_exact)));
  const minY = Math.min(0.91, Math.min(...values) - 0.06);
  const maxY = Math.max(1.34, Math.max(...values) * 1.05);
  const x = (p: Point) => left + (Number(p.principal) / max) * (right - left);
  const y = (value: number) =>
    bottom - ((scale(value) - minY) / (maxY - minY)) * (bottom - top);
  const py = (p: Point) => y(Number(p.dscr_exact));
  const coords = points.map((p) => x(p) + "," + py(p)).join(" ");
  function nearest(px: number) {
    const local = px - svg.current!.getBoundingClientRect().left;
    return points.reduce(
      (best, p, i) =>
        Math.abs(x(p) - local) < Math.abs(x(points[best]) - local) ? i : best,
      0,
    );
  }
  function select(p: Point) {
    if (enabled) load(p.principal);
  }
  const hint =
    money(active.principal) +
    t(" MAD · Payment ") +
    group(active.payment) +
    t(" · Margin ") +
    margin(active).label +
    " · DSCR " +
    ratio(active);
  return (
    <>
      <svg
        className="plot"
        ref={svg}
        width="100%"
        height="164"
        role="slider"
        aria-disabled={!enabled}
        tabIndex={enabled ? 0 : -1}
        aria-label={t("Principal on coverage curve")}
        aria-valuemin={Number(points[0].principal)}
        aria-valuemax={Number(points.at(-1)!.principal)}
        aria-valuenow={Number(active.principal)}
        aria-valuetext={hint}
        onPointerMove={(e) => setPreview(nearest(e.clientX))}
        onPointerLeave={() => setPreview(undefined)}
        onClick={(e) => select(points[nearest(e.clientX)])}
        onBlur={() => setPreview(undefined)}
        onKeyDown={(e) => {
          const pos = preview ?? index;
          const keys: Record<string, number> = {
            ArrowLeft: pos - 1,
            ArrowDown: pos - 1,
            ArrowRight: pos + 1,
            ArrowUp: pos + 1,
            Home: 0,
            End: points.length - 1,
          };
          if (e.key === "Enter") {
            e.preventDefault();
            select(active);
          } else if (Object.hasOwn(keys, e.key)) {
            e.preventDefault();
            setPreview(Math.max(0, Math.min(points.length - 1, keys[e.key])));
          }
        }}
      >
        <defs>
          <linearGradient id="shade" x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="#26ae75" stopOpacity=".2" />
            <stop offset="1" stopColor="#26ae75" stopOpacity=".015" />
          </linearGradient>
        </defs>
        <polygon
          points={
            left +
            "," +
            bottom +
            " " +
            coords +
            " " +
            x(points.at(-1)!) +
            "," +
            bottom
          }
          fill="url(#shade)"
        />
        {[1.25, 1].map((n) => (
          <g key={n}>
            <path
              d={"M" + left + " " + y(n) + "H" + right}
              stroke={n === 1 ? "#b55026" : "#77988d"}
              strokeDasharray="5 4"
            />
            <text x="0" y={y(n) + (n === 1 ? 7 : 1)}>
              {localDecimal(n.toFixed(2))}×
            </text>
          </g>
        ))}
        <polyline
          points={coords}
          fill="none"
          stroke="#0d7258"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        {points
          .filter((p) => hits.includes(Number(p.principal)))
          .map((p) => (
            <circle
              key={p.principal}
              cx={x(p)}
              cy={py(p)}
              r="4"
              fill="white"
              stroke="#215047"
              strokeWidth="2"
            />
          ))}
        {exact && (
          <>
            <path
              d={"M" + x(exact) + " " + py(exact) + "V" + bottom}
              stroke="#0d7258"
              strokeDasharray="3 3"
            />
            <circle
              cx={x(exact)}
              cy={py(exact)}
              r="6"
              stroke="#123e32"
              strokeWidth="2.5"
              fill="#c2fa6a"
            />
          </>
        )}
        {active !== exact && (
          <circle cx={x(active)} cy={py(active)} r="5" fill="#132e28" />
        )}
        <text x={left} y={158}>
          0
        </text>
        <text x={(left + right) / 2} textAnchor="middle" y={158}>
          {t("Principal · MAD")}
        </text>
        <text x={right} textAnchor="end" y={158}>
          {group(String(Math.ceil(max)))}
        </text>
      </svg>
      <div className="point-info">
        <b>
          {!enabled
            ? t("Historical")
            : active === exact
              ? t("Selected")
              : t("Preview")}{" "}
          · {money(active.principal)} MAD
        </b>
        <span>
          {t("Payment")} {group(active.payment)}
        </span>
        <span>
          {t("Margin")} {margin(active).label}
        </span>
        <span title={group(active.dscr) + "×"}>DSCR {ratio(active)}</span>
      </div>
      <div className="crossings">
        {(["1.00", "1.25"] as const).map((k) => {
          const c = series.crossings[k];
          return c.state === "found" ? (
            <button
              key={k}
              className="plain"
              disabled={!enabled}
              onClick={() => enabled && load(c.principal!)}
            >
              {localDecimal(k)}
              {t("× limit ·")} {group(c.principal)} MAD
            </button>
          ) : null;
        })}
      </div>
      <small>
        {values.some((n) => n < 0 || n > 1.5) &&
          t("Vertical scale compressed outside 0–1.50×. ")}
        {t(
          "Hover or use arrow keys to preview. Tap a point or press Enter to load it.",
        )}
      </small>
    </>
  );
}
