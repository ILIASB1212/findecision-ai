import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import { group, notice, localSource, type Analysis } from "./api";
import { language, t, localDecimal } from "./locale";
import {
  difference,
  curveExplanation,
  margin,
  ratio,
  reason,
  transition,
} from "./finance";
import type { reportSeries } from "./Sensitivity";

type Series = Awaited<ReturnType<typeof reportSeries>>;
const pine = rgb(0.045, 0.2, 0.17),
  green = rgb(0.04, 0.42, 0.32),
  muted = rgb(0.29, 0.39, 0.36),
  lineColor = rgb(0.83, 0.89, 0.86),
  paper = rgb(0.94, 0.97, 0.95),
  white = rgb(1, 1, 1),
  lime = rgb(0.76, 0.98, 0.42),
  rust = rgb(0.65, 0.23, 0.09);
const width = 595,
  height = 842,
  left = 38,
  right = 557;
const clean = (s: string) =>
  s
    .replace(/[\u202f\u00a0]/g, " ")
    .replaceAll("−", "-")
    .replaceAll("≈", "~")
    .replaceAll("→", "to")
    .replaceAll("≥", ">=")
    .replaceAll("≤", "<=");
export async function report(
  company: string,
  b: Analysis,
  a: Analysis | undefined,
  series: Series,
) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fr = language() === "fr";
  const tr = (en: string, f: string) => (fr ? f : en);
  pdf.setTitle("FinDecision AI | " + company + " | " + b.period);
  pdf.setAuthor("FinDecision AI");
  let page: PDFPage = pdf.addPage([width, height]);
  function rect(x: number, y: number, w: number, h: number, color = paper) {
    page.drawRectangle({ x, y: height - y - h, width: w, height: h, color });
  }
  function text(
    value: string,
    x: number,
    y: number,
    size = 10,
    strong = false,
    color = pine,
    alignRight = false,
    max = right - left,
  ) {
    const font = strong ? bold : regular,
      s = clean(value);
    const fitted = Math.min(
      size,
      (size * max) / Math.max(1, font.widthOfTextAtSize(s, size)),
    );
    page.drawText(s, {
      x: alignRight ? x - font.widthOfTextAtSize(s, fitted) : x,
      y: height - y,
      font,
      size: fitted,
      color,
    });
  }
  function wrap(
    value: string,
    x: number,
    y: number,
    w: number,
    size = 10,
    color = muted,
  ) {
    let row = "";
    for (const word of clean(value).split(/\s+/)) {
      const candidate = row ? row + " " + word : word;
      if (row && regular.widthOfTextAtSize(candidate, size) > w) {
        text(row, x, y, size, false, color, false, w);
        y += size + 4;
        row = word;
      } else row = candidate;
    }
    if (row) text(row, x, y, size, false, color, false, w);
    return y + size + 4;
  }
  function start(title: string, index: number) {
    if (index > 1) page = pdf.addPage([width, height]);
    rect(0, 0, width, 104, pine);
    for (let i = 0; i < 3; i++) rect(left, 23 + i * 6, 20 - i * 5, 4, lime);
    text("FinDecision AI", 65, 36, 13, true, white);
    text(
      b.period +
        "   /   " +
        b.snapshot_version +
        "   /   " +
        b.projected.policy,
      right,
      36,
      9,
      false,
      lime,
      true,
    );
    text(title, left, 78, 23, true, white, false, 305);
    text(company, right, 77, 13, true, white, true, 195);
    rect(left, 790, right - left, 1, lineColor);
    text(notice, left, 811, 9, true, muted);
    if (fr) text(t(notice), left, 826, 8, false, muted);
    text(index + " / 2", right, 811, 9, true, green, true);
  }
  const scenario = (v: Analysis) =>
    v.inputs.overrides ? t("Hypothetical") : t("Original snapshot");
  const mad = (v: string | null) =>
    v === null ? t("Missing") : group(v) + " MAD";
  const principal = (v: Analysis) =>
    group(
      v.inputs.principal_mad.split(".")[0] +
        "." +
        (v.inputs.principal_mad.split(".")[1] ?? "").padEnd(2, "0"),
    );
  start(tr("Loan simulation", "Simulation de prêt"), 1);
  text(
    (a ? "B   /   " : "") +
      scenario(b) +
      "   ·   " +
      b.projected.rule +
      "   ·   " +
      t(b.projected.status),
    left,
    131,
    11,
    true,
    green,
  );
  rect(left, 146, right - left, 72);
  [
    [t("Projected DSCR"), ratio(b.projected)],
    [t("Annual payment"), mad(b.payment)],
    [
      t("Annual margin"),
      b.projected.margin === null
        ? t("Unavailable")
        : margin(b.projected).label + " MAD",
    ],
  ].forEach(([name, val], i) => {
    const x = left + 12 + i * 171;
    text(name, x, 169, 9, false, muted);
    text(
      val,
      x,
      198,
      16,
      true,
      i === 2 && margin(b.projected).kind === "short" ? rust : pine,
      false,
      155,
    );
  });
  text(
    tr("Annual figures", "Données annuelles") + "   /   MAD",
    left,
    249,
    14,
    true,
  );
  const points = a
    ? [a.current, a.projected, b.current, b.projected]
    : [b.original_baseline, b.current, b.projected];
  const rows: string[][] = [
    [
      tr("Stage", "Étape"),
      ...(a
        ? [
            "A · " + t("Baseline"),
            "A · " + t("Projected"),
            "B · " + t("Baseline"),
            "B · " + t("Projected"),
          ]
        : [t("Original"), t("Baseline"), t("Projected")]),
    ],
    [
      t("Cash flow"),
      ...(a
        ? [a.cash_flow, a.cash_flow, b.cash_flow, b.cash_flow]
        : [b.company_assumptions.original.cash_flow, b.cash_flow, b.cash_flow]
      ).map(group),
    ],
    [t("Total debt service"), ...points.map((p) => group(p.service))],
    [t("Annual margin"), ...points.map((p) => margin(p).label)],
    ["DSCR", ...points.map(ratio)],
    [t("Rule"), ...points.map((p) => p.rule)],
  ];
  function table(data: string[][], y: number, h = 22) {
    for (const [i, row] of data.entries()) {
      const cell = (right - left - 132) / (row.length - 1);
      if (!i || i % 2 === 0)
        rect(left, y + i * h, right - left, h, !i ? pine : paper);
      row.forEach((value, j) =>
        text(
          value,
          j ? left + 132 + j * cell - 7 : left + 7,
          y + i * h + h * 0.66,
          9.5,
          i === 0 || j === row.length - 1,
          i ? pine : white,
          j > 0,
          j ? cell - 10 : 120,
        ),
      );
    }
  }
  table(rows, 263);
  text(
    a
      ? tr("Scenario comparison", "Comparaison des scénarios")
      : tr("Loan assumptions", "Hypothèses du prêt"),
    left,
    427,
    14,
    true,
  );
  const terms: [string, (v: Analysis) => string, string][] = [
    [
      t("Loan amount"),
      principal,
      a ? difference(b.inputs.principal_mad, a.inputs.principal_mad) : "",
    ],
    [
      t("Annual rate"),
      (v) => localDecimal(v.inputs.annual_rate_pct) + "%",
      a
        ? difference(b.inputs.annual_rate_pct, a.inputs.annual_rate_pct, " pp")
        : "",
    ],
    [
      t("Term"),
      (v) => v.inputs.term_years + tr(" yr", " ans"),
      a ? String(b.inputs.term_years - a.inputs.term_years) : "",
    ],
    [
      t("Cash flow"),
      (v) => group(v.cash_flow),
      a ? difference(b.cash_flow, a.cash_flow) : "",
    ],
    [
      t("Existing service"),
      (v) => group(v.current.service),
      a ? difference(b.current.service, a.current.service) : "",
    ],
    [
      t("Annual payment"),
      (v) => group(v.payment),
      a ? difference(b.payment_exact, a.payment_exact) : "",
    ],
    [
      t("Annual margin"),
      (v) => margin(v.projected).label,
      a ? difference(b.projected.margin_exact, a.projected.margin_exact) : "",
    ],
    [
      "DSCR",
      (v) => ratio(v.projected),
      a ? difference(b.projected.dscr_exact, a.projected.dscr_exact, "×") : "",
    ],
  ];
  table(
    [
      a
        ? ["MAD", "A · " + scenario(a), "B · " + scenario(b), "B - A"]
        : ["MAD", scenario(b)],
      ...terms.map(([name, val, d]) =>
        a ? [name, val(a), val(b), d] : [name, val(b)],
      ),
    ],
    440,
    21,
  );
  text(
    tr("Cash flow and projected service", "Flux et service projeté"),
    left,
    659,
    13,
    true,
  );
  const bars = [
    ...(a
      ? [
          ["A · " + t("Cash flow"), a.cash_flow],
          ["A · " + t("Total service"), a.projected.service],
        ]
      : []),
    [(a ? "B · " : "") + t("Cash flow"), b.cash_flow],
    [(a ? "B · " : "") + t("Total service"), b.projected.service],
  ];
  const max = Math.max(...bars.map(([, n]) => Math.abs(Number(n))), 1);
  const signed = bars.some(([, n]) => Number(n) < 0);
  const origin = signed ? 300 : 175;
  bars.forEach(([label, value], i) => {
    const y = 676 + i * 22,
      span = (Number(value) / max) * (signed ? 123 : 246);
    text(label!, left, y + 9, 9);
    rect(175, y, 246, 10);
    rect(
      origin + Math.min(span, 0),
      y,
      Math.abs(span),
      10,
      span < 0 ? rust : i % 2 ? pine : green,
    );
    text(mad(value), right, y + 9, 9, true, pine, true, 128);
  });
  if (a) text(transition(a, b), left, 775, 9, false, muted);
  start(tr("Coverage and policy", "Couverture et règles"), 2);
  text(
    t("Coverage by loan amount") + (a ? "   /   B" : ""),
    left,
    135,
    14,
    true,
  );
  text(scenario(b), right, 135, 10, true, green, true);
  const pts = series.points.map((p) => [
    Number(p.principal),
    Number(p.dscr_exact),
  ]);
  const selected = b.projected.dscr_exact;
  if (selected !== null)
    pts.push([Number(b.inputs.principal_mad), Number(selected)]);
  pts.sort((p, q) => p[0] - q[0]);
  rect(left, 149, right - left, 157);
  if (pts.length && selected !== null) {
    const scale = (n: number) =>
      n < 0
        ? -0.2 * Math.log1p(-n)
        : n > 1.5
          ? 1.5 + 0.2 * Math.log1p(n - 1.5)
          : n;
    const ys = pts.map((p) => scale(p[1])),
      lo = Math.min(0.85, ...ys),
      hi = Math.max(1.4, ...ys);
    const x = (v: number) => 86 + (v / Number(series.maximum)) * 450;
    const y = (v: number) => 275 - ((scale(v) - lo) / (hi - lo)) * 108;
    const draw = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      color = green,
      w = 1.7,
    ) =>
      page.drawLine({
        start: { x: x1, y: height - y1 },
        end: { x: x2, y: height - y2 },
        color,
        thickness: w,
      });
    for (const [idx, n] of [1, 1.25].entries()) {
      const baseline = y(n);
      draw(86, baseline, 536, baseline, idx ? muted : rust, 0.55);
      text(
        localDecimal(n.toFixed(2)) + "×",
        48,
        idx ? baseline - 3 : baseline + 10,
        8,
        true,
        idx ? muted : rust,
      );
    }
    pts
      .slice(1)
      .forEach(([px, py], i) => draw(x(pts[i][0]), y(pts[i][1]), x(px), y(py)));
    if (selected !== null)
      page.drawCircle({
        x: x(Number(b.inputs.principal_mad)),
        y: height - y(Number(selected)),
        size: 4,
        color: lime,
        borderColor: pine,
        borderWidth: 1.3,
      });
    text("0", 86, 295, 9);
    text(t("Principal · MAD"), 250, 295, 9);
    text(group(series.maximum), 536, 295, 9, false, pine, true);
  } else wrap(curveExplanation(b), 55, 214, 480, 12);
  const cross = series.crossings["1.00"];
  const limit =
    cross.principal === null
      ? cross.state === "missing"
        ? t("Missing")
        : tr("No qualifying principal", "Aucun montant admissible")
      : mad(cross.principal);
  text(
    tr("Maximum loan at 1.00×", "Prêt maximal à 1,00×") +
      "   ·   " +
      limit +
      (cross.state === "limit" ? tr(" (demo cap)", " (plafond)") : ""),
    left,
    326,
    10,
    true,
  );
  text(
    selected === null
      ? ""
      : tr(
          "Curve uses compressed tails outside 0–1.50×. Rules use full precision. ~ indicates an approximate ratio.",
          "Échelle comprimée hors de 0–1,50×. Les règles utilisent la précision complète. ~ indique un ratio approché.",
        ),
    left,
    343,
    9,
    false,
    muted,
  );
  text(t("Policy") + "   /   " + b.projected.policy, left, 374, 13, true);
  let y = 395;
  for (const v of a ? [a, b] : [b]) {
    const prefix = a ? (v === a ? "A" : "B") + " · " : "";
    y = wrap(
      prefix +
        v.projected.rule +
        " · " +
        t(v.projected.status) +
        "   /   " +
        reason(v).replace(/^R[1-6] · /, ""),
      left,
      y,
      517,
      9.5,
      pine,
    );
    const keys = (["cash_flow", "debt_service"] as const).filter(
      (k) => v.inputs.overrides?.[k] !== undefined,
    );
    if (keys.length)
      y = wrap(
        prefix +
          t("Hypothetical") +
          " · " +
          keys
            .map(
              (k) =>
                t(k === "cash_flow" ? "Cash flow" : "Existing service") +
                " " +
                mad(v.company_assumptions.effective[k]),
            )
            .join("  /  "),
        left,
        y,
        517,
        9,
        rust,
      );
    y += 6;
  }
  text(t("Historical liquidity · MAD"), left, 511, 12, true);
  text(
    t("Working capital") +
      "  " +
      group(b.liquidity.fr) +
      "    /    " +
      t("Funding needs") +
      "  " +
      group(b.liquidity.bfr) +
      "    /    " +
      t("Net treasury") +
      "  " +
      group(b.liquidity.treasury),
    left,
    531,
    10,
    true,
    b.liquidity.treasury?.startsWith("-") ? rust : pine,
  );
  wrap(b.assumptions.map(t).join(" "), left, 549, 517, 9);
  text(
    tr("Sources and original figures", "Sources et données d’origine"),
    left,
    599,
    13,
    true,
  );
  const docs = [
    ...new Map(
      [...(a?.sources ?? []), ...b.sources].map((d) => [d.id, d]),
    ).values(),
  ];
  const flow = docs.map(localSource).find((d) => d.id === "flows");
  if (flow) {
    text(
      flow.document_id + "   /   " + flow.section + "   /   " + flow.version,
      left,
      620,
      10,
      true,
      green,
    );
    wrap(flow.excerpt, left, 636, 518, 9.5, pine);
  }
  const refs = docs.filter((d) => d.id !== "flows").map(localSource);
  refs.forEach((d, i) =>
    text(
      d.id + "  /  " + d.section + "  ·  " + d.document_id,
      left + (i % 2) * 263,
      687 + Math.floor(i / 2) * 17,
      8.5,
      false,
      muted,
      false,
      250,
    ),
  );
  text(
    tr(
      "Historical figures are fixed. This simulation is not a credit decision.",
      "Données historiques constantes. Cette simulation ne constitue pas une décision de crédit.",
    ),
    left,
    776,
    9,
    true,
    pine,
  );
  return pdf.save();
}
