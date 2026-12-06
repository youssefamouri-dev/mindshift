import type { ComparisonAttempt, ComparisonResult, ReasoningEffort, Recommendation } from "./comparison";

export const defaultComparisonModel = "gpt-6.2-sol";

export const deduplicationPrompt = "Implement and export `uniqueInOrder(ids: string[]): string[]` in TypeScript. Return the distinct IDs in first-seen order and treat IDs as case-sensitive. Leave the input array unchanged. Return only the TypeScript source with no dependencies, Markdown fences, or explanation.";

export function recommendEffort(prompt: string): Recommendation {
  if (prompt === deduplicationPrompt) {
    return {
      effort: "low",
      rationale: "Standalone deduplication uses a single pass to preserve first-seen order and case-sensitive IDs.",
    };
  }

  return {
    effort: "high",
    rationale: "The prompt does not match a supported standalone task. Both attempts use high effort.",
  };
}

function mockAttempt(effort: ReasoningEffort, answer: string): ComparisonAttempt {
  return {
    effort,
    status: "completed",
    answer,
    error: null,
    elapsedMs: null,
    inputTokens: null,
    outputTokens: null,
    reasoningTokens: null,
    verdict: "pending",
  };
}

const recommendation = recommendEffort(deduplicationPrompt);

export const sampleComparison: ComparisonResult = {
  mode: "mock",
  model: defaultComparisonModel,
  prompt: deduplicationPrompt,
  recommendation,
  attempts: [
    mockAttempt(recommendation.effort, `export function uniqueInOrder(ids: string[]): string[] {
  return [...new Set(ids)];
}`),
    mockAttempt("high", `export function uniqueInOrder(ids: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}`),
  ],
};
