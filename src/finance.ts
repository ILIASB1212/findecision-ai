import { t, language, localDecimal } from "./locale";
import { group, type Analysis } from "./api";

type Figures = Pick<
  Analysis["projected"],
  "dscr" | "dscr_exact" | "margin" | "margin_exact"
>;

// Server values have up to 50 significant digits. Keep decimal text exact across
// comparisons, even when two displayed amounts coincide.
const scale = 10n ** 64n;
function units(value: string) {
  const [whole, decimal = ""] = value.replace(/^-/, "").split(".");
  return (
    (value.startsWith("-") ? -1n : 1n) *
    (BigInt(whole) * scale + BigInt(decimal.padEnd(64, "0").slice(0, 64)))
  );
}
export function direction(b: string, a: string) {
  const diff = units(b) - units(a);
  return diff === 0n ? "" : diff > 0n ? "higher" : "lower";
}
export function difference(b: string | null, a: string | null, suffix = "") {
  if (b === null || a === null) return "—";
  const diff = units(b) - units(a);
  if (!diff) return localDecimal("0.00") + suffix;
  const sign = diff > 0 ? "+" : "−";
  const absolute = diff < 0 ? -diff : diff;
  if (absolute * 100n < scale)
    return (
      (diff > 0 ? t("Up") : t("Down")) +
      t(" by less than 0.01") +
      (suffix || " MAD")
    );
  const cents = (absolute * 100n + scale / 2n) / scale;
  const value =
    String(cents / 100n) + "." + String(cents % 100n).padStart(2, "0");
  return sign + (suffix === "×" ? ratioText(value) : group(value)) + suffix;
}

export function transition(a: Analysis, b: Analysis) {
  if (
    a.projected.rule === b.projected.rule ||
    a.projected.dscr !== b.projected.dscr ||
    !b.projected.dscr
  )
    return "";
  return (
    t("Rounding hides the crossing of the ") +
    localDecimal(b.projected.dscr) +
    t("× threshold. ") +
    (a.payment === b.payment && a.payment_exact !== b.payment_exact
      ? t("The annual payments round to the same amount. ")
      : "") +
    t("The rule uses unrounded DSCR.")
  );
}
export function ratioText(value: string) {
  const n = Number(value);
  if (!Number.isFinite(n)) return t("Unavailable");
  if (Math.abs(n) < 100000) return group(value);
  const [base, exponent] = n.toExponential(2).split("e+");
  return "≈" + localDecimal(base) + "e" + exponent;
}
export function ratio(
  v: Pick<Figures, "dscr" | "dscr_exact"> & { service_exact?: string | null },
) {
  if (
    v.dscr === null &&
    v.service_exact != null &&
    units(v.service_exact) === 0n
  )
    return t("Not applicable");
  if (v.dscr === null || v.dscr_exact === null) return t("Unavailable");
  const distance = units(v.dscr_exact) - units(v.dscr);
  const mark =
    (v.dscr === "1.00" || v.dscr === "1.25") && distance !== 0n
      ? distance < 0n
        ? "<"
        : ">"
      : "";
  if (units(v.dscr) === 0n && distance !== 0n)
    return (distance < 0n ? ">−" : "<") + localDecimal("0.01") + "×";
  return mark + ratioText(v.dscr) + "×";
}
export function margin(v: Pick<Figures, "margin" | "margin_exact">) {
  if (v.margin === null || v.margin_exact === null)
    return {
      kind: "missing",
      title: t("Annual margin unavailable"),
      label: t("Unavailable"),
      detail: t("Annual cash flow or debt service is missing."),
    };
  const value = units(v.margin_exact);
  if (!value)
    return {
      kind: "even",
      title: t("Exactly covered"),
      label: localDecimal("0.00"),
      detail: t("Available cash flow equals annual debt service."),
    };
  const negative = value < 0n;
  const amount =
    (negative ? -value : value) * 100n < scale
      ? t("less than 0.01")
      : group(v.margin.replace(/^-/, ""));
  return {
    kind: negative ? "short" : "surplus",
    title:
      (negative ? t("Annual shortfall of ") : t("Annual surplus of ")) +
      amount +
      " MAD",
    label:
      (amount === t("less than 0.01")
        ? negative
          ? t("Short by ")
          : t("Surplus of ")
        : negative
          ? "−"
          : "+") + amount,
    detail: negative
      ? (amount === t("less than 0.01") || v.margin.startsWith("-0.")
          ? t("Short by ") + amount + t(" MAD per year. ")
          : "") + t("Debt service exceeds available cash flow.")
      : t("Cash flow exceeds annual debt service."),
  };
}
export function zeroService(v: Analysis) {
  return (
    v.projected.service_exact !== null &&
    units(v.projected.service_exact) === 0n
  );
}
export function curveExplanation(v: Analysis) {
  return zeroService(v)
    ? t(
        "There is no debt payment at this loan amount. Enter a positive loan amount or existing payment to see the coverage curve.",
      )
    : missing(v);
}
export function missing(v: Analysis) {
  if (v.cash_flow === null)
    return t("Annual cash flow is missing. Coverage cannot be calculated.");
  if (v.projected.service === null)
    return t("Annual debt service is missing. Coverage cannot be calculated.");
  if (v.projected.dscr === null)
    return t("Annual debt service is zero. Coverage is undefined.");
  return "";
}
export function reason(v: Analysis) {
  const b = v.projected;
  return (
    missing(v) ||
    b.rule +
      " · " +
      b.reasons.map(t).join(" ") +
      t(" Rules use unrounded coverage.") +
      (/^[<>]1/.test(ratio(b))
        ? t(" Rounding hides a value just ") +
          (ratio(b).startsWith("<")
            ? language() === "fr"
              ? "sous "
              : "below "
            : language() === "fr"
              ? "au-dessus de "
              : "above ") +
          localDecimal(b.dscr!) +
          "×."
        : "")
  );
}
