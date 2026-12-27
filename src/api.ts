import { language, localDecimal, t } from "./locale";
import { z } from "zod";

export const notice =
  "Synthetic data · Illustrative policy · For demonstration only.";
export const FY = "FY2025";
export const names = [
  "get_financial_snapshot",
  "analyze_liquidity",
  "simulate_loan",
  "search_evidence",
];
export const defaults = {
  principal_mad: "500,000",
  annual_rate_pct: "6",
  term_years: "5",
};
export type CompanyOverrides = { cash_flow?: string; debt_service?: string };
export type Draft = typeof defaults & { overrides?: CompanyOverrides };
export const decimal = z
  .string()
  .regex(/^-?\d+(?:\.\d+)?$/)
  .max(96);
export const amount = z.string().regex(/^-?\d+\.\d{2}$/);
const flows = z.object({
  cash_flow: amount.nullable(),
  debt_service: amount.nullable(),
});
const origin = z.enum(["snapshot", "hypothetical", "missing"]);
export const companySchema = z.object({
  original: flows,
  effective: flows,
  provenance: z.object({ cash_flow: origin, debt_service: origin }),
});
export const overrideSchema = z
  .object({
    cash_flow: z.string().optional(),
    debt_service: z.string().optional(),
  })
  .strict();
const rule = z.enum(["R1", "R2", "R3", "R4", "R5", "R6"]);
const evidenceId = z.union([
  rule,
  z.enum(["flows", "balance", "coverage", "annuity", "treasury", "sample"]),
]);
const source = z.object({
  fr: z.object({ section: z.string(), excerpt: z.string() }),
  id: evidenceId,
  section: z.string(),
  excerpt: z.string(),
  document_id: z.string(),
  version: z.string(),
});
const result = z.object({
  evidence: z.array(evidenceId),
  service: amount.nullable(),
  service_exact: decimal.nullable(),
  dscr: amount.nullable(),
  dscr_exact: decimal.nullable(),
  margin: amount.nullable(),
  margin_exact: decimal.nullable(),
  status: z.enum([
    "Insufficient information",
    "Escalate for review",
    "High repayment risk",
    "Manual review",
    "Pass initial screen",
  ]),
  rule,
  reasons: z.array(z.string()),
  warnings: z.array(z.string()),
  policy: z.literal("demo-v1"),
});
const liquidity = z.object({
  assets: amount,
  funding: amount,
  balanced: z.boolean(),
  cash_less_overdraft: amount,
  warnings: z.array(z.string()),
  evidence: z.array(evidenceId),
  fr: amount,
  bfr: amount,
  treasury: amount.nullable(),
  calculations: z.array(z.string()),
});
const context = z.object({
  case_id: z.enum(["atlas", "cedar", "dune"]),
  period: z.literal(FY),
});
export const sessionSchema = z.object({
  cases: z
    .array(z.object({ id: context.shape.case_id, name: z.string() }))
    .min(1),
  period: z.literal(FY),
});
export type Session = z.infer<typeof sessionSchema>;
const base = context.extend({
  company: z.string(),
  unit: z.literal("MAD"),
  evidence: z.array(evidenceId).optional(),
  notice: z.literal(notice),
  snapshot_version: z.literal("fy25-v1"),
  sources: z.array(source),
});
const loan = base.extend({
  tool: z.literal("simulate_loan"),
  company_assumptions: companySchema,
  original_baseline: result,
  inputs: context.extend({
    overrides: overrideSchema.optional(),
    principal_mad: z.string().regex(/^\d+(\.\d+)?$/),
    annual_rate_pct: z.string().regex(/^\d+(\.\d+)?$/),
    term_years: z.number().int().min(1).max(30),
  }),
  payment: amount,
  payment_exact: decimal,
  change: amount.nullable(),
  cash_flow: amount.nullable(),
  current: result,
  projected: result,
  liquidity,
  assumptions: z.array(z.string()),
});
export const output = z.discriminatedUnion("tool", [
  loan,
  base.extend({ tool: z.literal("analyze_liquidity"), ...liquidity.shape }),
  base.extend({
    tool: z.literal("search_evidence"),
    passages: z.array(source).max(5),
    mode: z.string(),
    missing: z.string().nullable(),
  }),
  base.extend({
    tool: z.literal("get_financial_snapshot"),
    fields: z.record(z.string(), amount.nullable()),
  }),
]);
export type Analysis = z.infer<typeof loan>;
export type Output = z.infer<typeof output>;
export function localSource(doc: z.infer<typeof source>) {
  return language() === "fr" ? { ...doc, ...doc.fr } : doc;
}
export const section = (id: string, key: string) =>
  "/api/docs/" +
  encodeURIComponent(id) +
  "/" +
  FY +
  (language() === "fr" ? "?lang=fr" : "") +
  "#" +
  encodeURIComponent(key);
let renewal: Promise<boolean> | undefined;

/** Retry only read-only local tools. Never replay a provider message. */
export async function sessionFetch(url: string | URL, init: RequestInit = {}) {
  const target = new URL(url, location.href);
  const timeout = AbortSignal.timeout(15000);
  const options = {
    ...init,
    signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  };
  const response = await fetch(target, options);
  if (
    response.status !== 401 ||
    target.origin !== location.origin ||
    !(
      target.pathname === "/api/mcp" ||
      target.pathname === "/api/sensitivity" ||
      target.pathname.startsWith("/api/tools/")
    )
  )
    return response;
  renewal ??= fetch("/api/session", {
    method: "POST",
    signal: AbortSignal.timeout(5000),
  })
    .then((res) => res.ok)
    .finally(() => {
      renewal = undefined;
    });
  return (await renewal) ? fetch(target, options) : response;
}

export async function post(path: string, args?: unknown, signal?: AbortSignal) {
  const response = await sessionFetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args ?? {}),
    signal,
  });
  if (!response.ok)
    throw new Error(
      response.status === 401
        ? t("Session expired. Reload this page.")
        : response.status === 429
          ? t("Too many requests. Retry in a minute.")
          : t("Financial service unavailable. Retry shortly."),
    );
  return response.json();
}
export function validateOutput(raw: unknown, id: string) {
  const v = output.parse(raw);
  if (
    v.case_id !== id ||
    (v.tool === "simulate_loan" && v.inputs.case_id !== id)
  )
    throw new Error("Case mismatch");
  return v;
}
export function draftOf(v: Analysis): Draft {
  return {
    principal_mad: money(v.inputs.principal_mad),
    overrides: v.inputs.overrides,
    annual_rate_pct: v.inputs.annual_rate_pct,
    term_years: String(v.inputs.term_years),
  };
}
function normalize(value: string) {
  const [whole, part] = value.split(".");
  const fraction = part?.replace(/0+$/, "");
  return String(Number(whole)) + (fraction ? "." + fraction : "");
}
export function parseFlow(key: keyof CompanyOverrides, raw: string) {
  const text = raw.trim().replace(/[\u00a0\u202f]/g, " ");
  const value = text
    .replace(/ /g, "")
    .replace(/,(?=\d{3}(?:,|\.|$))/g, "")
    .replace(",", ".");
  if (key === "debt_service" && text.startsWith("-"))
    throw new Error(t("Existing debt payments cannot be negative."));
  if (
    !/^-?(?:\d{1,9}|\d{1,3}(?:[ ,]\d{3}){1,2})(?:[.,]\d{1,2})?$/.test(text) ||
    !/^-?\d{1,9}(?:\.\d{1,2})?$/.test(value) ||
    Math.abs(Number(value)) > 100000000
  )
    throw new Error(
      t("Enter ") +
        (key === "cash_flow" ? "−100,000,000" : "0") +
        t(" to 100,000,000 MAD with up to two decimal places."),
    );
  const [whole, part = ""] = value.replace(/^-/, "").split(".");
  return (
    (Number(value) < 0 ? "-" : "") + Number(whole) + "." + part.padEnd(2, "0")
  );
}
function normalized(overrides?: CompanyOverrides) {
  const values: CompanyOverrides = {};
  for (const key of ["cash_flow", "debt_service"] as const) {
    const raw = overrides?.[key];
    if (raw !== undefined) values[key] = parseFlow(key, raw);
  }
  return Object.keys(values).length ? { overrides: values } : {};
}
export function inputs(d: Draft, id: string) {
  const raw = d.principal_mad.trim().replace(/[\u00a0\u202f]/g, " ");
  const principal = raw
    .replace(/[\s\u00a0\u202f]/g, "")
    .replace(/,(?=\d{3}(?:,|\.|$))/g, "")
    .replace(",", ".");
  const rate = d.annual_rate_pct.trim().replace(",", ".");
  const term = Number(d.term_years);
  if (
    !/^(?:\d{1,8}|\d{1,3}(?:[,\s]\d{3}){1,2})(?:[.,]\d{1,2})?$/.test(raw) ||
    !/^\d{1,8}(?:\.\d{1,2})?$/.test(principal) ||
    Number(principal) > 10000000
  )
    throw new Error(
      t(
        "Enter a principal from 0 to 10,000,000 MAD with up to two decimal places.",
      ),
    );
  if (!/^\d{1,2}(?:\.\d{1,8})?$/.test(rate) || Number(rate) > 50)
    throw new Error(t("Enter an annual percentage rate from 0 to 50."));
  if (!/^\d{1,2}$/.test(d.term_years) || term < 1 || term > 30)
    throw new Error(t("Enter a whole term from 1 to 30 years."));
  return {
    case_id: id,
    period: FY,
    principal_mad: normalize(principal),
    annual_rate_pct: normalize(rate),
    term_years: term,
    ...normalized(d.overrides),
  };
}
export function same(a: Draft, b: Draft) {
  try {
    return (
      JSON.stringify(inputs(a, "atlas")) === JSON.stringify(inputs(b, "atlas"))
    );
  } catch {
    return false;
  }
}
export function group(value: string | null) {
  if (value === null) return t("Missing");
  const [whole, fraction] = value.split(".");
  return localDecimal(
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
      (fraction ? "." + fraction : ""),
  );
}

export function money(value: string) {
  return group(
    value.includes(".") ? value.padEnd(value.indexOf(".") + 3, "0") : value,
  );
}
export function companySummary(v: Analysis) {
  const { effective, provenance } = v.company_assumptions;
  return (["cash_flow", "debt_service"] as const)
    .map(
      (key) =>
        t(key === "cash_flow" ? "Cash flow" : "Existing service") +
        " " +
        group(effective[key]) +
        (effective[key] === null ? "" : " MAD (" + t(provenance[key]) + ")"),
    )
    .join(" · ");
}
export function businessText(d: Draft) {
  const { overrides } = normalized(d.overrides);
  if (!overrides) return "";
  return (["cash_flow", "debt_service"] as const)
    .flatMap((k) =>
      overrides[k] === undefined
        ? []
        : [
            t(k === "cash_flow" ? "cash flow" : "existing service") +
              " " +
              group(overrides[k]) +
              " MAD",
          ],
    )
    .join(", ");
}
export function describe(d: Draft) {
  return (
    d.principal_mad +
    " MAD · " +
    localDecimal(d.annual_rate_pct) +
    "% · " +
    d.term_years +
    (language() === "fr"
      ? Number(d.term_years) === 1
        ? " an"
        : " ans"
      : " yr")
  );
}

// Only normalized numeric assumptions can be interpolated into a suggested question.
export function loanQuestion(draft: Draft, id: string) {
  const values = inputs(draft, id),
    term = values.term_years;
  const assumptions = businessText(draft);
  if (language() === "fr")
    return (
      "Si nous empruntons " +
      money(values.principal_mad) +
      " MAD à " +
      localDecimal(values.annual_rate_pct) +
      " % sur " +
      term +
      (term === 1 ? " an" : " ans") +
      (assumptions
        ? ", avec les hypothèses suivantes (" + assumptions + ")"
        : "") +
      ", comment évoluerait notre couverture de la dette ? Quelle règle s’appliquerait ?"
    );
  return (
    "If we borrow " +
    money(values.principal_mad) +
    " MAD at a fixed annual rate of " +
    values.annual_rate_pct +
    "% for " +
    term +
    (term === 1 ? " year" : " years") +
    (assumptions ? ", assuming " + assumptions : "") +
    ", how would our debt service coverage change? Which rule would apply?"
  );
}
