# FinDecision AI · Engineering evaluation

**December 27, 2026** · Synthetic data · Illustrative policy · For demonstration only.

The evaluation checks whether the calculator and AI tools reach the same financial result, whether the model can explain a rule change, and whether retrieval finds the relevant source. The live account test and automated regression suite provide separate evidence.

## Independent live verification

An independent tester connected a real ChatGPT account through TensorPass and asked **“Why did my rule change?”** for Atlas Components FY2025. The loan was 100,000 MAD at 0% over five years. The new annual payment was 20,000 MAD, bringing total annual debt service to 220,000 MAD in both scenarios.

| Verified result | A · Snapshot | B · Hypothetical |
| --- | ---: | ---: |
| Annual cash flow | 224,000 MAD | 201,600 MAD |
| Annual margin | +4,000 MAD | −18,400 MAD |
| Projected DSCR | 1.02× | 0.92× |
| Matched rule | R4 · Manual review | R3 · High repayment risk |

The browser completed one `compare_scenarios` call and two successful MCP `simulate_loan` calls. A used the snapshot. B included the nested override `{"overrides":{"cash_flow":"201600.00"}}`.

ChatGPT correctly attributed the **22,400 MAD margin decrease** to the 10% reduction in cash flow, explained why coverage fell below 1.00× and cited supporting evidence. The observed response time was **9.9 seconds for one request**. This observation cannot establish typical latency, reliability or cross-provider performance.

[Live test procedure](demo.md#live-comparison-regression) · [English PDF](../output/pdf/FinDecision-Atlas-EN.pdf) · [French PDF](../output/pdf/FinDecision-Atlas-FR.pdf)

## Engineering Challenges

In an earlier live comparison, A succeeded and B failed validation twice. The model had to reconstruct nested financial overrides. The activity panel hid those fields on failures, and the tool schema allowed null values that the validator rejected. The original failed payload was unavailable, so the exact trigger remains unknown.

The [comparison tool](../src/chatTools.ts) now captures the user-approved inputs at submission and resolves both scenarios without model-supplied financial arguments. The server validates each request. The browser checks each result against its assigned scenario, including the overrides and their provenance. The independent live test confirmed that the stressed cash flow reached B and produced the correct rule change.

## Automated verification

[GitHub Actions run 52146179666](https://github.com/ILIASB1212/findecision-ai/actions/runs/52146179666) completed successfully. The [workflow](../.github/workflows/checks.yml) runs Python checks, frontend linting, the TypeScript build and Chromium tests. The counts below come from local regression runs.

| Check | Result and scope |
| --- | --- |
| Python | 67 passed. Financial thresholds, rounding, missing inputs, zero interest, undefined coverage, validation and case isolation. |
| MCP and REST | The official Python MCP client discovered all four tools. Equivalent requests returned matching results, including through the Vite proxy. |
| Chromium | 46 passed. English and French comparisons, simultaneous loan and company edits, swapped scenarios, duplicate calls, reversed responses, dropped overrides and incomplete results. |
| Static checks and build | Ruff, mypy, ESLint, TypeScript and Vite passed. Vite reported a bundle-size advisory. |

The [browser tests](../tests/demo.spec.ts) use a **simulated wallet** with the real TensorPass SDK and local MCP service. They inspect submitted arguments, results delivered to the wallet and rendered figures. They do not measure a live model’s tool selection or writing quality.

## Retrieval

The [authored evaluation set](../tests/test_retrieval.py) contains 14 English and French questions about Atlas, each with one expected section ID. Recall@3 counts a hit when that ID appears in the first three passages.

| Retrieval method | Recall@3 |
| --- | ---: |
| BM25 | 14/14 (100%) |
| Hybrid BM25 and latent semantic analysis with reciprocal rank fusion | 14/14 (100%) |

**Hybrid retrieval showed no measurable improvement on this dataset.** BM25 already found every target within the top three. This small, fixed set cannot establish performance on unfamiliar documents or broader financial questions.

## Report and interface checks

Ten two-page reports, five in each language, were checked for amounts, charts, pagination, source IDs and disclaimers. The cases included the reference loan, the Atlas comparison, a one-cent policy boundary, missing cash flow and zero debt service. Browser tests ran at widths from 320 to 1920 pixels, including the [mobile editor](atlas-mobile.png) and [French desktop view](polish-fr.png).

## Reproduce the checks

Follow the [quick start](../README.md#quick-start). Activate the virtual environment with `source .venv/bin/activate` on macOS or Linux, or `.\.venv\Scripts\Activate.ps1` in PowerShell. Run these commands from the repository root.

```sh
python -m pytest -q
python -m pytest -qs tests/test_retrieval.py::test_recall
ruff check server tests
python -m mypy server --follow-imports=silent --ignore-missing-imports
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

To test MCP through Vite, keep the app running, set `DEMO_TEST_ORIGIN` to `http://127.0.0.1:5173` and run `python -m pytest -q tests/test_api.py`. The live check requires a connected account and a separate manual submission.

## Limits

No cross-provider comparison was performed. Browser viewport tests used emulation. Live Redis, hosted telemetry delivery and container startup remain unverified. The synthetic cases and single-process session model limit these findings to the demo.
