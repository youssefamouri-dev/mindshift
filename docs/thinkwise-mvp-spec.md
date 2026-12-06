# ThinkWise MVP specification

ThinkWise recommends a reasoning effort for a coding prompt and shows what happened when the same model answered that prompt at the recommended effort and at fixed high effort. The team runs the Next.js app locally. Supabase stores live comparisons for later review and improvement of the selector.

## User flow

1. Pick **Deduplicate IDs**, **Total covered minutes**, or **Custom prompt**. For a prepared prompt, show the exact request and its acceptance criteria. For a custom prompt, accept the team's text and say that live prompts and answers are saved to the team's Supabase project.
2. Click **Run comparison**. Show the model, the recommended effort and its rationale, and the two attempts, **ThinkWise** and **Fixed high**. Each attempt shows effort, answer or error, elapsed time, available token counts, and quality status.
3. Review the answers. Each fresh answer starts pending. For a prepared prompt, record the verdict after checking the agreed fixtures locally. A custom answer stays pending manual review until a team member marks it **Pass** or **Fail**.
4. Show the historical benchmark below the current comparison.

Use shadcn/ui in the existing app. Keep the flow on one screen. A fresh comparison uses the current prompt for both attempts. Disable repeat submission while its requests are in flight.

## Effort selection and measurement

Run one deterministic selector on the prompt text for both prepared and custom prompts. Recognize a clear, standalone deduplication request as **low** and a clear interval-union request with interacting constraints as **medium**. Use **high** for ambiguous, unfamiliar, or combined tasks. The rationale states which rule matched or why the selector fell back. Check both exact prepared prompts, paraphrases of each, and ambiguous or unfamiliar examples. The two lower-effort rules have narrow coverage for the MVP.

The fixed baseline uses **high**. Use the same model, exact prompt, response requirements, request settings, and output budget for both attempts. For a high recommendation, show that both attempts use high and that the pair tests no effort difference.

Use the OpenAI Responses API from a server-side Next.js Route Handler. Start with configurable `gpt-6.2-sol`. With the team key, timebox the initial smoke test to five minutes and send one short request at each of low, medium, and high. Keep both the OpenAI and Supabase credentials on the server.

Run the two requests sequentially. Measure each from dispatch to completion and display input, output, and reasoning tokens when available. Reasoning tokens are part of output tokens. Use **Unavailable** for missing metrics. If a request fails, show any completed answer, mark the failed attempt, and leave the comparison inconclusive. **Retry comparison** starts a fresh pair.

## Storage and modes

Use Supabase Free Postgres with one table for live comparisons. The server writes a row for each live run, including partial failures. Store the run ID, time, prompt source and text, model, recommendation and rationale, and both attempts with effort, answer or failure status, latency, available usage, and review verdict. The local screen updates each verdict for the saved run. Keep the table and credentials inaccessible to browser clients.

Show results even if a save fails and display **Run not saved**. Show a brief error if a verdict update fails and leave the previous verdict in place.

- **Live** uses OpenAI and saves both prepared and custom runs automatically.
- **Replay** loads one complete captured pair for each prepared prompt, with capture time and original measurements. If Live fails during judging, switch the whole prepared comparison to Replay.
- **Mock** provides clearly labeled sample answers for a prepared prompt when a complete capture is unavailable. Latency and token counts are unavailable.

Replay and Mock use local demo data and do not create Supabase evaluation rows. Custom prompts use Live. Keep the app local for the hackathon. Deployment, accounts, run history UI, streaming, an automatic grader, and automatic policy updates are outside MVP scope.

## Jury evidence and acceptance

- Use the two exact [prepared prompts and fixture tables](./thinkwise-concept-draft.md#prepared-prompts-and-acceptance-criteria). Both attempts must compile as dependency-free TypeScript, pass every fixture, and preserve the input.
- Rehearse three pairs per prepared prompt, alternating request order. A lower recommendation earns support only when all six answers pass and its median latency or median output tokens decreases. Compare token medians when all required usage is available. Report misses and inconclusive measurements.
- Capture one complete measured pair per prepared prompt for replay. Show the actual rehearsal verdicts and medians alongside the jury walkthrough as appropriate.
- Show one historical GPQA Diamond card for GPT-5 (`gpt-5-2025-08-07`), 18 November 2026, Azure DGX H200/H100, at 1,000 generated output tokens. Low scored 81% and used an estimated 5.01 Wh per query. High scored 85% and used an estimated 21.72 Wh per query. These figures describe that historical cohort. [Official CSV](../../docs/my_docs/master_environmental_dataset.csv) · [Exploration notebook](../../docs/mindshift_exploration.ipynb)

## Build order

1. **First working pair.** Read the installed Next.js Route Handler guide, check live model access, and wire one button to the prepared deduplication comparison with two result cards. Use labeled mock data if access is unavailable.
2. **Complete the comparison screen.** Add the second prepared prompt, custom input, shared selector and verdict display, and replay and mock modes.
3. **Collect evaluation data.** Add the Supabase migration, automatic Live saves, and per-answer verdict updates.
4. **Rehearse and submit.** Run the fixture harness, capture and verify replay, test failure handling, add the historical card, and record the demo. Preserve the three-hour build window and 75 minutes for verification, submission, and recording.
