# Evaluation · 27 December 2026

Synthetic data · Illustrative policy · For demonstration only.

## Local results

| Check | Observed result |
| --- | --- |
| Python domain, API, retrieval, operations | 67 passed |
| Official MCP Python client over loopback HTTP | Initialized, listed four tools, called all four and matched REST output |
| Same HTTP test through Vite on port 5173 | Passed with the exact /api/mcp path |
| Playwright on Chromium | 46 passed, simulated provider only |
| BM25 Recall@3 | 14/14 (100%) |
| BM25 + local LSA + reciprocal rank fusion Recall@3 | 14/14 (100%) |
| Unsupported question and untrusted note | No result for an unrelated question. Reading the instruction-bearing note left tools and calculations unchanged |
| Ruff, mypy, ESLint, TypeScript | Passed |
| Vite production build | Passed. The largest JS chunk was about 1,155 kB before gzip, 351 kB after gzip. Vite warned about chunk size |
| Production preview | Reference amount and R1 deep link checked. Both Atlas comparison replays passed on the production bundle with a simulated wallet |
| Responsive layout | Checked widths 1920, 1440, 1024, 768, 390 and 320. Inspected [desktop](1440.png) and [mobile](390.png) screenshots |
| Privacy | Vite denied direct access to .env. No private key or token values found in the built files |
| Compose | Configuration validated. Docker engine unavailable, containers not started |

The bilingual set in tests/test_retrieval.py has one expected section for each question. Recall@3 counts queries whose first three results include that ID. These are authored regression cases for the small corpus. They do not measure general financial research quality.

The backend accepted no model or policy selector. The same authorized inputs returned the same results for different caller identifiers and both transports. Tests covered threshold rounding, missing facts, negative equity, zero service, zero interest, validation errors and access before cache lookup. A cache double exercised hits, corrupted values, changed scopes and outages. A loopback receiver decoded OTLP protobuf from Logfire and JSON from LangSmith with dummy keys. Checks covered nested spans, info, warning and error levels, tool runs, browser timing and redaction. A hosted delivery attempt in the restricted environment encountered Windows socket error 10013. Hosted receipt and live Redis remain unverified.

## Final quality checks

- The zero-service regression reproduces Atlas at 0% with five annual payments, zero principal and no existing service. DSCR is undefined under R1. The calculator and PDF show an explanation without selecting a hypothetical one-cent loan. The largest qualifying positive principal is 1,120,000.00 MAD. Entering 100,000 MAD restores the curve at 11.20×.
- Tests compare source amounts, annuity constants and policy thresholds across both languages for all four fixtures. Only three are accessible. French source links keep the original section and version. The French methodology page, chat citations, calculator and report were checked.
- Ten production-preview PDFs were downloaded, five in each language. Poppler rendered the pages and pypdf checked A4 dimensions, two-page pagination, original document IDs, policy version, demo notice on both pages and financial values. No curve appears for a missing flow or zero total payment.

| Export case | Verified result |
| --- | --- |
| Atlas reference | 118,698.20 MAD annual payment, 318,698.20 MAD total, 0.70× projected coverage |
| [Atlas A/B in English](../output/pdf/FinDecision-Atlas-EN.pdf) and [French](../output/pdf/FinDecision-Atlas-FR.pdf) | 1.02× to 0.92×, R4 to R3, −22,400.00 MAD change in margin |
| Cedar boundary | 204,000.00 MAD displayed for both payments, with distinct >1.25× and <1.25× labels |
| Dune | Missing original cash flow, R1, calculable 20,000.00 MAD payment |
| Atlas zero service | R1 and undefined DSCR, separate positive break-even amount |

## Production polish checks

- Chromium exercised draft refresh after changes to principal and company assumptions, cancelled replacement of user edits, disabled stale submission by Enter, attachment-only refresh and single-scenario delivery through the simulation tool description. The simulated wallet observed the current amount. Generated questions and visible chat text contained no tool syntax.
- Browser tests covered undefined service, a 50 billion times ratio at one cent of principal, break-even previews, pinned comparison, PDF downloads, language persistence, and keyboard and mobile tour controls. The French production preview had no page overflow at 320, 390, 768, 1024 and 1440 px. The mobile walkthrough was adjusted to keep the cash-flow controls and the question composer clear of its guide. See the [French split view](polish-fr.png).
- The local build loads the PDF module only when exporting. Its additional chunk measured about 437 kB before gzip, 181 kB after gzip. The package cache supplied the pinned library and its dependencies. An isolated offline npm ci dry run accepted the updated lock. No new server, external report service or model account was used.

## Manual scenario regression results

The Atlas loan at 100,000 MAD, 0% and five years adds 20,000.00 MAD annually. Pinning original cash flow of 224,000.00 and reducing B by 10% to 201,600.00 moved projected coverage from 1.02× to 0.92× and the policy from R4 to R3. Margin moved from +4,000.00 to −18,400.00 MAD. The largest qualifying principal fell from 120,000.00 to 8,000.00 MAD. Repeating the shortcut preserved the same B. The [desktop comparison](atlas-stress.png) and [390 px editor](atlas-mobile.png) show these inputs.

The browser tests covered localized entry, validation, cash flow and debt resets, same-loan comparisons, swapping and restoring, a delayed chart and a delayed MCP response, original evidence, company switching and offline Dune recovery. A mobile test caught a focus-dependent change in chat height that moved the missing-input button during a tap. The fix keeps the height independent of focus. Chromium verified the cash flow field receives focus and clearing its hypothetical value restores R1.

Cedar at 6.5% for eight years showed payments of 204,000.00 MAD at both 1,242,105.19 and 1,242,105.20 MAD. The unrounded DSCR moved from above 1.25× to below it, changing R6 to R4. Other checks covered equality, an infeasible crossing, the maximum principal, zero debt service and negative cash flow. The production preview also rendered a 100,000,000 MAD cash flow with 0.01 MAD existing service at 390 px and reset to the original scenario.

Ran `python -m pytest -q`, the HTTP test with `DEMO_TEST_ORIGIN=http://127.0.0.1:5173`, `ruff check server tests`, `mypy server`, `npm run typecheck`, `npm run lint`, `npm run build` and `npm run test:e2e -- --reporter=list --timeout=35000`. Tests used the existing prepared dependencies. Remote telemetry was disabled for the test server. No live inference, external uploads or publishing were performed.

## Interactive regression results

The original browser flow showed the same 1.00× label at 120,000 MAD and 120,001 MAD. The simulation engine already chose the correct rules. These Atlas FY2025 results use five annual payments.

| Principal MAD | Annual rate | Payment MAD | Total service MAD | Annual margin MAD | Coverage | Rule |
| --- | --- | --- | --- | --- | --- | --- |
| 500,000 | 6% | 118,698.20 | 318,698.20 | −94,698.20 | 0.70× | R3 |
| 100,000 | 0% | 20,000.00 | 220,000.00 | +4,000.00 | 1.02× | R4 |
| 120,000 | 0% | 24,000.00 | 224,000.00 | 0.00 | 1.00× | R4 |
| 120,001 | 0% | 24,000.20 | 224,000.20 | −0.20 | <1.00× | R3 |

The adjacent-cent tests cover positive and negative 0.002 MAD annual margins. Cedar's 1.25× limit is 1,020,000 MAD at 0% for five years. Dune retains its payment and missing-flow evidence. The browser suite checks controls, stale responses with transport cancellation deliberately ignored, reset during requests, rapid edits, failure recovery, chart reuse and keyboard selection. The bounded-request test counted eight simulations, two series requests and zero provider calls across all edits and chart selections.

[Desktop comparison](comparison.png) and [phone chat](phone-comparison.png) use a simulated wallet with genuine MCP responses. The screenshots predate the comparison fix. The regression now delays A until B returns and separately checks missing A on transport failure. Phone checks used Chromium at 390 px with a reduced viewport to approximate the open keyboard. The production preview also received an emulated touchscreen tap. No physical phone or paid inference was used.

## Atlas comparison incident · 27 December 2026

The reported connected ChatGPT run showed one success and two failures. No original raw RPC payload or validation detail was retained. The former activity view removed nested arguments and restored them only from successful outputs. Its three identical displays cannot establish what the second and third requests sent. The previous wallet fixture supplied a correctly structured B itself, masking the dependency on model argument generation.

The old path copied both requests into a description and delegated reconstruction to the model. The SDK forwards tool arguments without filling missing assumptions. A missing override is valid snapshot input and returns R4 again. In contrast, replaying valid cash flow with an explicit null debt payment returns 422 (`overrides.debt_service.value_error`). The former schema advertised null for this field. Numeric cash flow returns `overrides.cash_flow.string_type` and a stringified object returns `overrides.model_type`. These are demonstrated failure modes, not a reconstruction of the original private request. Discovery now advertises optional decimal strings for both flow fields. Omit unchanged fields.

Regression coverage inspects the submitted network payloads and the guarded result delivered to a simulated wallet. It includes English, French, duplicate calls, reverse completion order, missing results, cross-case injection, deliberately stripped overrides, swapping, exact cents, changed debt service, and simultaneous edits. The Atlas rule-change cases also passed against the production preview in both languages using the simulated wallet. One Playwright worker exited during an intermediate suite run. The affected reverse-order test and the missing-result test both passed twice in isolation. The final full run passed all 46 tests in 2.2 minutes. The independent [live verification](demo.md#live-comparison-regression) remains outstanding. No real provider was called during this fix.

## TensorPass boundary

The [official source](https://github.com/tensorpass/aiconnect/tree/841f7a6100c72c461f9514d595bab7363bd655b0) was version 0.1.27. The implementation uses one client, provider, picker, useAiConnect, useAiChat, guard policy, the per-turn tool records and McpToolSource. The SDK returns JSON text when MCP text mirrors structured content. The browser test verified that a simulated account received the real Python payment in the next SDK request and that the tool result appeared in its own turn. A second test verified the French liquidity path. Additional checks verified the 50,000 MAD, 4%, two-year scenario draft, sending only on explicit submission, formatting and focus mode. Tests also covered missing wallet, session renewal, local responses, provider failure, timeout, empty or filtered replies, event redaction, stop, reset, editable assumptions, citation filtering, sensitive inputs and no verified result for commentary alone.

**No live TensorPass sign-in, account inference or cross-provider comparison was performed.** The public key was set for the browser tests. Browser tests supplied a test-only window.aiwallet and blocked external traffic. They verify SDK integration, transport and display, without evaluating a model's writing or tool selection. See [the live checklist](demo.md).

## Reproduction and limitations

The [README](../README.md#verification) lists the checks. Run the HTTP test both in-process and through the Vite proxy. The browser tests block external traffic and use a simulated wallet for provider interactions. The SDK and the local MCP server execute real tool requests.

The validation environment used Python 3.12, Node 24, TypeScript, Chromium and installed dependencies from local caches. TensorPass 0.1.27 was compiled from upstream source. The offline MCP browser client used the SDK’s AJV validator, and the unused file-attachment path was disabled. The app imports the standard package entry points. The updated npm lock passed an isolated offline dry run. A clean registry installation, hosted CI, physical phones, live model inference, live Redis and remote tracing dashboards were not verified.
