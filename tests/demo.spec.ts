import { test, expect, type Page } from "@playwright/test";

async function wallet(
  page: Page,
  mode:
    | "ok"
    | "error"
    | "slow"
    | "liquidity"
    | "noTool"
    | "empty"
    | "filtered"
    | "stress"
    | "reverse"
    | "duplicate"
    | "inject"
    | "invalid"
    | "partial",
) {
  await page.addInitScript((mode) => {
    const link = {
      connected: true,
      providerName: "Test account",
      model: "test",
    };
    let calls = 0;
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        onLink: () => () => {},
        request: async (
          method: string,
          params: { tools?: { name: string }[]; messages: unknown[] },
          emit: (e: unknown) => void,
          signal: AbortSignal,
        ) => {
          if (method === "status" || method === "connect") return link;
          if (method === "disconnect") return;
          if (method !== "chat") throw Error("Unexpected method");
          sessionStorage.setItem("wallet-tools", JSON.stringify(params.tools));
          window.dispatchEvent(
            new CustomEvent("test-chat", { detail: params.messages }),
          );
          if (mode === "error")
            throw Object.assign(Error("quota exhausted"), {
              code: "account_no_credit",
              status: 429,
            });
          if (mode === "slow")
            return new Promise((_, reject) =>
              signal.addEventListener("abort", () => reject(signal.reason)),
            );
          emit({ kind: "start", ...link });
          if (
            params.tools?.some((t) => t.name === "compare_scenarios") &&
            mode !== "noTool"
          ) {
            if (params.tools.some((t) => t.name === "simulate_loan"))
              throw Error("Ambiguous pair catalog");
            if (!calls++) {
              const call = (id: string) => ({
                name: "compare_scenarios",
                id,
                arguments:
                  mode === "inject"
                    ? { case_id: "cedar", overrides: { cash_flow: "999" } }
                    : {},
              });
              return {
                model: "test",
                finishReason: "toolCalls",
                message: {
                  role: "assistant",
                  content: "",
                  toolCalls:
                    mode === "duplicate"
                      ? [call("one"), call("two"), call("three")]
                      : [call("one")],
                },
              };
            }
            sessionStorage.setItem(
              "provider-results",
              JSON.stringify(
                params.messages.filter(
                  (m) => (m as { role: string }).role === "tool",
                ),
              ),
            );
            const content =
              mode === "ok"
                ? "Test commentary"
                : "Simulated comparison [coverage]";
            emit({ kind: "text", delta: content });
            return {
              model: "test",
              finishReason: "stop",
              message: { role: "assistant", content },
            };
          }
          if (mode === "noTool" || mode === "empty" || mode === "filtered") {
            const content =
              mode === "empty"
                ? ""
                : mode === "filtered"
                  ? "[fake]"
                  : "Unverified comment [R6]";
            emit({ kind: "text", delta: content });
            return {
              model: "test",
              finishReason: "stop",
              message: { role: "assistant", content },
            };
          }
          if (!calls++) {
            if (mode === "liquidity") {
              return {
                model: "test",
                finishReason: "toolCalls",
                message: {
                  role: "assistant",
                  content: "",
                  toolCalls: [
                    {
                      name: "analyze_liquidity",
                      id: "two",
                      arguments: { case_id: "atlas", period: "FY2025" },
                    },
                  ],
                },
              };
            }
            if (!params.tools?.some((t) => t.name === "simulate_loan"))
              throw Error("Missing MCP discovery");
            return {
              model: "test",
              finishReason: "toolCalls",
              message: {
                role: "assistant",
                content: "",
                toolCalls: [
                  {
                    name: "simulate_loan",
                    id: "one",
                    arguments: {
                      case_id: "atlas",
                      period: "FY2025",
                      ...(mode === "invalid"
                        ? {
                            overrides: {
                              cash_flow: "201600",
                              debt_service: null,
                              private: "secret-value",
                            },
                          }
                        : {}),
                      principal_mad: "500000",
                      annual_rate_pct: "6",
                      term_years: 5,
                    },
                  },
                ],
              },
            };
          }
          if (
            mode !== "invalid" &&
            !JSON.stringify(params.messages).includes(
              mode === "liquidity" ? "-70000.00" : "118698.20",
            )
          )
            throw Error("Missing tool result");
          const content =
            mode === "liquidity"
              ? "Analyse de test [treasury]"
              : "**Test commentary** [R3] [fake]\n- First finding\n- Second finding";
          emit({ kind: "text", delta: content });
          return {
            model: "test",
            finishReason: "stop",
            message: { role: "assistant", content },
          };
        },
      },
    });
  }, mode);
}
async function start(page: Page) {
  await page.goto("/");
  await expect(page.locator("table")).toContainText("318,698.20", {
    timeout: 14000,
  });
}
test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) =>
    route.request().url().startsWith("http://127.0.0.1:5173/")
      ? route.continue()
      : route.abort(),
  );
});
test("local simulation, compare, reset and evidence", async ({ page }) => {
  await start(page);
  await expect(page.locator(".chart")).toContainText("High repayment risk");
  await page.getByLabel("Annual rate", { exact: true }).fill("0");
  await expect(page.getByText(/Inputs changed/)).toBeVisible();
  await page.getByRole("button", { name: "Run scenario" }).click();
  await expect(page.locator("table")).toContainText("300,000.00");
  await expect(page.locator(".previous")).toContainText("118,698.20");
  await page.getByText("Show calculations").click();
  await expect(page.getByText(/^FR − BFR =/)).toBeVisible();
  await page.getByText("Source passages").click();
  await expect(page.locator(".sources a").first()).toHaveAttribute(
    "href",
    "/api/docs/atlas/FY2025#flows",
  );
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.getByLabel("Annual rate", { exact: true })).toHaveValue(
    "6",
  );
});
test("case switch clears old results and handles missing facts", async ({
  page,
}) => {
  await start(page);
  await page.getByLabel("Company").selectOption("cedar");
  await expect(page.locator(".chart")).toContainText("Pass initial screen");
  await page.getByLabel("Company").selectOption("dune");
  await expect(page.locator(".chart")).toContainText(
    "Insufficient information",
  );
  await expect(page.locator(".chart")).not.toContainText("1.12");
});
test("wallet absent and sensitive input", async ({ page }) => {
  await start(page);
  await page
    .getByLabel("Question", { exact: true })
    .fill("IBAN MA1234567890123456789");
  await page.getByRole("button", { name: "Connect to send" }).click();
  await expect(page.getByRole("alert")).toContainText("Remove account");
  await page.getByRole("button", { name: "Connect AI" }).click();
  await expect(page.getByRole("dialog")).toContainText("No AI Wallet detected");
  await page.getByRole("button", { name: "Choose account" }).click();
  await expect(page.locator("body")).toContainText(/OpenRouter|AI Wallet/);
});
for (const mode of ["ok", "error", "slow"] as const)
  test("real SDK with simulated wallet · " + mode, async ({ page }) => {
    await wallet(page, mode);
    await start(page);
    await expect(page.getByText("Test account", { exact: true })).toBeVisible();
    await page.getByLabel("Loan amount", { exact: true }).fill("300000");
    await page.getByText("How would a new loan affect DSCR?").click();
    await page.getByRole("button", { name: "Send", exact: true }).click();
    if (mode === "error")
      return expect(page.getByRole("alert")).toContainText("Quota reached");
    if (mode === "slow") {
      await page.getByRole("button", { name: "Stop" }).click();
      await expect(page.getByText("Stopped", { exact: true })).toBeVisible();
      return;
    }
    await expect(page.locator(".official")).toContainText("118,698.20", {
      timeout: 12000,
    });
    await expect(page.locator(".answer")).toContainText("Test commentary");
    await expect(page.locator(".answer")).not.toContainText("fake");
    await expect(page.locator(".answer strong")).toHaveText("Test commentary");
    await expect(page.locator(".answer-item")).toHaveCount(2);
    expect(
      await page
        .locator(".turn")
        .evaluate((turn) =>
          Boolean(
            turn
              .querySelector(".answer")!
              .compareDocumentPosition(turn.querySelector(".official")!) &
            Node.DOCUMENT_POSITION_FOLLOWING,
          ),
        ),
    ).toBe(true);
    await expect(page.locator(".answer a")).toHaveAttribute(
      "href",
      "/api/docs/atlas/FY2025#R3",
    );
    await expect(page.getByLabel("Loan amount", { exact: true })).toHaveValue(
      "300000",
    );
    await page.getByText("Apply chat inputs").click();
    await expect(page.getByLabel("Loan amount", { exact: true })).toHaveValue(
      "500,000",
    );
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.locator(".turn")).toHaveCount(1);
    page.once("dialog", (dialog) => dialog.dismiss());
    await page.getByRole("button", { name: "Clear chat" }).click();
    await expect(page.locator(".turn")).toHaveCount(1);
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Clear chat" }).click();
    await expect(page.locator(".turn")).toHaveCount(0);
  });
test("responsive workspace", async ({ page }) => {
  await start(page);
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await expect(page.locator(".plot")).toBeVisible();
    if (process.env.CAPTURE && [1440, 390].includes(width))
      await page.screenshot({ path: "docs/" + width + ".png", fullPage: true });
  }
});

test("French liquidity question uses actual MCP evidence", async ({ page }) => {
  await wallet(page, "liquidity");
  await start(page);
  await page
    .getByLabel("Question", { exact: true })
    .fill("Pourquoi la trésorerie nette est-elle négative ?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator(".official")).toContainText("-70,000.00");
  await expect(page.locator(".answer a")).toHaveAttribute(
    "href",
    "/api/docs/atlas/FY2025#treasury",
  );
  await page.locator(".turn summary").click();
  await expect(page.locator(".turn pre").last()).toContainText("420000.00");
});
test("a provider answer alone cannot create an official result", async ({
  page,
}) => {
  await wallet(page, "noTool");
  await start(page);
  await page
    .getByLabel("Question", { exact: true })
    .fill("What is the loan policy?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator(".answer")).toContainText("Unverified comment");
  await expect(page.locator(".answer a,.official")).toHaveCount(0);
  await expect(page.locator(".chart")).toContainText("High repayment risk");
});
test("missing assumptions and French input formatting", async ({ page }) => {
  await start(page);
  await page.getByLabel("Loan amount", { exact: true }).fill("");
  await page.getByRole("button", { name: "Run scenario" }).click();
  await expect(page.getByRole("alert")).toContainText("principal");
  await page.getByLabel("Loan amount", { exact: true }).fill("500 000,00");
  await page.getByLabel("Annual rate", { exact: true }).fill("0,00");
  await page.getByRole("button", { name: "Run scenario" }).click();
  await expect(page.locator("table")).toContainText("300,000.00");
});

test("local answers, session renewal and unsent draft without a wallet", async ({
  page,
  context,
}) => {
  await start(page);
  const input = page.getByLabel("Question", { exact: true });
  await input.fill("What is our net treasury?");
  await page.getByRole("button", { name: "Connect to send" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByText(/Question saved here/)).toBeVisible();
  await context.clearCookies();
  const expired = page.waitForResponse(
    (r) => r.url().includes("analyze_liquidity") && r.status() === 401,
  );
  await page.getByRole("button", { name: "Explain treasury" }).click();
  await expired;
  await expect(page.locator(".local-tools .official")).toContainText(
    "-70,000.00",
  );
  await page.getByRole("button", { name: "Check DSCR" }).click();
  await expect(page.locator(".local-tools .official")).toContainText(
    "118,698.20",
  );
  await expect(input).toHaveValue("What is our net treasury?");
  await expect(page.locator(".answer")).toHaveCount(0);
});
for (const mode of ["empty", "filtered", "slow", "ok", "error"] as const)
  test("chat outcome and redaction · " + mode, async ({ page, context }) => {
    if (mode === "slow") await page.clock.install();
    await wallet(page, mode);
    await start(page);
    const question = "What is the debt service ratio?";
    const input = page.getByLabel("Question", { exact: true });
    await input.fill(question);
    const receipt = page.waitForResponse(
      (r) => r.url().endsWith("/api/events/chat"),
      { timeout: 15000 },
    );
    if (mode === "ok") await context.clearCookies();
    await page.getByRole("button", { name: "Send", exact: true }).click();
    if (mode === "slow") {
      await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
      await page.clock.fastForward(91000);
      await expect(page.getByRole("alert")).toContainText("90 seconds");
      await expect(input).toHaveValue(question);
      await expect(
        page.getByRole("button", { name: "Send", exact: true }),
      ).toBeEnabled();
    }
    if (mode === "empty" || mode === "filtered") {
      await expect(page.locator(".turn")).toContainText("no readable answer");
      await expect(input).toHaveValue(question);
    }
    if (mode === "ok")
      await expect(page.locator(".answer")).toContainText("Test commentary");
    const response = await receipt;
    expect(response.ok()).toBeTruthy();
    expect(response.request().postDataJSON()).toEqual({
      // TensorPass reports an empty wallet message as a failed turn.
      outcome: {
        slow: "timeout",
        ok: "answered",
        empty: "error",
        filtered: "empty",
        error: "error",
      }[mode],
      duration_ms: expect.any(Number),
    });
  });

test("edited assumptions and both comparison scenarios reach the SDK only on Send", async ({
  page,
}) => {
  await wallet(page, "ok");
  await page.addInitScript(() => {
    window.addEventListener("test-chat", (event) =>
      sessionStorage.setItem(
        "test-question",
        JSON.stringify((event as CustomEvent).detail),
      ),
    );
  });
  await start(page);
  await page.getByLabel("Loan amount", { exact: true }).fill("50,000");
  await page.getByLabel("Annual rate", { exact: true }).fill("4");
  await page.getByLabel("Term", { exact: true }).fill("2");
  await page.getByText("How would a new loan affect DSCR?").click();
  const question = page.getByLabel("Question", { exact: true });
  await expect(question).toHaveValue(
    /50,000 MAD at a fixed annual rate of 4% for 2 years/,
  );
  await page.getByRole("button", { name: "Run scenario" }).click();
  await page
    .getByRole("button", { name: "Ask AI to compare scenarios" })
    .click();
  await expect(question).toHaveValue(/500,000.*50,000 MAD/);
  expect(
    await page.evaluate(() => sessionStorage.getItem("test-question")),
  ).toBeNull();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator(".answer")).toContainText("Test commentary");
  expect(
    await page.evaluate(() => sessionStorage.getItem("test-question")),
  ).toMatch(/500,000.*50,000 MAD · 4% · 2 yr/);
});

test("focused chat preserves the question, answer and calculator across sizes", async ({
  page,
}) => {
  await wallet(page, "liquidity");
  await start(page);
  await page.getByLabel("Loan amount", { exact: true }).fill("50,000");
  await page
    .getByText(
      "Why is net treasury negative even though working capital is positive?",
    )
    .click();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator(".answer")).toContainText("Analyse de test");
  for (const width of [1920, 1280, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: 960 });
    if (process.env.CAPTURE && [1920, 390].includes(width))
      await page.screenshot({
        path: ".work/connected-" + width + ".png",
        fullPage: true,
      });
    await page.getByRole("button", { name: "Expand chat" }).click();
    await expect(page.locator("#calculator")).toBeHidden();
    await expect(page.locator(".answer")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Loan amount", { exact: true })).toHaveValue(
      "50,000",
    );
    await expect(page.locator(".answer")).toContainText("Analyse de test");
  }
  await page.getByRole("button", { name: "Check cash and overdraft" }).click();
  const field = page.getByLabel("Question", { exact: true });
  await expect(field).toHaveValue(/check net treasury a second way/);
  await field.fill("What happens to coverage?");
  await page
    .getByRole("button", { name: "Add loan details from form" })
    .click();
  await expect(field).toHaveValue("What happens to coverage?");
  await expect(page.locator(".attached")).toContainText("50,000 MAD");
  await expect(page.locator(".turn")).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(
    await page
      .locator(".answer")
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe("none");
});

const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function boundary(page: Page) {
  await field(page, "Annual rate").fill("0");
  await field(page, "Loan amount").fill("120,000");
  await expect(page.locator(".chart")).toContainText("Exactly covered");
  await expect(page.locator(".metric")).toHaveText("1.00×");
}

test("thresholds, cents, curve preview, exact selection and bounded automatic requests", async ({
  page,
}) => {
  await wallet(page, "ok");
  let curves = 0,
    loans = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/sensitivity")) curves++;
    if (r.url().endsWith("/simulate_loan")) loans++;
  });
  await page.addInitScript(() =>
    window.addEventListener("test-chat", () =>
      sessionStorage.setItem("sent", "1"),
    ),
  );
  await start(page);
  await expect(page.locator(".plot")).toBeVisible();
  await expect(page.locator(".chart")).toContainText(
    "Annual shortfall of 94,698.20 MAD",
  );
  await field(page, "Annual rate").fill("0,00");
  await field(page, "Loan amount").fill("100 000,00");
  await field(page, "Loan amount").press("Enter");
  await expect(page.locator(".chart")).toContainText(
    "Annual surplus of 4,000.00 MAD",
  );
  await expect(page.locator(".plot")).toBeVisible();
  await page.waitForTimeout(450);
  expect([curves, loans]).toEqual([2, 2]);
  await button(page, "Find 1.00× break-even").click();
  await expect(page.locator(".break-even")).toContainText("120,000.00 MAD");
  await button(page, "Use this amount").click();
  await expect(page.locator(".chart")).toContainText("Exactly covered");
  await field(page, "Loan amount slider").press("ArrowRight");
  await expect(field(page, "Loan amount")).toHaveValue("120,001");
  await expect(page.locator(".metric")).toHaveText("<1.00×");
  await expect(page.locator(".chart")).toContainText(
    "Short by 0.20 MAD per year",
  );
  await expect(page.locator(".chart")).toContainText("R3");
  await field(page, "Loan amount").fill("120000,01");
  await expect(page.locator(".chart")).toContainText("Short by less than 0.01");
  await field(page, "Loan amount").fill("119999.99");
  await expect(page.locator(".chart")).toContainText(
    "Annual surplus of less than 0.01",
  );
  await expect(page.locator(".metric")).toHaveText(">1.00×");
  const plot = page.locator(".plot");
  await plot.press("Home");
  await expect(page.locator(".point-info")).toContainText("Preview · 0.00");
  await plot.press("Enter");
  await expect(page.locator(".metric")).toHaveText("1.12×");
  await expect(field(page, "Loan amount")).toHaveValue("0");
  await plot.hover({ position: { x: 110, y: 50 } });
  await expect(page.locator(".point-info")).toContainText("Preview");
  await plot.click({ position: { x: 110, y: 50 } });
  await expect(field(page, "Loan amount")).not.toHaveValue("0");
  expect(curves).toBe(2);
  expect(loans).toBe(8);
  expect(await page.evaluate(() => sessionStorage.getItem("sent"))).toBeNull();
});

test("stale responses and invalid drafts cannot overwrite newer scenarios", async ({
  page,
}) => {
  await start(page);
  let release!: () => void;
  const barrier = new Promise<void>((r) => (release = r));
  // Simulate transport ignoring AbortSignal, so sequence checks must also hold.
  await page.evaluate(() => {
    const native = window.fetch;
    window.fetch = (url, opts) =>
      native(
        url,
        String(url).includes("simulate_loan")
          ? { ...opts, signal: null }
          : opts,
      );
  });
  await page.route("**/api/tools/simulate_loan", async (route) => {
    if (route.request().postDataJSON().principal_mad === "11") {
      const response = await route.fetch();
      await barrier;
      await route.fulfill({ response });
    } else await route.continue();
  });
  const pending = page.waitForRequest((r) => r.url().endsWith("simulate_loan"));
  await field(page, "Loan amount").fill("11");
  await pending;
  await boundary(page);
  release();
  await page.waitForTimeout(450);
  await expect(page.locator(".chart")).toContainText("Exactly covered");
  await field(page, "Term").fill("0");
  await expect(page.getByRole("alert")).toContainText("whole term");
  await expect(button(page, "Pin A")).toBeDisabled();
  await expect(page.locator(".historical")).toBeVisible();
  await expect(
    page.getByText("Verified calculation", { exact: true }),
  ).toHaveCount(0);
  await field(page, "Company").selectOption("cedar");
  await expect(field(page, "Loan amount")).toHaveValue("120,000");
  await expect(field(page, "Term")).toHaveValue("5");
  await expect(page.locator(".chart")).toContainText("R6");
  await field(page, "Loan amount").fill("1020000.01");
  await expect(page.locator(".metric")).toHaveText("<1.25×");
  await expect(page.locator(".chart")).toContainText("R4");
  await field(page, "Loan amount").fill("1019999.99");
  await expect(page.locator(".metric")).toHaveText(">1.25×");
  await button(page, "Pin A").click();
  await field(page, "Company").selectOption("dune");
  await expect(page.locator(".chart")).toContainText(
    "Annual cash flow is missing. Coverage cannot be calculated.",
  );
  await expect(page.locator(".chart")).toContainText("Annual payment");
  await expect(page.locator(".plot,.previous")).toHaveCount(0);
  await expect(button(page, "Pin A")).toBeDisabled();
  await expect(button(page, "What information is missing?")).toBeVisible();
  await page.getByText("Show calculations").click();
  await page.getByText("Source passages").click();
  await expect(page.locator(".results")).not.toContainText(
    /missing MAD|Not applicable ÷/,
  );
  await expect(page.locator(".sources a").first()).toHaveAttribute(
    "href",
    "/api/docs/dune/FY2025#flows",
  );
});

test("failure isolation and pin swap, restore, remove", async ({ page }) => {
  await page.route("**/api/sensitivity", (r) => r.fulfill({ status: 503 }), {
    times: 1,
  });
  await start(page);
  await button(page, "Retry chart").click();
  await expect(page.locator(".plot")).toBeVisible();
  await boundary(page);
  await button(page, "Pin A").click();
  await field(page, "Loan amount").fill("120001");
  await expect(page.locator(".comparison")).toContainText("−0.20");
  await button(page, "Swap A and B").click();
  await expect(page.locator(".metric")).toHaveText("1.00×");
  await expect(page.locator(".comparison")).toContainText("+0.20");
  await button(page, "Restore A").click();
  await expect(page.locator(".metric")).toHaveText("<1.00×");
  await button(page, "Remove pin").click();
  await expect(page.locator(".comparison")).toHaveCount(0);
  await page.route("**/api/tools/simulate_loan", (r) => r.abort(), {
    times: 1,
  });
  await field(page, "Term").fill("6");
  await expect(page.getByRole("alert")).toContainText("Request failed");
  await button(page, "Retry calculation").click();
  await expect(page.locator(".verified")).toBeVisible();
});
for (const mode of ["reverse", "partial"] as const) {
  test("simulated wallet, pinned pair · " + mode, async ({ page }) => {
    await wallet(page, mode);
    await start(page);
    await boundary(page);
    await button(page, "Pin A").click();
    await field(page, "Loan amount").fill("120001");
    const order: string[] = [];
    await page.route("**/api/mcp", async (route) => {
      const request = route.request();
      const args = request.postDataJSON()?.params?.arguments;
      if (!args) return route.continue();
      const response = await route.fetch();
      if (args.principal_mad === "120000") {
        if (mode === "partial") return route.abort();
        await expect.poll(() => order).toEqual(["120001"]);
      }
      order.push(args.principal_mad);
      return route.fulfill({ response });
    });
    await button(page, "Why did my rule change?").click();
    await expect(page.locator(".turn")).toHaveCount(0);
    await button(page, "Send").click();
    const pair = page.locator(".paired");
    await expect(pair).toContainText("<1.00×", { timeout: 13000 });
    if (mode === "partial") {
      await expect(pair).toContainText("Missing result for A");
      await expect(page.locator(".answer")).toHaveCount(0);
    } else {
      expect(order).toEqual(["120001", "120000"]);
      await expect(pair).toContainText("−0.20");
      await expect(pair.locator(".compare-line").nth(1)).toContainText(
        "120,000120,001",
      );
      if (process.env.CAPTURE)
        await page.screenshot({ path: "docs/comparison.png", fullPage: true });
      await page.getByText("Apply chat inputs").first().click();
      await expect(field(page, "Loan amount")).toHaveValue("120,000");
      await expect(button(page, "Remove pin")).toBeVisible();
    }
    await field(page, "Company").selectOption("cedar");
    await expect(page.locator(".turn,.previous")).toHaveCount(0);
  });
}

test("a continuous drag waits for release and exact typing keeps cents and rate digits", async ({
  page,
}) => {
  await start(page);
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/simulate_loan")) requests++;
  });
  const slider = field(page, "Loan amount slider");
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.68, box.y + box.height / 2, {
    steps: 12,
  });
  await page.waitForTimeout(420);
  expect(requests).toBe(0);
  await page.mouse.move(box.x + box.width * 0.78, box.y + box.height / 2, {
    steps: 12,
  });
  await page.mouse.up();
  await expect(page.locator(".verified")).toBeVisible();
  expect(requests).toBe(1);
  await field(page, "Loan amount").fill("9,999,999.99");
  await field(page, "Annual rate").fill("4,23456789");
  await field(page, "Term").fill("30");
  await button(page, "Run scenario").click();
  await expect(page.locator(".used")).toContainText(
    "9,999,999.99 MAD · 4.23456789% · 30 yr",
  );
  await page.waitForTimeout(420);
  expect(requests).toBe(2);
  await expect(field(page, "Annual rate")).toHaveValue("4,23456789");
  await expect(field(page, "Loan amount")).toHaveValue("9,999,999.99");
  await field(page, "Term slider").press("ArrowLeft");
  await expect(field(page, "Term")).toHaveValue("29");
  await field(page, "Annual rate slider").press("Home");
  await expect(field(page, "Annual rate")).toHaveValue("0");
});

test("reset and company switch invalidate delayed calculations", async ({
  page,
}) => {
  await start(page);
  await page.route("**/api/tools/simulate_loan", async (route) => {
    if (
      route.request().postDataJSON().principal_mad === "111" &&
      route.request().postDataJSON().case_id === "atlas"
    ) {
      const response = await route.fetch();
      await new Promise((r) => setTimeout(r, 750));
      await route.fulfill({ response }).catch(() => {});
    } else await route.continue();
  });
  for (const action of ["reset", "company"]) {
    const pending = page.waitForRequest(
      (r) =>
        r.url().endsWith("simulate_loan") &&
        r.postDataJSON().principal_mad === "111",
    );
    await field(page, "Loan amount").fill("111");
    await pending;
    if (action === "reset") await button(page, "Reset").click();
    else await field(page, "Company").selectOption("cedar");
    await expect(page.locator(".verified")).toBeVisible();
    await page.waitForTimeout(800);
    await expect(page.locator(".used")).toContainText(
      action === "reset" ? "500,000 MAD" : "111 MAD",
    );
    await expect(page.locator(".chart")).toContainText(
      action === "reset" ? "R3" : "R6",
    );
  }
});
test("390 px mobile switch, tap, pinned comparison and composer with reduced viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await wallet(page, "reverse");
  await start(page);
  const graph = page.locator(".plot");
  await graph.click({ position: { x: 125, y: 80 } });
  await expect(field(page, "Loan amount")).not.toHaveValue("500,000");
  await boundary(page);
  await button(page, "Pin A").click();
  await field(page, "Loan amount").fill("120,001");
  await button(page, "Ask AI to compare scenarios").click();
  await expect(field(page, "Question")).toHaveValue(/Compare A.*120,001/);
  await page.setViewportSize({ width: 390, height: 445 });
  await field(page, "Question").focus();
  await expect(button(page, "Send")).toBeInViewport();
  await button(page, "Send").click();
  await expect(page.locator(".paired")).toContainText("−0.20", {
    timeout: 12000,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "Calculator").click();
  await expect(field(page, "Loan amount")).toBeInViewport();
  await expect(field(page, "Loan amount")).toHaveValue("120,001");
  await expect(button(page, "Remove pin")).toBeVisible();
  await button(page, "TensorPass chat").click();
  await expect(page.locator(".turn")).toBeInViewport();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await expect(page.locator(".chat h2")).toBeInViewport();
  if (process.env.CAPTURE) {
    await page.locator(".history").evaluate((el) => {
      el.scrollTop =
        el.querySelector(".paired")!.getBoundingClientRect().top -
        el.getBoundingClientRect().top +
        el.scrollTop;
    });
    await page.screenshot({ path: "docs/phone-comparison.png" });
  }
});
const flowLabel = "Annual cash flow available for debt service";
const serviceLabel = "Existing annual principal plus interest";
async function manual(page: Page) {
  await start(page);
  await field(page, "Annual rate").fill("0");
  await field(page, "Loan amount").fill("100000");
  await field(page, "Loan amount").press("Enter");
  await expect(page.locator(".metric")).toHaveText("1.02×");
  await expect(page.locator(".chart")).toContainText("R4");
  await expect(page.locator("table")).toContainText("+4,000.00");
  await button(page, "Edit company assumptions").press("Enter");
}
test("manual Atlas stress, immutable pin, provenance, resolved MCP calls, explicit chat diff", async ({
  page,
}) => {
  await wallet(page, "stress");
  await page.addInitScript(() =>
    window.addEventListener("test-chat", () =>
      sessionStorage.setItem("sent", "1"),
    ),
  );
  await manual(page);
  await button(page, "Pin A").click();
  const compare = page.locator(".previous .comparison");
  for (let i = 0; i < 2; i++) {
    await button(page, "−10%").click();
    await expect(compare).toContainText("−22,400.00");
    await expect(page.locator(".metric")).toHaveText("0.92×");
    await expect(page.locator(".chart")).toContainText("R3");
    await expect(compare).toContainText("−18,400.00");
    await expect(compare).toContainText("201,600.00");
    await expect(compare).toContainText(
      "Lower cash flow reduced the annual margin by 22,400.00 MAD.",
    );
    await expect(page.locator(".snapshot")).toContainText("224000.00");
  }
  await button(page, "Find 1.00× break-even").click();
  await expect(page.locator(".break-even")).toContainText("8,000.00 MAD");
  await expect(page.locator(".point-info")).toContainText("DSCR 0.92×");
  if (process.env.CAPTURE)
    await page.screenshot({ path: "docs/atlas-stress.png", fullPage: true });
  await button(page, "Swap A and B").click();
  await expect(compare).toContainText("+22,400.00");
  await expect(page.locator(".metric")).toHaveText("1.02×");
  await button(page, "Restore A").click();
  await expect(page.locator(".metric")).toHaveText("0.92×");
  await expect(compare).toContainText("201,600.00");
  await button(page, "Reset assumptions").click();
  await expect(page.locator(".metric")).toHaveText("1.02×");
  await button(page, "Swap A and B").click();
  await expect(page.locator(".metric")).toHaveText("0.92×");
  await button(page, "Ask AI to compare scenarios").click();
  const question = field(page, "Question");
  await expect(question).toHaveValue(/Compare A .*100,000.*B .*201,600.00 MAD/);
  expect(await page.evaluate(() => sessionStorage.getItem("sent"))).toBeNull();
  await question.press("End");
  await question.pressSequentially(" Please explain.");
  await button(page, "Send").click();
  const pair = page.locator(".paired");
  await expect(pair).toContainText("−22,400.00", { timeout: 12000 });
  await expect(pair).not.toContainText("Missing result");
  await expect(page.locator(".bubble")).not.toContainText(
    /simulate_loan|overrides|cash_flow/,
  );
  expect(
    await page.evaluate(() => sessionStorage.getItem("provider-results")),
  ).toContain("201600.00");
  await expect(page.locator(".turn")).toContainText("Changes · Cash flow");
  await page.getByText("Apply chat inputs").first().click();
  await expect(page.locator(".metric")).toHaveText("1.02×");
  await button(page, "−10%").click();
  await expect(page.locator(".metric")).toHaveText("0.92×");
  await button(page, "Reset assumptions").click();
  await expect(page.locator(".turn")).toContainText("Simulated comparison");
  await expect(field(page, flowLabel)).toHaveValue("224,000.00");
  await expect(field(page, "Loan amount")).toHaveValue("100,000");
});

test("manual cents, independent validation, equality, zero denominator, impossible and capped break-even", async ({
  page,
}) => {
  await manual(page);
  const flow = field(page, flowLabel),
    service = field(page, serviceLabel);
  await button(page, "Pin A").click();
  await flow.fill("224 000,00");
  await service.fill("204,000.00");
  await service.press("Enter");
  await expect(page.locator(".chart")).toContainText("Exactly covered");
  await expect(page.locator(".metric")).toHaveText("1.00×");
  await expect(page.locator(".chart")).toContainText("R4");
  await expect(
    page.locator(".compare-line").filter({ hasText: "Total service" }),
  ).toContainText("+4,000.00");
  await button(page, "Swap A and B").click();
  await expect(page.locator(".metric")).toHaveText("1.02×");
  await button(page, "Restore A").click();
  await expect(page.locator(".metric")).toHaveText("1.00×");
  await expect(service).toHaveValue("204000.00");
  await service.fill("-1");
  await flow.fill("10.001");
  await expect(page.locator(".field-error")).toHaveCount(2);
  await expect(service).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator(".historical")).toBeVisible();
  await service.fill("100000000.01");
  await flow.fill("");
  await expect(page.locator(".field-error")).toHaveCount(2);
  await flow.fill("224 000,25");
  await service.fill("204000.25");
  await button(page, "Run scenario").click();
  await expect(page.locator(".results:not(.historical) table")).toContainText(
    "224,000.25",
  );
  await expect(page.locator(".metric")).toHaveText("1.00×");
  await button(page, "Reset debt payments").click();
  await expect(service).toHaveValue("200,000.00");
  await button(page, "Find 1.00× break-even").click();
  await expect(page.locator(".break-even")).toContainText("120,001.25");
  await flow.fill("200000");
  await expect(page.locator(".break-even b")).toHaveText("0.00 MAD");
  await flow.fill("-20,25");
  await expect(page.locator(".break-even")).toContainText(
    "No nonnegative additional principal",
  );
  await expect(button(page, "Use this amount")).toHaveCount(0);
  await expect(page.locator(".plot")).toBeVisible();
  await flow.fill("100000000");
  await expect(page.locator(".break-even")).toContainText("application limit");
  await button(page, "Use this amount").click();
  await expect(field(page, "Loan amount")).toHaveValue("10,000,000");
  await button(page, "Reset cash flow").click();
  await service.fill("0");
  await field(page, "Loan amount").fill("0");
  await expect(page.locator(".chart")).toContainText("Coverage is undefined");
  await expect(page.locator(".curve-empty")).toContainText(
    "There is no debt payment",
  );
  await expect(page.locator(".plot,.point-info")).toHaveCount(0);
  await expect(page.locator(".sensitivity")).not.toContainText(
    /0.01 MAD|1.12e8/,
  );
  await expect(page.locator(".break-even b")).toHaveText("1,120,000.00 MAD");
  await button(page, "Use this amount").click();
  await expect(page.locator(".metric")).toHaveText("1.00×");
  await expect(page.locator(".results")).toContainText(
    "Baseline DSCR is undefined",
  );
  await flow.fill("0");
  await expect(page.locator(".break-even")).toContainText(
    "No nonnegative additional principal",
  );
  await expect(button(page, "Use this amount")).toHaveCount(0);
  await expect(page.locator(".metric")).toHaveText("0.00×");
  await expect(page.locator(".point-info")).toContainText("DSCR 0.00×");
});

test("manual Cedar one-cent crossing explains equal displayed payments", async ({
  page,
}) => {
  await start(page);
  await field(page, "Company").selectOption("cedar");
  await field(page, "Annual rate").fill("6,5");
  await field(page, "Term").fill("8");
  await field(page, "Loan amount").fill("1 242 105,19");
  await expect(page.locator(".metric")).toHaveText(">1.25×");
  await expect(page.locator(".chart")).toContainText("R6");
  await button(page, "Pin A").click();
  await field(page, "Loan amount").fill("1242105.20");
  await expect(page.locator(".metric")).toHaveText("<1.25×");
  await expect(page.locator(".chart")).toContainText("R4");
  await expect(page.locator(".driver")).toContainText(
    "crossing of the 1.25× threshold",
  );
  const comparison = page.locator(".comparison");
  await expect(comparison).toContainText(
    "204,000.00204,000.00Up by less than 0.01",
  );
  await expect(comparison).toContainText("Down by less than 0.01");
  await expect(comparison).not.toContainText(/[+−]<0.01/);
});

test("manual Dune missing → hypothetical → missing offline and mobile focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await field(page, "Company").selectOption("dune");
  await expect(page.locator("table")).toContainText("Missing");
  await page.getByText("Show calculations").click();
  await expect(page.locator(".results")).not.toContainText(
    "Unavailable → Unavailable",
  );
  await expect(page.locator(".chart")).toContainText("118,698.20");
  await button(page, "What information is missing?").click();
  await expect(field(page, "Question")).toHaveValue(/missing.*snapshot/);
  await button(page, "Show missing inputs").click();
  const flow = field(page, flowLabel);
  await expect(flow).toBeFocused();
  await expect(page.locator(".snapshot a")).toHaveAttribute(
    "href",
    "/api/docs/dune/FY2025#flows",
  );
  for (const label of ["−10%", "−20%", "+10%"])
    await expect(button(page, label)).toBeDisabled();
  await flow.fill("0");
  await expect(page.locator(".metric")).toHaveText("0.00×");
  await expect(page.locator(".chart")).toContainText("Hypothetical");
  await flow.fill("350 000,50");
  await flow.press("Enter");
  await expect(page.locator(".results:not(.historical) table")).toContainText(
    "350,000.50",
  );
  await expect(page.locator(".source-warning").first()).toContainText(
    "missing from the original",
  );
  await expect(page.locator(".plot")).toBeVisible();
  await button(page, "Check DSCR").click();
  await expect(page.locator(".chat")).toContainText(
    "350,000.50 MAD (hypothetical)",
  );
  await button(page, "Pin A").click();
  await button(page, "Reset assumptions").click();
  await expect(page.locator(".chart")).toContainText("R1");
  await expect(page.locator(".plot")).toHaveCount(0);
  await expect(field(page, "Question")).toHaveValue(/missing.*snapshot/);
  await button(page, "Supply a hypothetical cash flow").click();
  await expect(flow).toBeFocused();
  await button(page, "Restore A").click();
  await expect(page.locator(".metric")).not.toHaveText("Unavailable");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await field(page, "Company").selectOption("atlas");
  await expect(page.locator(".context-line")).toContainText("224,000.00");
  await expect(button(page, "Restore A")).toHaveCount(0);
  await expect(page.locator(".context-line")).not.toContainText("Hypothetical");
});

test("manual delayed chat remains tied to the submitted pair", async ({
  page,
}) => {
  await wallet(page, "stress");
  await manual(page);
  await button(page, "Pin A").click();
  await button(page, "−10%").click();
  await expect(page.locator(".metric")).toHaveText("0.92×");
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  let blocked = false;
  await page.route("**/api/mcp", async (r) => {
    if (r.request().postData()?.includes("201600")) {
      blocked = true;
      await gate;
    }
    await r.continue();
  });
  await button(page, "Ask AI to compare scenarios").click();
  await button(page, "Send").click();
  await expect.poll(() => blocked, { timeout: 10000 }).toBe(true);
  await button(page, "+10%").click();
  await expect(page.locator(".metric")).toHaveText("1.12×");
  release();
  await expect(page.locator(".paired")).toContainText("−22,400.00", {
    timeout: 13000,
  });
  await expect(page.locator(".previous")).toContainText("+22,400.00");
  await expect(page.locator(".metric")).toHaveText("1.12×");
  await expect(page.locator(".turn")).toContainText(
    "246400.00 (hypothetical) → 201600.00 (hypothetical)",
  );
});

test("manual rapid stress and delayed curves cannot replace a newer selection", async ({
  page,
}) => {
  await manual(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let pending = false;
  await page.route("**/sensitivity", async (r) => {
    const response = await r.fetch();
    if (r.request().postDataJSON().overrides?.cash_flow === "179200.00") {
      pending = true;
      await gate;
    }
    await r.fulfill({ response }).catch(() => {});
  });
  await button(page, "−20%").click();
  await expect.poll(() => pending).toBeTruthy();
  await button(page, "+10%").click();
  await expect(page.locator(".point-info")).toContainText("1.12×");
  release();
  await page.waitForTimeout(350);
  await expect(page.locator(".point-info")).toContainText("1.12×");
  await button(page, "Original").click();
  await expect(page.locator(".metric")).toHaveText("1.02×");
  await button(page, "−10%").click();
  await expect(page.locator(".point-info")).toContainText("0.92×");
  await field(page, serviceLabel).fill("-7");
  await field(page, "Loan amount").fill("456 789,12");
  await field(page, "Company").selectOption("cedar");
  await expect(field(page, "Loan amount")).toHaveValue("456 789,12");
  await expect(page.locator(".chart")).toContainText("R6");
  await expect(page.locator(".context-line")).not.toContainText("Hypothetical");
});

test("draft refresh keeps edits, blocks stale sends and attaches only the new scenario", async ({
  page,
}) => {
  await wallet(page, "ok");
  await manual(page);
  await button(page, "How would a new loan affect DSCR?").click();
  const q = field(page, "Question");
  await expect(q).toHaveValue(/100,000 MAD/);
  await field(page, "Loan amount").fill("125000");
  await expect(button(page, "Send")).toBeDisabled();
  await button(page, "Refresh draft").click();
  await expect(q).toHaveValue(/125,000 MAD/);
  await q.fill("Please summarize this for my board.");
  await button(page, "−10%").click();
  await expect(q).toHaveValue("Please summarize this for my board.");
  await expect(button(page, "Send")).toBeDisabled();
  await q.press("Enter");
  expect(
    await page.evaluate(() => sessionStorage.getItem("wallet-tools")),
  ).toBeNull();
  page.once("dialog", (d) => d.dismiss());
  await button(page, "Refresh draft").click();
  await expect(q).toHaveValue("Please summarize this for my board.");
  await button(page, "Keep text only").click();
  await button(page, "Add loan details from form").click();
  page.once("dialog", (d) => d.dismiss());
  await button(page, "How would a new loan affect DSCR?").click();
  await expect(q).toHaveValue("Please summarize this for my board.");
  await button(page, "+10%").click();
  await button(page, "Refresh draft").click();
  await expect(q).toHaveValue("Please summarize this for my board.");
  await button(page, "Send").click();
  await expect(page.locator(".answer")).toContainText("Test commentary");
  const tools = await page.evaluate(() =>
    sessionStorage.getItem("wallet-tools"),
  );
  expect(tools).toContain("246400.00");
  expect(tools).not.toContain("201600.00");
  await expect(page.locator(".bubble")).toHaveText(
    "Please summarize this for my board.",
  );
});
test("large DSCR and undefined service remain legible in chart, comparison and report", async ({
  page,
}) => {
  await manual(page);
  await button(page, "Pin A").click();
  await field(page, flowLabel).fill("100000000");
  await field(page, serviceLabel).fill("0");
  await field(page, "Loan amount").fill("0");
  await expect(page.locator(".metric")).toHaveText("Not applicable");
  await expect(page.locator(".curve-empty")).toBeVisible();
  await expect(page.locator(".plot,.point-info")).toHaveCount(0);
  await field(page, "Loan amount").fill("0.01");
  await expect(page.locator(".point-info")).toContainText("≈5.00e10×");
  await expect(page.locator(".metric")).toHaveText("≈5.00e10×");
  await expect(page.locator(".comparison")).toContainText("≈5.00e10×");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await expect(page.locator(".results")).not.toContainText(
    /Infinity|NaN|undefined×/,
  );
  const download = page.waitForEvent("download");
  await button(page, "Export PDF").click();
  expect((await download).suggestedFilename()).toContain(
    "atlas-FY2025-AB-en.pdf",
  );
  await field(page, "Term").fill("0");
  await expect(button(page, "Export PDF")).toBeDisabled();
});
test("French switching preserves work, report and tour work on mobile without inference", async ({
  page,
}) => {
  await wallet(page, "ok");
  await manual(page);
  await button(page, "Pin A").click();
  await button(page, "−10%").click();
  await expect(page.locator(".metric")).toHaveText("0.92×");
  await field(page, "Question").fill("My own wording");
  await button(page, "Français").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.locator("h1")).toHaveText("Simulateur de prêt");
  await expect(page.locator(".chart")).toContainText(
    "Risque de remboursement élevé",
  );
  await expect(page.locator(".metric")).toHaveText("0,92×");
  await expect(field(page, "Question")).toHaveValue("My own wording");
  await expect(field(page, "Montant du prêt")).toHaveValue("100000");
  await expect(page.locator(".previous")).toContainText("−22 400,00");
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "Visite").click();
  for (let i = 1; i < 6; i++) {
    await expect(page.locator(".tour")).toContainText(i + " / 6");
    await expect(page.locator(".tour-focus")).toHaveCount(1);
    await button(page, "Suivant").click();
  }
  await button(page, "Retour").click();
  await button(page, "Suivant").click();
  await button(page, "Terminer").click();
  await expect(page.locator(".tour-focus")).toHaveCount(0);
  expect(
    await page.evaluate(() => sessionStorage.getItem("wallet-tools")),
  ).toBeNull();
  const dl = page.waitForEvent("download");
  await button(page, "Exporter en PDF").click();
  expect((await dl).suggestedFilename()).toContain("-AB-fr.pdf");
  await page.reload();
  await expect(page.locator("h1")).toHaveText("Simulateur de prêt");
  await expect(page.locator("table")).toBeVisible();
  await button(page, "English").click();
  await button(page, "Take a tour").click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".tour")).toHaveCount(0);
});

test("French passages retain snapshot references across language switches, methodology and MCP", async ({
  page,
}) => {
  await wallet(page, "liquidity");
  await manual(page);
  await button(page, "−10%").click();
  await expect(page.locator(".metric")).toHaveText("0.92×");
  await button(page, "Français").click();
  const inline = page.locator(".snapshot");
  await expect(inline).toContainText("Flux de trésorerie annuel disponible");
  await expect(inline).toContainText("224 000,00 MAD");
  await expect(inline).not.toContainText("201 600");
  await page.getByText("Extraits des sources", { exact: true }).click();
  const docs = page.locator(".results .sources");
  await expect(docs).toContainText("La première règle applicable prévaut");
  await expect(docs).toContainText("atlas-FY2025-fy25-v1 · flows");
  await expect(docs).not.toContainText(
    /Annual cash flow|Annual loan payment|First matching rule|For principal|Working capital/,
  );
  const method = page.locator(".method");
  await expect(method).toHaveAttribute(
    "href",
    "/api/docs/atlas/FY2025?lang=fr#coverage",
  );
  const opened = page.waitForEvent("popup");
  await method.click();
  const notes = await opened;
  await expect(notes.locator("html")).toHaveAttribute("lang", "fr");
  await expect(notes.locator("#coverage")).toContainText(
    "dénominateur est nul",
  );
  await expect(notes.locator("#annuity")).toContainText("À taux nul");
  await expect(notes.locator("#balance")).toContainText("900 000,00 MAD");
  await expect(notes.locator("#R5")).toContainText("négative ou nulle");
  await expect(notes.locator("section")).toHaveCount(12);
  await notes.close();
  await field(page, "Question").fill("Expliquez la trésorerie.");
  await button(page, "Envoyer").click();
  await expect(page.locator(".answer a")).toHaveAttribute(
    "href",
    "/api/docs/atlas/FY2025?lang=fr#treasury",
  );
  await page.locator(".turn summary").first().click();
  await expect(page.locator(".turn .sources")).toContainText(
    "Fonds de roulement",
  );
  await button(page, "English").click();
  await expect(inline).toContainText("224000.00 MAD");
  await expect(page.locator(".answer a")).toHaveAttribute(
    "href",
    "/api/docs/atlas/FY2025#treasury",
  );
});
test("French zero-service explanation restores the chart when a real payment returns", async ({
  page,
}) => {
  await manual(page);
  await field(page, serviceLabel).fill("0");
  await field(page, "Loan amount").fill("0");
  await expect(page.locator(".curve-empty")).toBeVisible();
  await button(page, "Français").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".metric")).toHaveText("Sans objet");
  await expect(page.locator(".curve-empty")).toContainText(
    "Aucun remboursement",
  );
  await expect(page.locator(".point-info,.plot")).toHaveCount(0);
  await field(page, "Montant du prêt").fill("100 000");
  await expect(page.locator(".metric")).toHaveText("11,20×");
  await expect(page.locator(".point-info")).toContainText("100 000 MAD");
  await field(page, "Montant du prêt").fill("0");
  await expect(page.locator(".curve-empty")).toBeVisible();
  await field(page, "Capital et intérêts annuels existants").fill("200000");
  await expect(page.locator(".metric")).toHaveText("1,12×");
  await expect(page.locator(".plot")).toBeVisible();
  await field(page, "Entreprise").selectOption("dune");
  await expect(page.locator(".source-warning").first()).toContainText("absent");
  await button(page, "Afficher les données manquantes").click();
  await expect(page.locator(".snapshot")).toContainText("donnée manquante");
});

// TensorPass guards delimit tool data with a per-run tag before sending to the wallet.
function providerResult(content: string) {
  const wrapped = content.match(
    /^<tool-result-([^>]+)>\s*([\s\S]+)\s*<\/tool-result-\1>$/,
  );
  expect(wrapped).not.toBeNull();
  return JSON.parse(wrapped![2]);
}

type WireLoan = {
  case_id: string;
  period: string;
  principal_mad: string;
  annual_rate_pct: string;
  term_years: number;
  overrides?: { cash_flow?: string; debt_service?: string };
};
function watchLoans(page: Page) {
  const requests: WireLoan[] = [];
  page.on("request", (request) => {
    if (!request.url().endsWith("/api/mcp") || !request.postData()) return;
    const rpc = request.postDataJSON();
    if (rpc.method === "tools/call" && rpc.params.name === "simulate_loan")
      requests.push(rpc.params.arguments);
  });
  return requests;
}
const atlasLoan = {
  case_id: "atlas",
  period: "FY2025",
  principal_mad: "100000",
  annual_rate_pct: "0",
  term_years: 5,
};

for (const french of [false, true]) {
  test(
    "simulated wallet · exact live Atlas rule change " + (french ? "FR" : "EN"),
    async ({ page }) => {
      await wallet(page, french ? "duplicate" : "stress");
      const calls = watchLoans(page);
      await manual(page);
      await button(page, "Pin A").click();
      await button(page, "−10%").click();
      await expect(page.locator(".metric")).toHaveText("0.92×");
      if (french) await button(page, "Français").click();
      await button(
        page,
        french
          ? "Pourquoi la règle a-t-elle changé ?"
          : "Why did my rule change?",
      ).click();
      await expect(field(page, "Question")).toHaveValue(
        french ? /Entre A .*201.600,00/ : /Compare A .*201,600.00/,
      );
      expect(calls).toEqual([]);
      await button(page, french ? "Envoyer" : "Send").click();
      await expect(page.locator(".paired .driver")).toBeVisible({
        timeout: 15000,
      });
      expect(calls).toHaveLength(2);
      expect(calls).toEqual(
        expect.arrayContaining([
          atlasLoan,
          { ...atlasLoan, overrides: { cash_flow: "201600.00" } },
        ]),
      );
      const tools = JSON.parse(
        (await page.evaluate(() => sessionStorage.getItem("wallet-tools")))!,
      );
      expect(
        tools.find((v: { name: string }) => v.name === "compare_scenarios")
          .inputSchema,
      ).toMatchObject({ properties: {}, additionalProperties: false });
      const returned = JSON.parse(
        (await page.evaluate(() =>
          sessionStorage.getItem("provider-results"),
        ))!,
      );
      expect(returned).toHaveLength(french ? 3 : 1);
      await expect(
        page.getByText(french ? "Appliquer ces valeurs" : "Apply chat inputs", {
          exact: true,
        }),
      ).toHaveCount(1);
      for (const message of returned) {
        const data = providerResult(message.content);
        expect(data.A).toMatchObject({
          inputs: atlasLoan,
          cash_flow: "224000.00",
          payment: "20000.00",
          projected: { dscr: "1.02", margin: "4000.00", rule: "R4" },
        });
        expect(data.B).toMatchObject({
          inputs: { ...atlasLoan, overrides: { cash_flow: "201600.00" } },
          company_assumptions: { provenance: { cash_flow: "hypothetical" } },
          cash_flow: "201600.00",
          payment: "20000.00",
          projected: { dscr: "0.92", margin: "-18400.00", rule: "R3" },
        });
      }
      await expect(page.locator(".paired")).toContainText(/R4R3/);
      await expect(
        page
          .locator(".turn > div > details")
          .filter({ hasText: "· B ·" })
          .first()
          .locator("pre")
          .first(),
      ).toContainText('"cash_flow": "201600.00"');
    },
  );
}
for (const change of ["debt", "both", "swap"] as const) {
  test("simulated wallet · bound A/B inputs · " + change, async ({ page }) => {
    await wallet(page, "stress");
    const calls = watchLoans(page);
    await manual(page);
    await button(page, "Pin A").click();
    const loan: WireLoan = {
      ...atlasLoan,
      overrides: { debt_service: "204000.01" },
    };
    await field(page, serviceLabel).fill("204000.01");
    if (change === "both") {
      loan.principal_mad = "100000.01";
      loan.annual_rate_pct = "0.00000001";
      loan.overrides!.cash_flow = "201600.01";
      await field(page, flowLabel).fill("201600.01");
      await field(page, "Annual rate").fill("0.00000001");
      await field(page, "Loan amount").fill("100000.01");
    }
    await field(page, "Loan amount").press("Enter");
    await expect(page.locator(".previous")).toContainText("204,000.01");
    if (change === "swap") {
      await button(page, "Swap A and B").click();
      await expect(page.locator(".metric")).toHaveText("1.02×");
    }
    await button(page, "Ask AI to compare scenarios").click();
    await button(page, "Send").click();
    await expect(page.locator(".paired")).toContainText(
      "Verified tool comparison",
      { timeout: 15000 },
    );
    expect(calls).toEqual(expect.arrayContaining([atlasLoan, loan]));
    const [{ content }] = JSON.parse(
      (await page.evaluate(() => sessionStorage.getItem("provider-results")))!,
    );
    const { A, B } = providerResult(content);
    expect([A.inputs, B.inputs]).toEqual(
      change === "swap" ? [loan, atlasLoan] : [atlasLoan, loan],
    );
  });
}
for (const mode of ["inject", "noTool", "mismatch"] as const) {
  test(
    "simulated wallet · incomplete pair hides unverified claims · " + mode,
    async ({ page }) => {
      await wallet(page, mode === "mismatch" ? "stress" : mode);
      const calls = watchLoans(page);
      await manual(page);
      await button(page, "Pin A").click();
      await button(page, "−10%").click();
      await expect(page.locator(".metric")).toHaveText("0.92×");
      if (mode === "mismatch")
        await page.route("**/api/mcp", async (route) => {
          const rpc = route.request().postDataJSON();
          if (!rpc?.params?.arguments?.overrides) return route.continue();
          // Reproduce a dropped override on the wire: server correctly returns another A.
          delete rpc.params.arguments.overrides;
          return route.continue({ postData: JSON.stringify(rpc) });
        });
      await button(page, "Why did my rule change?").click();
      await button(page, "Send").click();
      await expect(page.locator(".paired")).toContainText(
        "Missing result for B",
        { timeout: 15000 },
      );
      await expect(page.locator(".answer")).toHaveCount(0);
      if (mode === "mismatch") {
        await expect(page.locator(".turn")).toContainText("mismatch");
        const [{ content }] = JSON.parse(
          (await page.evaluate(() =>
            sessionStorage.getItem("provider-results"),
          ))!,
        );
        expect(providerResult(content).B).toEqual({ error: "mismatch" });
      } else expect(calls).toEqual([]);
    },
  );
}
test("simulated wallet · failed single MCP validation preserves sanitized nested diagnostics", async ({
  page,
}) => {
  await wallet(page, "invalid");
  await start(page);
  await field(page, "Question").fill("Explain coverage.");
  await button(page, "Send").click();
  const turn = page.locator(".turn");
  await expect(turn).toContainText("overrides.debt_service.value_error", {
    timeout: 15000,
  });
  await expect(turn).toContainText("overrides.extra_forbidden");
  await expect(turn).toContainText('"cash_flow": "201600"');
  await expect(turn).toContainText('"debt_service": null');
  await expect(turn).not.toContainText("secret-value");
  await expect(turn.locator(".official")).toHaveCount(0);
});
