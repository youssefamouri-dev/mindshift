# ThinkWise rehearsal evidence for the frontend and jury walkthrough

The OpenAI access probe for `gpt-6.2-sol` returned HTTP 429 (`credit_balance_exhausted`) at low effort. The probe ended before medium and high. Live rehearsals are pending for both prepared prompts.

| Prepared prompt | Illustrative answers checked | Live pairs reviewed | Live elapsed and output-token medians | Measured Replay |
| --- | --- | --- | --- | --- |
| Deduplication, low vs. high | 2 answers passed all 3 fixtures | 0 of 3 | Unavailable | Unavailable |
| Interval coverage, medium vs. high | 2 answers passed all 7 fixtures | 0 of 3 | Unavailable | Unavailable |

Both lower-effort recommendations are unverified. Use the locally served **Mock** responses for the walkthrough, with latency and token usage displayed as unavailable. The local Replay endpoint falls back to Mock for both prepared prompts while the capture file is empty. The frontend currently has sample Replay constants with illustrative timings, so use the server's mode and measurements when connecting the walkthrough to these routes.

## Collect and review measured runs

From the repository root with Node 24 and the application's OpenAI configuration, run the access probe first. Once all three efforts are available, collect the raw answers. The collector uses the same request and timing implementation as the Live route. It runs three sequential pairs per prompt with alternating request order and records the answers, timing, usage, and provider failures.

```sh
npm run check:openai
node scripts/rehearse-comparisons.mjs collect rehearsal-raw.json
```

Inspect the raw answers before running the local fixture reviewer. The reviewer executes the returned TypeScript after compilation, so run it only on answers you have inspected and trust. It records compilation, dependency and export checks, along with expected values and input preservation for each fixture. Partial answers have an unavailable verdict. Each median requires three completed measurements for that side. The report supports the lower effort only when all six answers pass and at least one comparable median decreases.

```sh
node scripts/rehearse-comparisons.mjs review rehearsal-raw.json --output rehearsal-report.json
```

Share the report with the frontend owner. Its `prompts` object contains all three pairs, checks, medians, and missing evidence for each prompt. Its `captures` object contains one complete measured pair per prompt when available, preferring a pair with two passing answers. Copy `captures` into [`lib/server/prepared-replay.json`](../lib/server/prepared-replay.json) and request Replay through `/api/comparison` to verify the handoff.

## Persistence smoke test

The local Next.js route smoke test uses controlled OpenAI and Supabase responses. It verifies the automatic insert, independent verdict updates, partial-run saves, and continued answer display in the API result after a save failure. Use `node --test tests/comparison.test.mjs` to repeat it. The browser suite also exercises Live save feedback and verdict updates with controlled route responses. A live browser walkthrough requires working OpenAI and Supabase credentials.
