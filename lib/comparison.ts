import { deduplicationPrompt, intervalCoveragePrompt, recommendEffort } from "./prepared-comparison";
import type { ComparisonResult, Effort } from "./types";

// ── prepared prompts ──────────────────────────────────────────────────────────

export const DEDUP_PROMPT = deduplicationPrompt;

export const DEDUP_CRITERIA = [
  "Return the distinct IDs in first-seen order.",
  "Treat IDs as case-sensitive.",
  "Leave the input array unchanged.",
  "Return only the TypeScript source — no dependencies, Markdown fences, or explanation.",
];

export const INTERVAL_PROMPT = intervalCoveragePrompt;

export const INTERVAL_CRITERIA = [
  "Each pair is a half-open interval [start, end) with integer endpoints and start ≤ end.",
  "Intervals may be unsorted, disjoint, overlapping, nested, duplicated, touching, or zero-length.",
  "Endpoints may be negative.",
  "Return the total number of minutes covered by the union, counting each covered minute once.",
  "Leave the input array and its pairs unchanged.",
  "Return only the TypeScript source — no dependencies, Markdown fences, or explanation.",
];

// ── effort selector ───────────────────────────────────────────────────────────

export function selectEffort(prompt: string): {
  recommendation: Effort;
  rationale: string;
} {
  const { effort, rationale } = recommendEffort(prompt);
  return { recommendation: effort, rationale };
}

// ── mock answers ──────────────────────────────────────────────────────────────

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

const MOCK_INTERVAL_ANSWER = `export function totalCoveredMinutes(
  intervals: ReadonlyArray<readonly [number, number]>
): number {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let curStart = -Infinity;
  let curEnd = -Infinity;
  for (const [start, end] of sorted) {
    if (start > curEnd) {
      total += curEnd - curStart;
      curStart = start;
      curEnd = end;
    } else {
      curEnd = Math.max(curEnd, end);
    }
  }
  total += curEnd - curStart;
  return Math.max(0, total);
}`;

// ── mock result builder ───────────────────────────────────────────────────────

function mockAnswer(prompt: string): string {
  if (/uniqueInOrder|dedupli/i.test(prompt)) return MOCK_DEDUP_ANSWER;
  if (/totalCoveredMinutes|interval/i.test(prompt)) return MOCK_INTERVAL_ANSWER;
  return "// No mock answer available for this prompt.";
}

// ── public API ────────────────────────────────────────────────────────────────

// Swap this implementation for a real server action / fetch when the backend is ready.
export async function runComparison(
  promptText: string,
  { simulateFailure = false }: { simulateFailure?: boolean } = {}
): Promise<ComparisonResult> {
  const { recommendation, rationale } = selectEffort(promptText);
  const answer = mockAnswer(promptText);

  return {
    mode: "mock",
    model: "gpt-6.2-sol",
    prompt: promptText,
    recommendation,
    rationale,
    low: {
      effort: recommendation,
      answer,
      elapsedMs: null,
      tokensIn: null,
      tokensOut: null,
      tokensReasoning: null,
      verdict: "pending",
      status: "completed",
    },
    high: {
      effort: "high",
      answer: simulateFailure ? null : answer,
      elapsedMs: null,
      tokensIn: null,
      tokensOut: null,
      tokensReasoning: null,
      verdict: "pending",
      status: simulateFailure ? "failed" : "completed",
    },
  };
}
