# FinDecision AI

**Explore how a loan changes a company’s ability to repay debt.** Change the principal, interest rate, term or annual cash flow. Compare two scenarios, inspect the policy behind each result and export a report in English or French.

Synthetic data · Illustrative policy · For demonstration only.

[Quick start](#quick-start) · [Architecture](#architecture) · [TensorPass](#tensorpass-integration) · [Evaluation](docs/evaluation.md) · [English PDF](output/pdf/FinDecision-Atlas-EN.pdf) · [French PDF](output/pdf/FinDecision-Atlas-FR.pdf)

![FinDecision loan simulator for Atlas Components, with a local DSCR curve and the TensorPass chat panel](docs/simulator.png)

## Try a cash-flow stress test

The local simulator works without an AI account. Select **Atlas Components**, set the loan to **100,000 MAD** at **0%** over **five years**, then **Pin A**. Open **Edit company assumptions** and choose **−10%**. The shortcut always uses the original cash flow.

| Annual figures, FY2025 | A · Original | B · Stress test | B − A |
| --- | ---: | ---: | ---: |
| Cash available for debt service | 224,000 MAD | 201,600 MAD | −22,400 MAD |
| Existing payments | 200,000 MAD | 200,000 MAD | 0 MAD |
| New payment | 20,000 MAD | 20,000 MAD | 0 MAD |
| Annual margin | +4,000 MAD | −18,400 MAD | −22,400 MAD |
| Projected debt service coverage ratio (DSCR) | 1.02× | 0.92× | −0.10× |
| Matched rule | R4 · Manual review | R3 · High repayment risk | — |

Open **Find 1.00× break-even** to see how the maximum qualifying principal falls from 120,000 MAD to 8,000 MAD. **Export PDF** includes both scenarios when A is pinned. **FR** switches the interface, methodology, evidence and report language while preserving your inputs.

[Guided demo](docs/demo.md) · [French desktop](docs/polish-fr.png) · [Mobile editor](docs/atlas-mobile.png) · [Full comparison](docs/atlas-stress.png) · [Simulated AI conversation](docs/comparison.png)

## Quick start

Install Python 3.12, [uv](https://docs.astral.sh/uv/), Node.js 24 and npm. Run these commands from the repository root.

```sh
uv venv --python 3.12
uv pip sync requirements.lock
npm ci
npm run dev
```

Open [FinDecision on localhost](http://127.0.0.1:5173/). The launcher starts Vite and a single Uvicorn process on port 8000. Use the same hostname throughout the session. Stop both processes with Ctrl+C. Windows PowerShell users can substitute `npm.cmd` for `npm`.

No environment file is required for the calculator, local evidence or PDF downloads. For optional integrations, copy [.env.example](.env.example) to a new `.env` and restart the app. Never commit local credentials.

**Docker alternative.** Stop the development servers and run `docker compose up --build`. Nginx serves the built app at the same URL and proxies the API. Redis runs inside the Compose network. Remote telemetry is off in this configuration.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["React + TypeScript"]
    SDK["TensorPass AI Connect"]
    PDF["Local PDF export"]
    UI -->|Verified snapshot| PDF
    UI -->|Explicit send| SDK
  end
  SDK <-->|Conversation and tool outputs| AI["User-selected AI account"]
  subgraph Local["FastAPI"]
    REST["REST tools and sensitivity"]
    MCP["Streamable HTTP MCP"]
    Service["Session scope and input validation"]
    Engine["Decimal engine and policy"]
    Evidence["Versioned evidence and retrieval"]
    REST --> Service
    MCP --> Service
    Service --> Engine
    Service --> Evidence
  end
  UI <-->|Local calculation| REST
  SDK <-->|Read-only tool calls| MCP
  Service -.-> Cache["Optional Redis"]
  Service -.-> Logs["Logfire and LangSmith"]
```

Both transports use the same [financial engine](server/domain.py). It computes fixed-rate annual payments, annual margin and coverage with 50-digit Decimal precision. Policy uses unrounded values. The interface rounds half up to two places and marks values just above or below a threshold. A missing cash flow and a zero denominator both prevent a coverage decision, with separate explanations. Historical treasury stays fixed.

The [operating guide](docs/architecture.md) includes the request sequence, formulas, policy table, environment variables, input limits and tracing details.

## TensorPass integration

1. For browser sign-in, set the public `VITE_TENSORPASS_SITE_KEY` for your local origin. The callback is `/callback.html`. An installed, unlocked AI Wallet can also connect. See the [React quickstart](https://tensorpass.app/docs/quickstart/react).
2. Select **Connect AI** and choose the account. Preparing a draft or editing a slider does not call a model. Review the attached scenarios, then press **Send** or Enter. Your provider may charge for inference.
3. Inspect the returned figures and linked evidence. A change to attached assumptions marks the draft stale. Refresh it or keep the text alone. Applying a different scenario from chat requires an explicit action after reviewing the changes.

[The browser client](src/main.tsx) uses `AiConnectProvider` and [the chat module](src/Chat.tsx) uses `useAiChat` with a scoped `McpToolSource`. The selected provider receives the conversation, tool definitions, attached scenario inputs and tool results. FastAPI handles local calculations and tool arguments. It has no model gateway or provider credentials.

| Read-only MCP tool | Purpose |
| --- | --- |
| `get_financial_snapshot` | Retrieve the permitted company and fiscal year |
| `analyze_liquidity` | Reconcile working capital, funding needs and net treasury |
| `simulate_loan` | Calculate annual payments, coverage, margin and matched rules |
| `search_evidence` | Retrieve scoped passages with stable citations |

For an attached A/B comparison, [the browser wrapper](src/chatTools.ts) exposes `compare_scenarios` to TensorPass. It accepts no financial arguments and calls the existing `simulate_loan` tool for each submitted scenario. See the [live verification steps](docs/demo.md#live-comparison-regression).

The SDK uses `/api/mcp`. Equivalent REST tools are available at `/api/tools/{name}`. The server checks the demo session before reading case data or cache entries. French methodology links add `?lang=fr` and retain the original document IDs, versions and section anchors.

## Verification

Activate the virtual environment with `source .venv/bin/activate` on macOS or Linux, or `.\.venv\Scripts\Activate.ps1` in PowerShell. Then run the following from the repository root.

```sh
python -m pytest -q
ruff check server tests
python -m mypy server --follow-imports=silent --ignore-missing-imports
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright starts the development server if needed. The browser tests isolate external traffic and use a simulated wallet with the real local MCP service. To test the proxy separately, start the app, set `DEMO_TEST_ORIGIN` to `http://127.0.0.1:5173` and run `python -m pytest -q tests/test_api.py`.

| Local check | Result |
| --- | --- |
| Python tests | 67 passed |
| Chromium tests | 46 passed |
| Retrieval Recall@3 | 14/14 for each of the two modes on the authored question set |
| PDF inspection | 10 bilingual exports, 20 pages |
| Type checks, lint and production build | Passed with a bundle-size advisory |

See [evaluation results](docs/evaluation.md) for the exact scope, [CI workflow](.github/workflows/checks.yml) for automated checks and [live checklist](docs/demo.md#optional-live-tensorpass-checklist) for opt-in account testing.

## Scope and limitations

- Only three synthetic FY2025 cases are available. No file uploads, real statements, credit approvals or lending recommendations are supported.
- A single-process demo session restricts case access. Real customer authentication, distributed rate limiting and production deployment controls are outside this demo.
- AI commentary can be wrong. Check the verified tool figures and sources. The tests did not use a live AI account or compare providers.
- Use synthetic information only. Optional Logfire and LangSmith exporters record operational metadata. Remote delivery, live Redis and container startup were not verified in this pass.
