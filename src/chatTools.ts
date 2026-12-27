import {
  McpToolSource,
  isToolError,
  toolError,
  type ToolSource,
} from "@tensorpass/aiconnect";
import type { ToolActivity } from "@tensorpass/aiconnect-react";
import { z } from "zod";
import {
  FY,
  inputs,
  draftOf,
  names,
  overrideSchema,
  same,
  sessionFetch,
  validateOutput,
  type Draft,
  type Output,
} from "./api";
import type { Pair } from "./Comparison";

export const sensitive =
  /(?:\d[ -]?){10,}|[a-z]{2}\d{2}(?:[ -]?[a-z0-9]){10,30}|[\w.+-]+@[\w.-]+\.\w+|(?:iban|rib|account number|n° de compte)\s*[:#-]?\s*[\dA-Z]{5,}/i;
const mcp = new McpToolSource("/api/mcp", "FinDecision", {
  fetch: sessionFetch,
});
export const compare = "compare_scenarios";
export const visibleTools = [...names, compare];
const sides = ["A", "B"] as const;
type Args = Record<string, unknown>;
const issues = z
  .array(
    z
      .string()
      .regex(
        /^(?:arguments|case_id|period|principal_mad|annual_rate_pct|term_years|overrides(?:\.(?:cash_flow|debt_service))?|top_k|query)\.(?:missing|string_type|string_pattern_mismatch|value_error|model_type|extra_forbidden|int_type|greater_than_equal|less_than_equal|literal_error|string_too_long)$/,
      ),
  )
  .max(8);
const failure = z.object({
  error: z.enum([
    "validation",
    "scope",
    "transport",
    "response",
    "mismatch",
    "unexpected_arguments",
  ]),
  issues: issues.optional(),
});
type Failure = z.infer<typeof failure>;
type Checked = Output | Failure;

function decode(raw: string | null) {
  if (!raw) return null;
  try {
    return JSON.parse(isToolError(raw) ? raw.slice(toolError("").length) : raw);
  } catch {
    return null;
  }
}

// Validate before returning data to the provider, then again when reading the SDK turn.
function checked(raw: unknown, id: string, name: string, args: Args): Checked {
  const failed = failure.safeParse(raw);
  if (failed.success) return failed.data;
  const rejected = z
    .object({ status: z.number(), issues: issues.optional() })
    .safeParse(raw);
  if (rejected.success) {
    const { status, issues } = rejected.data;
    return {
      error:
        status === 422 ? "validation" : status === 403 ? "scope" : "transport",
      issues,
    };
  }
  try {
    const v = validateOutput(raw, id);
    if (v.tool !== name || args.case_id !== id || args.period !== FY)
      return { error: "mismatch" };
    if (v.tool === "simulate_loan") {
      const overrides = overrideSchema.nullish().parse(args.overrides);
      if (
        !same(draftOf(v), {
          principal_mad: String(args.principal_mad),
          annual_rate_pct: String(args.annual_rate_pct),
          term_years: String(args.term_years),
          overrides: overrides ?? undefined,
        })
      )
        return { error: "mismatch" };
      const { original, effective, provenance } = v.company_assumptions;
      for (const k of ["cash_flow", "debt_service"] as const) {
        const supplied = v.inputs.overrides?.[k];
        if (
          effective[k] !== (supplied ?? original[k]) ||
          provenance[k] !==
            (supplied !== undefined
              ? "hypothetical"
              : original[k] === null
                ? "missing"
                : "snapshot")
        )
          return { error: "mismatch" };
      }
      if (
        effective.cash_flow !== v.cash_flow ||
        effective.debt_service !== v.current.service
      )
        return { error: "mismatch" };
    }
    return v;
  } catch {
    return { error: "response" };
  }
}

export function turnTools(
  id: string,
  scenario?: Draft,
  pair?: Pair,
): ToolSource {
  // Private copies, independent of subsequent form edits. Only these reach MCP on a comparison.
  const approved = pair && { A: inputs(pair[0], id), B: inputs(pair[1], id) };
  const single = !approved && scenario ? inputs(scenario, id) : undefined;
  let comparison: Promise<string> | undefined;
  async function run(
    name: string,
    args: Args,
    options: Parameters<ToolSource["callTool"]>[2],
  ): Promise<Checked> {
    try {
      const raw = await mcp.callTool(name, args, options);
      return checked(
        typeof raw === "string" ? decode(raw) : null,
        id,
        name,
        args,
      );
    } catch {
      options?.signal?.throwIfAborted();
      return { error: "transport" };
    }
  }
  return {
    async listTools(options) {
      const catalog = (await mcp.listTools(options)).filter((tool) =>
        names.includes(tool.name),
      );
      return catalog.map((tool) => {
        if (tool.name !== "simulate_loan") return tool;
        if (approved)
          return {
            name: compare,
            description:
              "Call once with {} for this turn's approved A/B comparison. Returns both simulations including any hypothetical annual flows, payments, policy and evidence. Never supply assumptions.",
            inputSchema: {
              type: "object",
              properties: {},
              required: [],
              additionalProperties: false,
            },
            annotations: tool.annotations,
          };
        return single
          ? {
              ...tool,
              description:
                tool.description +
                " Current approved scenario: " +
                JSON.stringify(single),
            }
          : tool;
      });
    },
    async callTool(name, args, options) {
      const reject = (error: Failure["error"]) =>
        toolError(JSON.stringify({ error }));
      if (name === compare && approved) {
        if (Object.keys(args).length) return reject("unexpected_arguments");
        // Keep one promise per submission. Pair identity never depends on completion order.
        comparison ??= Promise.all(
          sides.map((side) => run("simulate_loan", approved[side], options)),
        ).then(([A, B]) => JSON.stringify({ A, B }));
        return comparison;
      }
      if (
        !names.includes(name) ||
        (approved && name === "simulate_loan") ||
        args.case_id !== id ||
        args.period !== FY ||
        (typeof args.query === "string" && sensitive.test(args.query))
      )
        return reject("scope");
      const v = await run(name, args, options);
      return "error" in v ? toolError(JSON.stringify(v)) : JSON.stringify(v);
    },
  };
}

// Show only bounded, known numeric fields from the request, including on failed calls.
function safeArgs(args: Args) {
  const safe: Args = {};
  for (const key of [
    "case_id",
    "period",
    "principal_mad",
    "annual_rate_pct",
    "term_years",
    "top_k",
  ]) {
    const value = args[key];
    if (value === undefined) continue;
    if (typeof value !== "string" && typeof value !== "number") {
      safe[key] = "[invalid]";
      continue;
    }
    const valid =
      key === "case_id"
        ? ["atlas", "cedar", "dune"].includes(String(value))
        : key === "period"
          ? value === FY
          : /^\d{1,8}(?:\.\d{1,8})?$/.test(String(value));
    safe[key] = valid ? value : "[invalid]";
  }
  if (
    typeof args.query === "string" &&
    args.query.length <= 240 &&
    !sensitive.test(args.query)
  )
    safe.query = args.query;
  if ("overrides" in args) {
    const o = args.overrides;
    safe.overrides =
      o === null
        ? null
        : typeof o === "object" && !Array.isArray(o)
          ? Object.fromEntries(
              Object.entries(o)
                .filter(([k]) => k === "cash_flow" || k === "debt_service")
                .map(([k, v]) => [
                  k,
                  v === null ||
                  (["string", "number"].includes(typeof v) &&
                    /^-?\d{1,9}(?:\.\d{1,2})?$/.test(String(v)))
                    ? v
                    : "[invalid]",
                ]),
            )
          : "[invalid]";
  }
  return safe;
}

export function toolRecords(activity: ToolActivity, id: string, pair?: Pair) {
  const { call, result } = activity;
  const raw = decode(result);
  function record(name: string, args: Args, data: unknown, side?: "A" | "B") {
    const value = checked(data, id, name, args);
    return {
      name,
      side,
      args: safeArgs(args),
      waiting: result === null,
      value: "tool" in value ? value : null,
      issue: "error" in value ? value : null,
    };
  }
  if (
    call.name === compare &&
    pair &&
    raw &&
    typeof raw === "object" &&
    ("A" in raw || "B" in raw)
  ) {
    return sides.map((side, i) =>
      record("simulate_loan", inputs(pair[i], id), raw[side], side),
    );
  }
  return [record(call.name, call.arguments ?? {}, raw)];
}
