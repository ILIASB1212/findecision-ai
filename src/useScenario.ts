import { t } from "./locale";
import { useEffect, useRef, useState } from "react";
import {
  defaults,
  draftOf,
  inputs,
  post,
  same,
  validateOutput,
  type Analysis,
  type Draft,
} from "./api";

type State = {
  latest?: Analysis;
  previous?: Analysis;
  phase: "pending" | "loading" | "ready" | "invalid" | "failed";
  message?: string;
};

export function useScenario(
  id: string,
  draft: Draft,
  commit: (d: Draft) => void,
) {
  const [state, set] = useState<State>({ phase: "pending" });
  const [pin, setPin] = useState<Analysis>();
  const [companyOpen, setCompanyOpen] = useState(false);
  const sequence = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const active = useRef<{ key: string; controller: AbortController } | null>(
    null,
  );
  const dragging = useRef(false);
  function cancel() {
    sequence.current++;
    clearTimeout(timer.current);
    active.current?.controller.abort();
    active.current = null;
  }
  function schedule(next: Draft, immediate = false, reset = false) {
    let args: ReturnType<typeof inputs>;
    try {
      args = inputs(next, id);
    } catch (e) {
      cancel();
      set((old) => ({
        ...old,
        phase: "invalid",
        message: e instanceof Error ? e.message : t("Check your loan inputs."),
      }));
      return;
    }

    const key = JSON.stringify(args);
    if (!reset && active.current?.key === key) return;
    cancel();
    const seq = sequence.current;
    set((old) => ({
      ...(!reset ? old : {}),
      phase: "pending",
      message: undefined,
    }));
    async function run() {
      if (seq !== sequence.current) return;
      const controller = new AbortController();
      active.current = { key, controller };
      set((old) => ({ ...old, phase: "loading" }));
      try {
        const result = validateOutput(
          await post("tools/simulate_loan", args, controller.signal),
          id,
        );
        if (
          result.tool !== "simulate_loan" ||
          JSON.stringify(inputs(draftOf(result), id)) !== key
        )
          throw new Error(t("Unexpected scenario response."));
        if (seq !== sequence.current || active.current?.key !== key) return;
        set((old) => ({
          phase: "ready",
          latest: result,
          previous:
            old.latest && !same(next, draftOf(old.latest))
              ? old.latest
              : old.previous,
        }));
      } catch (e) {
        if (seq === sequence.current && !controller.signal.aborted)
          set((old) => ({
            ...old,
            phase: "failed",
            message:
              e instanceof Error && e.name === "Error"
                ? e.message
                : t("Calculation failed. Check the local service and retry."),
          }));
      } finally {
        if (seq === sequence.current) active.current = null;
      }
    }
    if (immediate) void run();
    else if (!dragging.current) timer.current = window.setTimeout(run, 300);
  }
  useEffect(() => {
    schedule(draft, true);
    return cancel;
  }, []);
  function edit(next: Draft, immediate = false) {
    commit(next);
    schedule(next, immediate);
  }
  const current =
    state.phase === "ready" &&
    state.latest &&
    same(draft, draftOf(state.latest))
      ? state.latest
      : undefined;
  return {
    id,
    draft,
    ...state,
    current,
    pin,
    companyOpen,
    setCompanyOpen,
    showMissing: () => {
      setCompanyOpen(true);
      requestAnimationFrame(() => {
        const field = document.getElementById("cash_flow");
        field?.focus();
        field?.scrollIntoView({ block: "center" });
      });
    },
    edit,
    dragStart: () => {
      dragging.current = true;
    },
    dragEnd: () => {
      dragging.current = false;
      if (state.phase === "pending") schedule(draft);
    },
    flush: () => schedule(draft, true),
    reset: () => {
      commit(defaults);
      schedule(defaults, true, true);
    },
    save: () => {
      if (current) setPin(current);
    },
    remove: () => setPin(undefined),
    restore: () => {
      if (pin) edit(draftOf(pin), true);
    },
    swap: () => {
      if (pin && current) {
        setPin(current);
        edit(draftOf(pin), true);
      }
    },
  };
}
export type Scenario = ReturnType<typeof useScenario>;
