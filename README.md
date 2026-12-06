This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## ThinkWise comparison API

Send `POST /api/comparison` with a `mode` and a `promptId` of `deduplication` or `interval-coverage`. Omit `promptId` to use deduplication. The frontend can import the request and result types from `lib/comparison.ts`.

Use `{"mode":"replay","promptId":"interval-coverage"}` to load a local rehearsal capture. If a complete capture is unavailable, the response has `mode: "mock"` and illustrative answers with `null` latency and usage. Requesting `mode: "mock"` returns the illustrative pair directly. Both modes work offline and are excluded from Supabase evaluation data.

Add reviewed rehearsal pairs to [the local capture file](lib/server/prepared-replay.json), keyed by prepared prompt ID. Preserve the exact prompt, original model, original ISO capture time as `capturedAt`, recommendation, and both completed attempts with their measured latency and pass or fail verdicts. Use `null` for token counts the provider omitted. The [test fixture](tests/fixtures/prepared-replay.json) shows the format using synthetic data.

For `{"mode":"live"}`, set the server-only `OPENAI_API_KEY` in `.env.local`. `OPENAI_MODEL` can override `gpt-6.2-sol`. The route sends the selected prompt twice, sequentially, with a 4,096-token output budget per attempt. The recommendation is the first attempt and fixed high is the second. Missing measurements appear as `null`. Output token counts include reasoning tokens when OpenAI reports them. Each attempt starts with a `pending` verdict.

### Save Live comparisons in Supabase

Apply the [comparison runs migration](supabase/migrations/20261206000000_create_comparison_runs.sql) in the team's Supabase Free project's SQL Editor. With the Data API enabled, add the project URL and server secret key to `.env.local`.

```dotenv
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...
```

Every Live comparison, including a partial result, attempts a save. The response includes `runId` and `saveError`. On success, `saveError` is `null`. If Supabase does not confirm the save, `runId` is `null` and `saveError` contains a message to show alongside the answers.

To record a verdict, send `PATCH /api/comparison` with JSON such as `{"runId":"<saved run UUID>","attempt":"recommended","verdict":"pass"}`. The endpoint accepts `recommended` or `baseline` and `pass` or `fail`. It returns the saved change on success. Use the returned error message if the update fails, and keep the previous verdict visible.

Run `npm test` to verify the route against controlled OpenAI and Supabase responses. Run `npm run check:openai` with the team key for a five-minute check of low, medium, and high access against OpenAI.
