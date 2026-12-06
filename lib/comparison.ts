import type { ComparisonResult } from "./types";

const DEDUP_PROMPT =
  'Implement and export `uniqueInOrder(ids: string[]): string[]` in TypeScript. Return the distinct IDs in first-seen order and treat IDs as case-sensitive. Leave the input array unchanged. Return only the TypeScript source with no dependencies, Markdown fences, or explanation.';

const MOCK_DEDUP_ANSWER = `export function uniqueInOrder(ids: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}`;

function getMockResult(): ComparisonResult {
  return {
    mode: "mock",
    model: "gpt-6.2-sol",
    prompt: DEDUP_PROMPT,
    recommendation: "low",
    rationale:
      "Recognized standalone deduplication — returns distinct values in first-seen order with no interacting constraints. Low effort is sufficient.",
    low: {
      effort: "low",
      answer: MOCK_DEDUP_ANSWER,
      elapsedMs: null,
      tokensIn: null,
      tokensOut: null,
      tokensReasoning: null,
      verdict: "pending",
      status: "completed",
    },
    high: {
      effort: "high",
      answer: MOCK_DEDUP_ANSWER,
      elapsedMs: null,
      tokensIn: null,
      tokensOut: null,
      tokensReasoning: null,
      verdict: "pending",
      status: "completed",
    },
  };
}

// Swap this implementation for a real server action / fetch when the backend is ready.
export async function runComparison(
  _promptText: string
): Promise<ComparisonResult> {
  return getMockResult();
}

export { DEDUP_PROMPT };
