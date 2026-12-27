# FinDecision AI

How much of a cash-flow decline can a borrower absorb? FinDecision AI lets analysts stress-test a loan, compare two scenarios and trace a change in risk to the numbers and policy rules behind it. The calculator and PDF reports work in English and French without an AI account.

**Synthetic data · Illustrative policy · For demonstration only.**

[Quick start](#quick-start) · [Live verification](#live-verification) · [Engineering evaluation](docs/evaluation.md) · [GitHub Actions](https://github.com/ILIASB1212/findecision-ai/actions/runs/52146179666)

## TensorPass integration

**Python calculates the figures. The connected AI explains them.** The [React chat](src/Chat.tsx) uses TensorPass AI Connect to let the user choose an account and ask a question. Editing assumptions and preparing a draft stay local. On **Send**, the selected provider receives the conversation, tool definitions and tool results.

For a comparison, the [browser tool](src/chatTools.ts) captures both approved scenarios. The model calls `compare_scenarios` with no arguments. The browser sends each scenario to the same read-only MCP `simulate_loan` tool and checks the returned inputs and cash-flow sources. If either result is missing or mismatched, the UI marks the comparison incomplete and withholds the AI explanation.

![Atlas Components loan simulator with a coverage curve, policy result and TensorPass chat](docs/simulator.png)

[Atlas stress test](docs/atlas-stress.png) · [Mobile editor](docs/atlas-mobile.png) · [French interface](docs/polish-fr.png) · [English report](output/pdf/FinDecision-Atlas-EN.pdf) · [French report](output/pdf/FinDecision-Atlas-FR.pdf)

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["React + TypeScript"]
    SDK["TensorPass AI Connect"]
    PDF["PDF export"]
    UI -->|Send question| SDK
    UI -->|Verified figures| PDF
  end
  SDK <-->|Conversation and tool results| AI["Selected AI account"]
  subgraph FastAPI
    REST["REST calculator"]
    MCP["Streamable HTTP MCP"]
    Checks["Session scope and input validation"]
    Engine["Decimal calculations and policy"]
    Evidence["Versioned financial evidence"]
    REST --> Checks
    MCP --> Checks
    Checks --> Engine
    Checks --> Evidence
  end
  UI <-->|Local scenarios| REST
  SDK <-->|Read-only calls| MCP
```

REST and MCP share one [financial engine](server/domain.py). It evaluates rules on unrounded values and reports the debt service coverage ratio (DSCR) as undefined when total payments are zero. The [MCP server](server/main.py) exposes four tools for snapshots, liquidity, loan simulation and evidence retrieval. Provider credentials stay out of FastAPI.

[Request sequence, formulas and policy rules](docs/architecture.md) · [Configuration](docs/architecture.md#configure-a-connection)

## Live verification

On **December 27, 2026**, an independent tester connected a real ChatGPT account through TensorPass and asked why the rule changed for Atlas Components FY2025. The loan stayed at **100,000 MAD, 0% interest, five years**. Only the hypothetical cash flow changed.

| Annual measure | A · Original | B · 10% lower cash flow |
| --- | ---: | ---: |
| Available cash flow | 224,000 MAD | 201,600 MAD |
| Total debt payments | 220,000 MAD | 220,000 MAD |
| Margin | +4,000 MAD | −18,400 MAD |
| Projected DSCR | 1.02× | 0.92× |
| Policy | R4 · Manual review | R3 · High repayment risk |

`compare_scenarios` succeeded. Both MCP `simulate_loan` calls completed. Scenario B included `{"overrides":{"cash_flow":"201600.00"}}`. ChatGPT correctly explained the **22,400 MAD decrease in annual margin** and cited the supporting evidence. The tester observed **9.9 seconds** for this single response.

[Repeat the live comparison](docs/demo.md#live-comparison-regression)

## Quick start

Install Python 3.12, [uv](https://docs.astral.sh/uv/), Node.js 24 and npm. Run these commands from the repository root.

```sh
uv venv --python 3.12
uv pip sync requirements.lock
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173/). The launcher starts Vite and FastAPI on ports 5173 and 8000. No `.env` file is required for local calculations. On Windows, use `npm.cmd` if PowerShell blocks `npm`.

**Try the example.** Select Atlas Components, enter the loan above and choose **Pin A**. Under **Edit company assumptions**, select **−10%**. Compare the two margins, then try **Find 1.00× break-even** or **Export PDF**.

**Optional AI chat.** Use an unlocked AI Wallet or copy [.env.example](.env.example) to `.env`, set the public `VITE_TENSORPASS_SITE_KEY` for your local origin and restart. Web sign-in returns to `/callback.html`. Choose **Connect AI**, select an account, review the attached scenarios and send **Why did my rule change?** Provider charges may apply. Keep credentials out of Git.

**Docker alternative.** Stop the local servers and run `docker compose up --build` to serve the app at the same address.

## Evaluation summary

| Check | Result |
| --- | --- |
| Python | 67 tests passed |
| Chromium | 46 tests passed using a simulated wallet for AI interactions, the real TensorPass SDK and local MCP server |
| Hosted CI | [GitHub Actions run 52146179666](https://github.com/ILIASB1212/findecision-ai/actions/runs/52146179666) passed |
| Retrieval | BM25 and hybrid retrieval each scored 14/14 Recall@3 on the small authored dataset. Hybrid retrieval showed no measurable improvement on this set. |
| PDF inspection | 10 exports across English and French, 20 pages reviewed |

See the [evaluation report](docs/evaluation.md) for test coverage, the comparison fix and [reproduction commands](docs/evaluation.md#reproduce-the-checks).

## Limitations

- The three synthetic cases and illustrative policy support demonstrations only. The app does not assess real borrowers or issue credit decisions.
- The independent live check covered one ChatGPT response. No cross-provider comparison was performed. Verify AI commentary against the tool results and citations.
- The single-process demo session lacks production identity and distributed access controls. Use synthetic inputs only.
