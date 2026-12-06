# ThinkWise

A local web app that reads a coding prompt, recommends a reasoning effort level, and compares the recommended effort with fixed high using one AI model. It shows both answers, the recommendation rationale, elapsed time, token usage, and quality verdicts.

## Overview

ThinkWise helps teams understand when lower reasoning effort produces acceptable answers. It isolates the effect of reasoning effort by holding the model and prompt fixed and varying only the effort setting.

### Modes

| Mode | Description |
|------|-------------|
| **Mock** | Illustrative answers with unavailable timing and token counts. No API key required. |
| **Replay** | Sample rehearsal fixtures. No live provider needed. |
| **Live** | Real OpenAI Responses API calls through the comparison endpoint. Requires a valid API key. |

## Prerequisites

- Node.js 20.19+
- npm
- OpenAI API key (Live mode only)

## Setup

1. **Clone the repository**

   ```bash
   git clone https://github.com/youssefamouri-dev/mindshift.git
   cd mindshift
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **Configure environment variables**

   Create a `.env.local` file at the project root:

   ```env
   OPENAI_API_KEY=sk-...
   OPENAI_MODEL=gpt-6.2-sol
   ```

   Mock and Replay modes work without any environment variables.

4. **Start the development server**

   ```bash
   npm run dev
   ```

5. **Open the app**

   Visit [http://localhost:3000](http://localhost:3000)

## Usage

### Prepared prompts

Select **Deduplication** or **Interval Coverage** from the tab bar. Each tab shows the exact prompt text and its acceptance criteria. Click **Run comparison** to run the mock pair, or **Load replay** to view a sample rehearsal pair.

### Custom prompt

Select the **Custom** tab, paste any coding prompt, and click **Run comparison**. ThinkWise will choose the effort level automatically:

- Recognized deduplication task → **low**
- Recognized interval union task → **medium**
- Ambiguous or unfamiliar task → **high** (conservative fallback)

### Recording verdicts

After a comparison runs, use the **Pass** / **Fail** buttons on each answer card to record your quality verdict. Verdicts reset when you start a new comparison.

### Historical benchmark

The bottom of the page always shows the GPT-5 (`gpt-5-2025-08-07`) GPQA Diamond benchmark from 18 November 2026 (Azure DGX H200/H100, 1,000 generated tokens) for reference:

| Effort | Accuracy | Modeled energy / query |
|--------|----------|------------------------|
| Low    | 81%      | 5.01 Wh                |
| High   | 85%      | 21.72 Wh               |

These figures are from the official environmental dataset and are **not live measurements**.

## Project structure

```
app/
  page.tsx          # Single comparison screen (all UI)
  layout.tsx        # Root layout
  globals.css       # Tailwind + shadcn theme
components/ui/      # shadcn/ui components (badge, button, card, tabs, textarea)
lib/
  types.ts          # Shared TypeScript types
  comparison.ts     # runComparison(), saveRun(), getReplay() — swap for real backend here
  utils.ts          # cn() utility
```

## Plugging in the backend

All API calls are behind two functions in `lib/comparison.ts`:

- **`runComparison(prompt, options)`** — replace the mock return with a `fetch` to your server route that calls the OpenAI Responses API
- **`saveRun(result, options)`** — replace with a `fetch` to your server route that writes to Supabase

## Comparison API

Send a JSON request to `POST /api/comparison`:

| Body | Comparison |
|------|------------|
| `{"mode":"mock"}` | Labeled deduplication sample |
| `{"mode":"live","promptId":"deduplication"}` | Live deduplication pair |
| `{"mode":"live","promptId":"interval-coverage"}` | Live interval coverage pair |
| `{"mode":"live","prompt":"Your coding prompt"}` | Live custom pair |

Live requests run sequentially with the same model, prompt text, and 4,096-token output budget. The recommended attempt comes first, followed by fixed high. Missing measurements are `null`. Output tokens include reasoning tokens when the provider reports them. Each verdict starts as `pending`.

The route contract is defined in `lib/comparison-contract.ts`. Run `npm test` to verify the route against a controlled provider. Run `npm run check:openai` with the team key to check live access to all three effort levels.

## Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| next | 16.5.0 | App framework |
| react | 19.3.1 | UI library |
| tailwindcss | 4.3.3 | Styling |
| shadcn/ui | — | Component library (badge, button, card, tabs, textarea) |
| typescript | ^5 | Type safety |

## External data disclosure

The historical benchmark figures (GPT-5 GPQA Diamond accuracy and modeled energy per query) are sourced from the official GPT-5 environmental dataset (`gpt-5-2025-08-07`), cohort 18 November 2026, Azure DGX H200/H100 infrastructure, 1,000 generated output tokens. These are modeled mean estimates, not measured live values.

## Licence

MIT
