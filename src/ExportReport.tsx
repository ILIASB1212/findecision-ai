import { useState, useEffect, useMemo } from "react";
import { Download } from "lucide-react";
import { language } from "./locale";
import type { Scenario } from "./useScenario";
import { reportSeries } from "./Sensitivity";

export function ExportReport({
  company,
  model,
}: {
  company: string;
  model: Scenario;
}) {
  const [state, set] = useState<"idle" | "busy" | "failed">("idle");
  const fr = language() === "fr";
  const { current, pin } = model;
  const ctl = useMemo(() => new AbortController(), [current, pin, fr]);
  useEffect(() => {
    set("idle");
    return () => ctl.abort();
  }, [ctl]);
  async function save() {
    if (!current || ctl.signal.aborted || state === "busy") return;
    set("busy");
    try {
      const [{ report }, series] = await Promise.all([
        import("./report"),
        reportSeries(current, ctl.signal),
      ]);
      if (ctl.signal.aborted) return;
      const data = await report(company, current, pin, series);
      if (ctl.signal.aborted) return;
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(data)], { type: "application/pdf" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download =
        "FinDecision-" +
        current.case_id +
        "-" +
        current.period +
        (pin ? "-AB" : "") +
        "-" +
        language() +
        ".pdf";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      set("idle");
    } catch {
      if (!ctl.signal.aborted) set("failed");
    }
  }
  const label =
    state === "failed"
      ? fr
        ? "Échec · Réessayer"
        : "Failed · Retry PDF"
      : state === "busy"
        ? fr
          ? "Préparation…"
          : "Preparing…"
        : fr
          ? "Exporter en PDF"
          : "Export PDF";
  return (
    <button
      disabled={!current || state === "busy"}
      className="plain export"
      onClick={save}
      aria-label={label}
      title={label}
    >
      <Download />
      <span>{label}</span>
    </button>
  );
}
