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
  if (!diff) return "0.00" + suffix;
  const sign = diff > 0 ? "+" : "−";
  const absolute = diff < 0 ? -diff : diff;
  if (absolute * 100n < scale)
    return (
      (diff > 0 ? "Up" : "Down") + " by less than 0.01" + (suffix || " MAD")
    );
  const cents = (absolute * 100n + scale / 2n) / scale;
  return (
    sign +
    group(String(cents / 100n)) +
    "." +
    String(cents % 100n).padStart(2, "0") +
    suffix
  );
}

export function transition(a: Analysis, b: Analysis) {
  if (
    a.projected.rule === b.projected.rule ||
    a.projected.dscr !== b.projected.dscr ||
    !b.projected.dscr
  )
    return "";
  return (
    "Rounding hides the crossing of the " +
    b.projected.dscr +
    "× threshold. " +
    (a.payment === b.payment && a.payment_exact !== b.payment_exact
      ? "The annual payments round to the same amount. "
      : "") +
    "The rule uses unrounded DSCR."
  );
}
export function ratio(v: Pick<Figures, "dscr" | "dscr_exact">) {
  if (v.dscr === null || v.dscr_exact === null) return "Unavailable";
  const distance = units(v.dscr_exact) - units(v.dscr);
  const mark =
    (v.dscr === "1.00" || v.dscr === "1.25") && distance !== 0n
      ? distance < 0n
        ? "<"
        : ">"
      : "";
  return mark + v.dscr + "×";
}
export function margin(v: Pick<Figures, "margin" | "margin_exact">) {
  if (v.margin === null || v.margin_exact === null)
    return {
      kind: "missing",
      title: "Annual margin unavailable",
      label: "Unavailable",
      detail: "Annual cash flow or debt service is missing.",
    };
  const value = units(v.margin_exact);
  if (!value)
    return {
      kind: "even",
      title: "Exactly covered",
      label: "0.00",
      detail: "Available cash flow equals annual debt service.",
    };
  const negative = value < 0n;
  const amount =
    (negative ? -value : value) * 100n < scale
      ? "less than 0.01"
      : group(v.margin.replace(/^-/, ""));
  return {
    kind: negative ? "short" : "surplus",
    title:
      (negative ? "Annual shortfall of " : "Annual surplus of ") +
      amount +
      " MAD",
    label:
      (amount.startsWith("less")
        ? negative
          ? "Short by "
          : "Surplus of "
        : negative
          ? "−"
          : "+") + amount,
    detail: negative
      ? (amount.startsWith("less") || v.margin.startsWith("-0.")
          ? "Short by " + amount + " MAD per year. "
          : "") + "Debt service exceeds available cash flow."
      : "Cash flow exceeds annual debt service.",
  };
}
export function missing(v: Analysis) {
  if (v.cash_flow === null)
    return "Annual cash flow is missing. Coverage cannot be calculated.";
  if (v.projected.service === null)
    return "Annual debt service is missing. Coverage cannot be calculated.";
  if (v.projected.dscr === null)
    return "Annual debt service is zero. Coverage is undefined.";
  return "";
}
export function reason(v: Analysis) {
  const b = v.projected;
  return (
    missing(v) ||
    b.rule +
      " · " +
      b.reasons.join(" ") +
      " Rules use unrounded coverage." +
      (/^[<>]/.test(ratio(b))
        ? " Rounding hides a value just " +
          (ratio(b).startsWith("<") ? "below " : "above ") +
          b.dscr +
          "×."
        : "")
  );
}
