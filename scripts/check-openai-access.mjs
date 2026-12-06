import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { readOpenAIConfig } from "../lib/server/openai-attempt.mjs";

for (const path of [".env.local", ".env"]) {
  if (existsSync(path)) loadEnvFile(path);
}

const { apiKey, model, endpoint } = readOpenAIConfig();
if (!apiKey) {
  console.error("OpenAI access check skipped: OPENAI_API_KEY is unavailable.");
  process.exit(1);
}

const deadline = performance.now() + 5 * 60_000;
const quotaErrors = new Set([
  "insufficient_quota",
  "credit_balance_exhausted",
  "billing_hard_limit_reached",
  "usage_limit_exceeded",
  "organization_spend_limit_exceeded",
  "project_spend_limit_exceeded",
  "api_key_spend_limit_exceeded",
  "organization_usage_limit_exceeded",
]);

console.log(`Checking ${model} on OpenAI Responses.`);
for (const effort of ["low", "medium", "high"]) {
  const remainingMs = Math.floor(deadline - performance.now());
  if (remainingMs <= 0) {
    console.error(`${effort}: five-minute access check expired.`);
    process.exitCode = 1;
    break;
  }

  try {
    const response = await fetch(endpoint, {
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
      const payload = await response.json().catch(() => null);
      const code = [payload?.error?.code, payload?.error?.type].find(
        (value) => typeof value === "string" && /^[a-z][a-z0-9_]{0,63}$/.test(value),
      );
      const detail = code ? ` (${code})` : "";
      console.error(`${effort}: HTTP ${response.status}${detail}.`);
      process.exitCode = 1;
      if (response.status === 429 && (
        quotaErrors.has(code) || payload?.error?.type === "insufficient_quota"
      )) {
        console.error("Check API billing and usage limits for the key's project or organization before retrying.");
        break;
      }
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
