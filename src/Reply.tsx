import { t } from "./locale";
import { useEffect, useState, type ReactNode } from "react";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { type ChatTurn } from "@tensorpass/aiconnect-react";
import { companySummary, section, group, type Output } from "./api";

import { ratio, margin, reason } from "./finance";
function plain(text: string) {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "");
}

export function hasAnswer(turn: ChatTurn) {
  return Boolean(
    plain(turn.answer)
      .replace(/\[[^\]\n]+\]/g, "")
      .replace(/[*#\s]/g, ""),
  );
}

// Render a limited set of formatting as React elements. Only local, verified citations become links.
export function Reply({
  answer,
  outputs,
  id,
}: {
  answer: string;
  outputs: Output[];
  id: string;
}) {
  const known = new Set<string>(
    outputs.flatMap((v) =>
      (v.tool === "search_evidence" ? v.passages : v.sources).map((d) => d.id),
    ),
  );
  function inline(line: string, bold = true): ReactNode[] {
    const tokens = bold
      ? /\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]/g
      : /\[([^\]\n]+)\]/g;
    const parts: ReactNode[] = [];
    let start = 0;
    for (const match of line.matchAll(tokens)) {
      parts.push(line.slice(start, match.index));
      const source = bold ? match[2] : match[1];
      if (bold && match[1])
        parts.push(
          <strong key={match.index}>{inline(match[1], false)}</strong>,
        );
      else if (known.has(source))
        parts.push(
          <a
            key={match.index}
            href={section(id, source)}
            target="_blank"
            rel="noreferrer"
          >
            {match[0]}
          </a>,
        );
      start = match.index! + match[0].length;
    }
    return [...parts, line.slice(start)];
  }
  return (
    <div className="answer">
      {plain(answer)
        .split(/\r?\n/)
        .map((line, i) => {
          const value = line.trim();
          if (!value) return null;
          if (/^#{1,6}\s/.test(value))
            return <h4 key={i}>{inline(value.replace(/^#{1,6}\s+/, ""))}</h4>;
          if (/^[*+-]\s/.test(value))
            return (
              <p key={i} className="answer-item">
                {inline(value.slice(2))}
              </p>
            );
          return <p key={i}>{inline(value)}</p>;
        })}
    </div>
  );
}

const tasks: Record<string, string> = {
  compare_scenarios: "Calculating debt coverage",
  simulate_loan: "Calculating debt coverage",
  analyze_liquidity: "Checking working capital",
  search_evidence: "Looking up sources",
  get_financial_snapshot: "Reading the balance sheet",
};

export function Progress({ turn }: { turn: ChatTurn }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const timer = window.setInterval(
      () => setSeconds(Math.floor((performance.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, []);
  const active = turn.tools.find((t) => t.visible !== false && !t.result);
  const message = active
    ? t(tasks[active.call.name] ?? "Running a tool")
    : turn.answer
      ? t("Receiving your answer")
      : turn.tools.length
        ? t("Waiting for AI analysis")
        : t("Waiting for the AI provider");
  return (
    <div className="progress">
      <LoaderCircle aria-hidden="true" />
      <span role="status">{message ?? t("Running a tool")}…</span>
      <small>{seconds}s</small>
    </div>
  );
}

export function ToolFacts({ data: v }: { data: Output }) {
  if (v.tool !== "simulate_loan" && v.tool !== "analyze_liquidity") return null;
  const facts =
    v.tool === "simulate_loan"
      ? [
          [t("Annual payment"), group(v.payment)],
          [
            "DSCR",
            (v.current.dscr && v.projected.dscr
              ? ratio(v.current) + " → "
              : "") + ratio(v.projected),
          ],
          [t("Annual margin"), margin(v.projected).label],
          [t("Policy"), v.projected.rule + " · " + t(v.projected.status)],
        ]
      : [
          [t("Working capital"), group(v.fr)],
          [t("Funding needs"), group(v.bfr)],
          [t("Net treasury"), group(v.treasury)],
        ];
  return (
    <>
      <b>
        <ShieldCheck /> {t("Verified figures · MAD")}
      </b>
      {v.tool === "simulate_loan" && v.inputs.overrides && (
        <p>
          <b className="hypo">{t("Hypothetical")}</b> {companySummary(v)}
        </p>
      )}
      <dl>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {v.tool === "simulate_loan" && <small>{reason(v)}</small>}
    </>
  );
}
