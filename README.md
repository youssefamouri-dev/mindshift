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

Send `POST /api/comparison` with JSON `{"mode":"mock"}` for the prepared low-versus-high deduplication example. The frontend can also import `sampleComparison` from `lib/prepared-comparison.ts` and the request and result types from `lib/comparison.ts`.

For `{"mode":"live"}`, set the server-only `OPENAI_API_KEY` in `.env.local`. `OPENAI_MODEL` can override `gpt-6.2-sol`. The route sends the exact prepared prompt twice, sequentially, with a 4,096-token output budget per attempt. The recommendation is the first attempt and fixed high is the second. Missing measurements appear as `null`. Output token counts include reasoning tokens when OpenAI reports them. Each attempt starts with a `pending` verdict.

Run `npm test` to verify the route against a controlled Responses API server. Run `npm run check:openai` with the team key for a five-minute check of low, medium, and high access against OpenAI.
