# ThinkWise product and technical concept

**Status: Agreed hackathon concept.** The [MVP specification](./thinkwise-mvp-spec.md) records the later decisions on custom prompts and Supabase. Live API access and rehearsals are pending.

## Product idea

ThinkWise is a web app for anyone who writes code and uses an AI assistant. It recommends how much reasoning effort to spend on a request while keeping the chosen model and the requested answer requirements fixed. It supports everyday tasks such as explaining code, writing a function, refactoring, and debugging, across languages and frameworks.

The product hypothesis is that some requests can be answered acceptably with less effort, and that an inspectable policy can find enough of them to reduce the resources spent across a workload. The hackathon demo tests that idea on two prepared requests.

## MVP scope

Build one comparison screen in the existing Next.js App Router and TypeScript app with Tailwind and shadcn/ui. Start with shadcn/ui Tabs, Button, Card, and Badge. [shadcn/ui setup for Next.js](https://ui.shadcn.com/docs/installation/next)

- Provide two prepared prompts, a team-only custom prompt field, and one **Run comparison** button. Show the selected prepared prompt and its shared acceptance criteria.
- Show the model and run mode (**Live**, **Replay**, or **Mock**) above two results, **ThinkWise** and **Fixed high**. Show the effort, its rationale, the answer, fixture status, elapsed time, and available input, output, and reasoning token counts. Fixture status is **Pending** for a fresh answer until checked. Show unavailable measurements as **Unavailable**.
- Put one **Historical benchmark** card below the results. Include the source model, cohort, GPQA Diamond scores, and modeled energy.
- Keep the app local. Save prepared and custom live runs automatically to Supabase for manual evaluation. Keep Replay and Mock available for the prepared prompts.
- Defer free-form chat, effort overrides, a provider-default baseline, automatic in-app grading, streaming, accounts and a run history UI, a learned selector, dataset browsing, and the Python export pipeline.

## Prepared prompts and acceptance criteria

Both prompts use the same response requirement, already included in their exact text below. An acceptable answer compiles as TypeScript with the stated export, has no dependencies, and passes every listed fixture. The verification harness compares the input to a snapshot after each call. Review returned code before running it in the local harness.

### Simple: Preserve the first occurrence of each ID

> Implement and export `uniqueInOrder(ids: string[]): string[]` in TypeScript. Return the distinct IDs in first-seen order and treat IDs as case-sensitive. Leave the input array unchanged. Return only the TypeScript source with no dependencies, Markdown fences, or explanation.

| Fixture | Input | Expected return |
| --- | --- | --- |
| Empty | `[]` | `[]` |
| Interleaved duplicates | `["b", "a", "b", "c", "a"]` | `["b", "a", "c"]` |
| Case-sensitive IDs | `["A", "a", "A"]` | `["A", "a"]` |

**Preservation check.** The original array retains its length, order, and values for each fixture.

### Harder: Compute total covered minutes

> Implement and export `totalCoveredMinutes(intervals: ReadonlyArray<readonly [number, number]>): number` in TypeScript. Each pair is a half-open interval [start, end) with integer endpoints and start ≤ end. Intervals may be unsorted, disjoint, overlapping, nested, duplicated, touching, or zero-length. Endpoints may be negative. Return the total number of minutes covered by the union, counting each covered minute once. Leave the input array and its pairs unchanged. Return only the TypeScript source with no dependencies, Markdown fences, or explanation.

| Fixture | Input | Expected return |
| --- | --- | --- |
| Empty | `[]` | `0` |
| Unsorted and disjoint | `[[8, 10], [1, 4]]` | `5` |
| Unsorted overlap | `[[4, 8], [1, 5]]` | `7` |
| Nested and duplicate | `[[3, 4], [1, 8], [1, 8]]` | `7` |
| Touching | `[[3, 5], [1, 3]]` | `4` |
| Zero-length | `[[2, 2], [5, 5]]` | `0` |
| Negative endpoints | `[[-5, -1], [-3, 2], [4, 5]]` | `8` |

**Preservation check.** The outer array retains its length and order, and each original pair retains its endpoints.

## Selection policy and evidence bar

Use one deterministic selector for prepared and custom prompt text. Choose high when the selector cannot confidently recognize a task. Recommend **low** for deduplication because one pass can track the IDs already seen. Recommend **medium** for interval coverage because it requires ordering and keeping track of overlap across several cases. The policy rationale explains the task rule. The baseline uses **high** for both.

Use the same model, exact prompt, answer requirements, request settings, and output budget for both attempts. Change only the requested effort. Measure elapsed time for each request from dispatch to completion. Reasoning tokens are a breakdown of output tokens when the provider reports them. Report missing fields explicitly.

Before the jury demo, run three pairs per prompt with alternating order. Apply the same fixtures to all six answers for that prompt. The recommendation is justified for that prompt when all six answers pass and the lower-effort attempts have a lower median elapsed time or median output-token count. Use the token comparison when both sides report the required usage. Report both metrics when available and show any failed criterion or lack of improvement. Prefer high in practice if the lower effort falls short. Treat these rehearsals as evidence for the two prepared prompts.

## Live model and fallback

Use the OpenAI Responses API with a configurable server-side model ID, starting with `gpt-6.2-sol`. OpenAI documents `low`, `medium`, and `high` for this model. Timebox the access smoke test to five minutes. With the team API key, send the same short request once at each of the three efforts and confirm a completed response, returned model ID, and any usage fields. [OpenAI model reference](https://developers.openai.com/api/docs/models/gpt-6.2-sol) · [OpenAI API deployment checklist](https://developers.openai.com/api/docs/guides/deployment-checklist)

Capture one complete rehearsal pair for each prompt using the same live model. Save the capture time, model, exact prompt, effort settings, answers, fixture verdicts, elapsed time, and available usage. If live access fails during the jury walkthrough, switch the entire comparison to **Replay** and show those captured pairs. If a complete capture is unavailable, switch to **Mock** with labeled illustrative answers and unavailable latency and usage. A mock walkthrough demonstrates the flow.

## Historical benchmark

**Historical benchmark · GPQA Diamond.** Source model GPT-5 (`gpt-5-2025-08-07`), 18 November 2026 snapshot, Azure, DGX H200/H100, 1,000 generated output tokens. The low-effort score was **81%** versus **85%** at high, and modeled mean energy was **5.01 Wh** versus **21.72 Wh** per query. Low clears the draft's historical relative quality threshold of 95% of the high score (80.75%). The card illustrates the energy and quality tradeoff in that historical cohort. The live coding policy is assessed with its own fixtures, latency, and token usage. [Official CSV](../../docs/my_docs/master_environmental_dataset.csv) · [Exploration notebook](../../docs/mindshift_exploration.ipynb)

## Jury walkthrough

1. Select the simple prompt. Show the exact request and its acceptance criteria, then run the low-versus-high comparison. Point out the recommendation rationale, both answers, and the observed metrics with their run-mode label.
2. Select the harder prompt. Run medium versus high with the same model and explain why the rule raises the recommended effort. Show the same evidence for both attempts.
3. Report the actual fixture and median results from the rehearsals for each prompt. Leave fresh answers pending until verified and state any criterion the recommendation missed.
4. Show the historical GPQA Diamond card and explain the modeled energy difference for that cohort.

## First end-to-end build step

Start with one working comparison for the simple prompt. After the five-minute API smoke test, read the installed Next.js Route Handler guide. Add a server-side Route Handler that takes the prepared prompt ID, applies the effort rule, and runs both attempts through the Responses API using the team's server-side key. Render the answers, effort, rationale, elapsed time, and available usage in two shadcn/ui cards reached from one button. Give live results and fallback fixtures the same shape so the screen can use **Mock** if credentials or access are unavailable. The step is complete when the button produces a labeled pair in the browser. Then add the harder prompt, fixture harness, replay, and historical card.

## Time budget and submission

- **Conception: up to 20 minutes.** Lock the four MVP decisions in this document.
- **Build: 3 hours.** Start with the simple comparison, then finish both prompt flows and the fallback.
- **Verification, submission, and recording: 75 minutes.** Run the paired rehearsals, capture replay data, verify fallback, record the demo, and complete the submission. Include an accessible repository with a README, reproduction instructions, dependencies, a licence, presentation materials, and external data disclosure. [MindShift 3.0 challenge brief](../../docs/my_docs/Cahier_des_charges_MindShift3.0_GDSC_EN%20%281%29.pdf)

## After the hackathon

Users could accept or override recommendations, retry at higher effort, and compare policies on their own prompts. The dataset explorer could show comparable model snapshots and benchmark cohorts from a reproducible offline export. Add a model-based classifier or a Python service when the product needs them.

Claude can adjust reasoning internally, and Ares studies learned effort selection for agents. ThinkWise's proposed distinction is a visible policy and a reproducible comparison users can run before adopting it. [Claude thinking controls](https://platform.claude.com/docs/en/build-with-claude/thinking-steering-and-cost) · [Ares](https://arxiv.org/abs/2603.07915)
