# FinDecision AI

Synthetic data · Illustrative policy · For demonstration only.

Compare a fixed-rate loan with an existing repayment schedule. The first view is a working simulator. No model, uploaded statement or provider credential is needed to verify Atlas Components.

[Desktop screenshot](docs/1440.png) · [Mobile screenshot](docs/390.png) · [Evaluation](docs/evaluation.md) · [Architecture plan](explain.md) · [Demo and live checklist](docs/demo.md)

## Clean start

Use Python 3.12, Node 24, npm and uv. From a clean checkout with registry access, run the following in PowerShell. The existing local workspace has already been prepared. Do not overwrite an existing .env.

```powershell
uv venv --python 3.12
uv pip sync requirements.lock
npm.cmd ci
npm.cmd run dev
```

On macOS or Linux use `npm` in place of `npm.cmd`. Open [the workspace](http://127.0.0.1:5173/). The launcher starts one Uvicorn process at 127.0.0.1:8000 and Vite on port 5173. Keep the same hostname while using the demo. Ctrl+C stops the launcher. To relaunch the prepared Windows workspace use `npm.cmd run dev` alone. The local offline setup and its differences from a fresh install are described in the evaluation.

For a container run, stop the local servers first and use `docker compose up --build`. Compose builds the static site and an isolated API with Redis. Only Nginx on 127.0.0.1:5173 is exposed. Docker builds exclude .env. The public site key is the sole build argument. Remote telemetry stays off in Compose.

## Configure a connection

Start from .env.example if you need a new .env. Leave empty values blank unless you have credentials. Only the public site key belongs in Vite. Restart the servers after editing.

| Variable | Purpose |
| --- | --- |
| VITE_TENSORPASS_SITE_KEY | Public site key. Use an existing key for TensorPass web sign-in. Leave blank for the calculator. |
| LOGFIRE_CONSOLE | Local Logfire output defaults to true. Set false to keep only JSON audit events in the terminal. |
| LOGFIRE_TOKEN | Optional backend Logfire write token. |
| LANGSMITH_API_KEY, LANGSMITH_PROJECT | Optional backend LangSmith key and project. The project defaults to findecision. |
| LANGSMITH_ENDPOINT | Optional LangSmith API endpoint for your region. |
| ENABLE_REMOTE_TELEMETRY | Defaults to false. Set true to enable configured remote exporters. |
| LANGSMITH_TRACING | Also set true to enable LangSmith. |
| REDIS_URL, CACHE_TTL_SECONDS | Optional Redis URL and lifetime in seconds, capped at 43200. Zero disables caching. |
| EMBEDDINGS | Defaults to true. Set false to use BM25 alone. |

Follow the [React quickstart](https://tensorpass.app/docs/quickstart/react) for your public key. Open **Connect AI**, read the data notice, then choose an account through the official picker. An installed AI Wallet can connect without a site key. For supported web sign-ins the return page is `/callback.html` on this origin. The SDK can recognize an account previously connected to this site. Free-answer fallback is disabled. The visitor chooses the account and sends each message. The site never reads an OpenAI, OpenRouter or other provider API key from .env for inference.

**Local calculator** sends only the case, period and loan assumptions to the same-origin Python API. **TensorPass chat** sends the conversation and tool outputs to the selected provider via the SDK. Chat history is managed by the SDK in the browser tab. The UI clears the active conversation on mount and case change. **Reset** restores the default calculator inputs independently. **Clear chat** asks for confirmation before discarding a conversation. File and voice inputs are absent. Identifier detection is heuristic. Never enter private financial information.

## Interactive scenarios

Type an exact amount, annual percentage and term or use the sliders. The principal slider switches between 1 million and 10 million MAD. Its arrow keys move by 1 MAD, or 1,000 MAD with Shift. Use the text input for exact cents. A pause of 300 ms or a completed drag updates the local calculation. Enter and **Run scenario** flush immediately. Invalid edits or a failed refresh leave the last calculation explicitly marked historical. Editing does not contact a model.

**Edit company assumptions** changes annual cash flow available for debt service and existing annual principal plus interest for the selected scenario. The percentage buttons always start from the original cash flow. Enter an absolute amount such as 224 000,50 for a custom test. Use the reset arrow on either field to restore its source or **Reset assumptions** to restore both while keeping the loan, pin and conversation. On Dune, **Show missing inputs** opens the original evidence and focuses the missing cash flow. Providing a hypothetical amount leaves the original fact missing.

**Original** shows the FY2025 snapshot. **Baseline** applies any company assumptions before adding the new loan. **Projected** includes the loan. **Pin A** saves verified loan terms and company assumptions while **B** follows the form. **Swap A and B** switches those roles, **Restore A** copies A into B and **Remove pin** releases A. Comparisons show B minus A. Rate differences use percentage points. Form reset keeps the pin. Company changes preserve the last valid loan assumptions and start a fresh case with no previous results, pins, messages or evidence.

REST, MCP and sensitivity use the same optional `overrides` object. For example, add `"overrides":{"cash_flow":"201600.00","debt_service":"204000.25"}` to a simulation. Use plain decimal strings in MAD with up to two places. Cash flow may range from −100,000,000 to 100,000,000 and existing payments from 0 to 100,000,000. Omit either field to use the original value. Zero is explicit. The server rejects null fields, unknown fields and out-of-range amounts. The simulation returns `company_assumptions` with original and effective amounts and field provenance, plus `original_baseline`, `current` and `projected`. Source passages always describe the original company and demo policy.

When total service is zero, coverage is undefined and R1 applies. For zero existing payments, the curve and solver start at the first positive cent. If cash flow already falls short of existing payments, no nonnegative additional loan restores 1.00×. Equal positive amounts can support exactly zero new principal. An application limit of 10,000,000 MAD caps the search.

Annual margin is available annual cash flow less total annual debt service. Historical net treasury is a separate balance sheet measure. The calculator, comparisons and verified chat figures use unrounded Decimal values for threshold qualifiers and signed differences. A displayed 1.00× is exact when evaluating the 1.00× boundary. A value just below it reads <1.00×, even if the ordinary rounded figure is 1.00. The same convention applies at 1.25×. Missing flows never become zero.

The same-origin **POST /api/sensitivity** accepts the validated loan inputs. After case authorization it computes up to 67 exact samples in one bounded request. A binary search over principal cents checks both the largest qualifying amount and the next cent using the same Decimal simulator. The range, rate, term, optional company overrides, scope, case, year, snapshot and policy identify server cache entries. The browser reuses up to six in-range series for the active case. The line connects samples for orientation. Hover or arrow keys preview a sample, and clicking or pressing Enter loads it through the exact single-scenario API. **Find 1.00× break-even** exposes the limit and **Use this amount** applies it. No threshold constitutes credit approval.

See the [60-second walkthrough](docs/demo.md), [desktop](docs/1440.png), [phone](docs/390.png) and [comparison with a simulated account](docs/comparison.png).

## Ask about your own scenario

Change the loan amount, rate or term and run the calculator. **Ask AI to compare scenarios** drafts a question containing the pinned and live inputs, or the previous and current verified inputs when unpinned. For a custom question, type it and use **Add loan details from form** to insert the current inputs. The inserted text stays editable. Press **Send** to share it with the selected account.

The two-scenario card matches returned case, period and normalized loan and company inputs within the submitted turn, regardless of completion order. A failed or unmatched scenario remains missing. **Apply chat inputs** explicitly loads the displayed assumptions and leaves pinned A alone. The chat shows actual tool activity and elapsed time while waiting for a guarded answer. Read the AI commentary first, then inspect the verified figures and expandable tool calls. Follow-up suggestions depend on the last analysis. Use **Expand chat** for long answers and Escape to restore the calculator.

## If a question has no reply

- When the badge says **Offline**, **Connect to send** opens the account picker. Choose a supported account, return to the draft and press **Send**. Connecting alone never sends a question. The public site key identifies the site. Inference still requires the chosen account.
- To get figures without an account, use **Check DSCR** or **Explain treasury**. These run the selected case locally and ignore the chat draft.
- Empty or failed answers preserve the question for editing. A 60-second timeout stops a pending turn. The app retries an expired local tool session once. It never retries a provider request automatically.

## Check tracing

Run a scenario, then open [API health](http://127.0.0.1:5173/api/health). Each exporter starts as `off` or `configured`. An acknowledged write reports `accepted`. A detected setup or export failure reports `error`. Logfire can stay `configured` when there is no HTTP response. Check the terminal for connection warnings. These indicators describe local observations and cannot verify dashboard indexing.

Logfire uses service **findecision**. Look for **HTTP tools** or **HTTP mcp**, the nested **Financial tool** span and the completion event. Invalid tool arguments produce warnings, as do expired sessions and cache outages. An unavailable exporter never changes the calculation.

LangSmith writes completed tool runs such as `simulate_loan` to `LANGSMITH_PROJECT`. A separate `browser_chat` chain records the browser-reported outcome and elapsed time. It has no access to the selected provider's internal model trace. The browser posts only those two fields to `/api/events/chat`. Runs omit prompts, model replies and financial values. Export uses a bounded queue. Failed or dropped exports produce a local warning.

Run `python -m pytest -q tests/test_telemetry.py` in the project environment to check both SDKs using dummy credentials and a loopback receiver.

## How it works

```mermaid
sequenceDiagram
    actor Analyst
    participant UI as React
    participant SDK as TensorPass browser SDK
    participant AI as Selected AI
    participant API as FastAPI
    participant Engine as Python domain
    UI->>API: POST /api/session
    API-->>UI: Scoped HttpOnly cookie and permitted cases
    alt Local calculator
        Analyst->>UI: Run scenario
        UI->>API: POST /api/tools/simulate_loan
        API->>Engine: Validate, authorize, calculate
        Engine-->>UI: Official comparison via REST
    else Connected chat
        Analyst->>SDK: Choose account and send question
        SDK->>API: /api/mcp initialize and tools/list
        SDK->>AI: Conversation and tool schemas
        AI-->>SDK: Requested tool and arguments
        SDK->>API: /api/mcp tools/call
        API->>Engine: Validate and authorize before cache lookup
        Engine-->>SDK: Structured result and JSON text via MCP
        SDK->>AI: Tool output
        AI-->>SDK: Commentary
        SDK-->>UI: Guarded turn with tool activity
    end
```

- `server/models.py` and `cases.json` define FY2025 data and strict inputs. Only Atlas, Cedar and Dune are visible. The fourth case is an access-test fixture. Data and policy are server-owned.
- `server/domain.py` computes both decisions in a single simulation. No model or provider field is accepted. Shared validation in `server/service.py` and the same pure functions serve both transports.
- `server/main.py` runs the [official Python MCP SDK](https://github.com/modelcontextprotocol/python-sdk) with Streamable HTTP, JSON responses and an explicit lifespan. `get_financial_snapshot`, `analyze_liquidity`, `simulate_loan` and `search_evidence` are read-only. POST the same arguments as JSON to `/api/tools/{name}` after obtaining a session cookie.
- `src/main.tsx` creates one client. `src/Chat.tsx` uses [McpToolSource](https://tensorpass.app/docs/guides/mcp-tools) and the React SDK's turn records. The [guards](https://tensorpass.app/docs/modules/guards) set scope, visible tools, input filters, permitted hosts and a safe reply. Commentary is buffered until the turn ends and rendered as text with only known section IDs linked. Prompts and guards cannot guarantee correctness. A verified chat result requires a schema-checked tool response for this case. Applying different assumptions reruns the authoritative calculator.
- `server/evidence.py` selects the current case's twelve fixed sections, then ranks them with BM25. `embedding.py` learns a small ten-dimensional latent semantic index from the scoped, bilingual TF-IDF matrix. Reciprocal rank fusion uses 1/(60 + rank). Results require lexical support. This is a small local index with no downloaded model weights. Unknown vocabulary may be missed. At most five excerpts are returned with their section URLs. Open **Methodology** for the local source document.
- A random one-hour SameSite Strict demo cookie scopes requests independently of the wallet. The single-process session store limits requests to 120 per minute per session. Requests are bounded to 16 KiB and an asynchronous ten-second deadline. Local origins and hosts are allowlisted. This is demo isolation, with no real customer authentication or distributed rate limiting.
- Optional Redis keys cover scope, normalized arguments, method, snapshot, policy, retrieval mode and index version. Only successful tool payloads are cached. A process-local signature rejects changed entries and invalidates entries across restarts. Bump the relevant version when editing facts or policy. Cache outages fall back to computation.
- Local JSON events and Logfire capture request ID, tool, backend duration, status, cache outcome and error category. Opt-in LangSmith records tool runs with empty inputs and outputs. Browser round trips include the selected provider and network. No token use or costs are inferred.

## Methodology

All amounts are MAD. Principal is an exact decimal string from 0 to 10,000,000 with at most two decimal places. Annual percent is a decimal string from 0 to 50 with at most eight decimal places. The term is an integer from 1 to 30. A missing assumption is an error. A missing fact or zero denominator yields insufficient information and an undefined ratio when relevant.

Atlas FY2025 balances at 1,450,000.00 on each side. Working capital (FR) equals equity plus long-term financial debt less fixed assets, or 350,000.00. The working capital requirement (BFR) equals inventory plus trade receivables less operating payables, or 420,000.00. Net treasury is FR − BFR = cash − overdraft = −70,000.00. Operating needs exceed permanent funding available after fixed assets.

The annual payment for principal P, annual percent divided by 100 as r and n years is `P × r / (1 − (1 + r)^(-n))`, or `P / n` at zero interest. Payments fall at year-end. The loan fully amortizes with no fees or grace period. Cash flow and existing debt service remain constant. Historical treasury is unchanged. No new balance sheet is forecast.

Current coverage is 224,000.00 / 200,000.00 = **1.12×**. The example adds 118,698.20 per year for a total of 318,698.20. Projected coverage is **0.70×**, down 0.42×. Python uses 50-digit Decimal precision for the simulation and ROUND_HALF_UP for two-place display. Only unrounded ratios enter the policy.

| First matching demo-v1 rule | Outcome |
| --- | --- |
| R1 missing or inconsistent facts, undefined DSCR | Insufficient information |
| R2 negative equity | Escalate for review |
| R3 DSCR below 1.00 | High repayment risk |
| R4 DSCR from 1.00 to below 1.25 | Manual review |
| R5 DSCR at least 1.25 and treasury at or below zero | Manual review |
| R6 DSCR at least 1.25 and positive treasury | Pass initial screen |

Negative treasury is independently flagged. All statuses are fictional. No lending decision or borrowing recommendation is made.

## Verification after a clean install

```powershell
.\.venv\Scripts\python.exe -m pytest -qs
.\.venv\Scripts\ruff.exe check server tests
.\.venv\Scripts\python.exe -m mypy server --follow-imports=silent --ignore-missing-imports
npm.cmd run lint
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

With the full app running, set `$env:DEMO_TEST_ORIGIN='http://127.0.0.1:5173'` and rerun `tests/test_api.py` to verify the Vite proxy over a real socket. Otherwise pytest uses the same ASGI application through HTTPX's in-process HTTP transport. Set `$env:CAPTURE='1'` for Playwright to refresh both screenshots. Browser tests simulate the wallet and block external traffic. The live checklist is separate.
