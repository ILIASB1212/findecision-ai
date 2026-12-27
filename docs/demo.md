# FinDecision in 60 seconds

Synthetic data · Illustrative policy · For demonstration only.

Start with Atlas Components and FY2025. If you intend to send a question, use your own authorized TensorPass connection. The steps through preparing a question work without spending model quota. Provider latency is additional.

1. **0–10 seconds** — Look at the initial annual shortfall of 94,698.20 MAD. Change the annual rate to 0% and keep five years. The live calculation updates after a short pause.
2. **10–20 seconds** — Hover over the curve or focus it and use the arrows. Select **Find 1.00× break-even** and **Use this amount**. The principal becomes 120,000 MAD, the payment becomes 24,000 MAD, and debt service exactly matches cash flow at 224,000 MAD. Coverage is exactly 1.00× and R4 applies.
3. **20–35 seconds** — Select **Pin A**. Focus the amount slider and press Right once, or enter 120,001 MAD. B adds 0.20 MAD per year. The margin turns negative and the unrounded coverage falls below 1.00×. The rule changes to R3.
4. **35–45 seconds** — Compare the B − A column. Swap the scenarios twice to see the differences reverse while the no-loan baseline stays fixed.
5. **45–60 seconds** — With an authorized account, select **Ask AI to compare scenarios**. Check both sets of inputs in the editable draft. Only press **Send** if you intend to make a provider request. Once the response arrives, open the two tool records and compare the verified figures with the model's explanation. If offline, review the same figures in the calculator and open **View policy**.

## Stress the same Atlas loan

1. Start on Atlas FY2025. Set 100,000 MAD at 0% for five years. The new payment is 20,000 MAD and existing payments are 200,000 MAD. With original cash flow of 224,000 MAD the annual surplus is 4,000 MAD and coverage is 1.02× under R4.
2. Select **Pin A**, then **Edit company assumptions** and **−10%**. B uses 201,600 MAD. Coverage falls to 0.92× under R3, leaving an 18,400 MAD shortfall. The annual margin changes by −22,400 MAD. Selecting **−10%** again leaves B unchanged.
3. Choose **Find 1.00× break-even**. B supports 8,000 MAD at those terms. Use **Swap A and B** to reverse the comparison and **Restore A** to copy the pinned values. **Reset assumptions** keeps the loan and conversation.

See the [Atlas comparison screenshot](atlas-stress.png).

## Guided walkthrough and export

- Select **Take a tour** to highlight the live controls. Complete the Atlas stress test above, then try **Export PDF**.
- Prepare a question, type a sentence of your own and change the interest rate. Check the warning. Choose **Refresh draft** and decline replacement to keep your edit. **Keep text only** removes the attachment. With a connected account you can attach current inputs to your own wording.
- Select **FR**. Confirm the pinned comparison stays in place, download the French report with **Exporter en PDF**, and select **EN** to switch back. The original amounts, source IDs and versions stay fixed as the passages and methodology switch languages.

## Optional live TensorPass checklist

Only perform this with your own authorized account. Your selected provider may bill you for requests.

1. Set the public site key locally and restart Vite. Use a browser with an unlocked wallet or a supported web sign-in. Check the picker and the same-origin callback page for a web sign-in.
2. Select Atlas, connect and confirm the provider name. Edit the first starter and send it. Expand the `simulate_loan` activity. Compare its numeric strings, R4 and R3 with the calculator. Check that its citations open local sections.
3. Ask “Pourquoi la trésorerie nette est-elle négative malgré un fonds de roulement positif ?” Check that the answer is in French and uses `analyze_liquidity`. Ask for a supporting excerpt to exercise `search_evidence`.
4. Change the proposed amount in the question. Verify that accepting the new inputs is explicit. Stop a response, switch case and confirm no prior answer is displayed. Disconnect.
5. If another provider is available, repeat with identical tool arguments, fiscal year, snapshot and policy. Record the provider names and confirmed results separately. Do not save account IDs, keys, credentials or conversation text.

### Live comparison regression

1. Run `npm run dev` with the local public site key configured. Open the registered local origin in a connected browser, refresh and start a fresh conversation. Confirm the ChatGPT account is selected.
2. On Atlas Components FY2025 enter **100000 MAD**, **0%**, **5 years**. Run, check R4, then **Pin A**. Under **Edit company assumptions**, choose **−10%**. Check that only B changes.
3. Select **Why did my rule change?**, expand the attachment and check both scenarios. Send once. The model should call `compare_scenarios` with no arguments. Expand both activity rows to inspect the resolved `simulate_loan` inputs. In the browser Network panel, filter for `/api/mcp` and inspect the two `tools/call` payloads. Ignore discovery and initialization.
4. Both requests must have the active case, FY2025, principal `"100000"`, rate `"0"` and term `5`. A omits overrides. Only B includes `"overrides":{"cash_flow":"201600.00"}`. Compare both returned results, the verified table and the explanation.

| Projected measure | A | B |
| --- | ---: | ---: |
| Cash flow (MAD) | 224,000.00 snapshot | 201,600.00 hypothetical |
| New annual payment (MAD) | 20,000.00 | 20,000.00 |
| Total annual service (MAD) | 220,000.00 | 220,000.00 |
| DSCR | 1.02× | 0.92× |
| Margin (MAD) | +4,000.00 | −18,400.00 |
| Rule | R4 | R3 |

The explanation should attribute the 22,400 MAD drop in annual margin to the hypothetical cash-flow reduction. Repeat with a fresh chat in French and **Pourquoi la règle a-t-elle changé ?**. For a failure record only the side, tool, status and sanitized issue code. Do not share network archives, cookies, account details, or raw chat logs. If the provider skips the comparison, the UI should show an incomplete result without an inferred verdict. Record that as a failed live check.
