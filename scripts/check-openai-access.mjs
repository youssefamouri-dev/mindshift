import { defaultComparisonModel } from "../lib/prepared-comparison.ts";

const apiKey = process.env.OPENAI_API_KEY?.trim();
if (!apiKey) {
  console.error("OpenAI access check skipped: OPENAI_API_KEY is unavailable.");
  process.exit(1);
}

const model = process.env.OPENAI_MODEL?.trim() || defaultComparisonModel;
const deadline = performance.now() + 5 * 60_000;

console.log(`Checking ${model} on OpenAI Responses.`);
for (const effort of ["low", "medium", "high"]) {
  const remainingMs = Math.floor(deadline - performance.now());
  if (remainingMs <= 0) {
    console.error(`${effort}: five-minute access check expired.`);
    process.exitCode = 1;
    break;
  }

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        input: 'Reply with exactly "OK".',
        reasoning: { effort },
        max_output_tokens: 4096,
        store: false,
      }),
      signal: AbortSignal.timeout(Math.min(95_000, remainingMs)),
    });

    if (!response.ok) {
      await response.body?.cancel();
      console.error(`${effort}: HTTP ${response.status}.`);
      process.exitCode = 1;
      continue;
    }

    const result = await response.json();
    if (result.status !== "completed") {
      console.error(`${effort}: OpenAI returned ${result.status ?? "an unknown status"}.`);
      process.exitCode = 1;
      continue;
    }

    console.log(`${effort}: completed.`);
  } catch (error) {
    console.error(`${effort}: ${error.name === "TimeoutError" ? "timed out" : "request failed"}.`);
    process.exitCode = 1;
  }
}
