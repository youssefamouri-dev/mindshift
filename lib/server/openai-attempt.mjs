// @ts-check

import { defaultComparisonModel } from "../comparison-model.mjs";

export function readOpenAIConfig() {
  const baseUrl = process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1";
  return {
    apiKey: process.env.OPENAI_API_KEY?.trim(),
    model: process.env.OPENAI_MODEL?.trim() || defaultComparisonModel,
    endpoint: `${baseUrl.replace(/\/$/, "")}/responses`,
  };
}

/**
 * @typedef {{
 *   status?: string,
 *   output?: { type: string, role?: string, content?: { type: string, text?: string }[] }[],
 *   usage?: { input_tokens?: number, output_tokens?: number, output_tokens_details?: { reasoning_tokens?: number } },
 * }} OpenAIResponse
 */

/**
 * @param {string} apiKey
 * @param {string} endpoint
 * @param {string} model
 * @param {string} prompt
 * @param {import("../comparison-contract").ReasoningEffort} effort
 * @returns {Promise<import("../comparison-contract").ComparisonAttempt>}
 */
export async function runAttempt(apiKey, endpoint, model, prompt, effort) {
  const started = performance.now();
  /** @type {OpenAIResponse["usage"]} */
  let usage;

  const metrics = () => ({
    effort,
    elapsedMs: Math.round(performance.now() - started),
    inputTokens: usage?.input_tokens ?? null,
    outputTokens: usage?.output_tokens ?? null,
    reasoningTokens: usage?.output_tokens_details?.reasoning_tokens ?? null,
    verdict: /** @type {const} */ ("pending"),
  });

  /** @param {string} error @param {string | null} answer */
  function failed(error, answer = null) {
    return { ...metrics(), status: /** @type {const} */ ("failed"), answer, error };
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        input: prompt,
        reasoning: { effort },
        max_output_tokens: 4096,
        store: false,
      }),
      signal: AbortSignal.timeout(120_000),
    });

    if (!response.ok) return failed(`OpenAI returned HTTP ${response.status}.`);

    /** @type {OpenAIResponse} */
    const result = await response.json();
    usage = result.usage;

    const answer = result.output
      ?.filter((item) => item.type === "message" && item.role === "assistant")
      .flatMap((item) => item.content ?? [])
      .filter((part) => part.type === "output_text")
      .map((part) => part.text ?? "")
      .join("");

    if (result.status !== "completed") {
      return failed("OpenAI did not complete the answer.", answer?.trim() ? answer : null);
    }
    if (!answer?.trim()) return failed("OpenAI returned no answer text.");

    return { ...metrics(), status: "completed", answer, error: null };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return failed(timedOut ? "The OpenAI request timed out." : "The OpenAI response could not be read.");
  }
}
