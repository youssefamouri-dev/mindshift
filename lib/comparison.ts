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
// These strings match the implementations in lib/fixtures/ which are unit-tested.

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
  if (intervals.length === 0) return 0;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let curStart = sorted[0][0];
  let curEnd = sorted[0][1];
  for (let i = 1; i < sorted.length; i++) {
    const [start, end] = sorted[i];
    if (start > curEnd) {
      total += curEnd - curStart;
      curStart = start;
      curEnd = end;
    } else {
      curEnd = Math.max(curEnd, end);
    }
  }
  total += curEnd - curStart;
  return total;
}`;

// ── mock result builder ───────────────────────────────────────────────────────

function mockAnswer(prompt: string): string {
  if (/uniqueInOrder|dedupli/i.test(prompt)) return MOCK_DEDUP_ANSWER;
  if (/totalCoveredMinutes|interval/i.test(prompt)) return MOCK_INTERVAL_ANSWER;
  return "// No mock answer available for this prompt.";
}

// ── replay fixtures ───────────────────────────────────────────────────────────
// Sample captured rehearsal pairs. Replace with real backend data when available.

const REPLAY_DEDUP: ComparisonResult = {
  mode: "replay",
  model: "gpt-6.2-sol",
  prompt: DEDUP_PROMPT,
  recommendation: "low",
  rationale:
    "Recognized standalone deduplication — returns distinct values in first-seen order with no interacting constraints. Low effort is sufficient.",
  low: {
    effort: "low",
    answer: MOCK_DEDUP_ANSWER,
    elapsedMs: 1183,
    tokensIn: 87,
    tokensOut: 112,
    tokensReasoning: 0,
    verdict: "pass",
    status: "completed",
  },
  high: {
    effort: "high",
    answer: MOCK_DEDUP_ANSWER,
    elapsedMs: 8421,
    tokensIn: 87,
    tokensOut: 118,
    tokensReasoning: 1024,
    verdict: "pass",
    status: "completed",
  },
};

const REPLAY_INTERVAL: ComparisonResult = {
  mode: "replay",
  model: "gpt-6.2-sol",
  prompt: INTERVAL_PROMPT,
  recommendation: "medium",
  rationale:
    "Recognized interval union with interacting constraints (overlapping, nested, touching, zero-length). Medium effort is appropriate.",
  low: {
    effort: "low",
    answer: MOCK_INTERVAL_ANSWER,
    elapsedMs: 2764,
    tokensIn: 143,
    tokensOut: 198,
    tokensReasoning: 0,
    verdict: "pass",
    status: "completed",
  },
  high: {
    effort: "high",
    answer: MOCK_INTERVAL_ANSWER,
    elapsedMs: 14882,
    tokensIn: 143,
    tokensOut: 211,
    tokensReasoning: 2048,
    verdict: "pass",
    status: "completed",
  },
};

export type PreparedPrompt = "dedup" | "interval";

export function getReplay(prompt: PreparedPrompt): ComparisonResult {
  return prompt === "dedup" ? REPLAY_DEDUP : REPLAY_INTERVAL;
}

// ── public API ────────────────────────────────────────────────────────────────

// Swap for a real Supabase call when the backend is ready.
export async function saveRun(
  _result: ComparisonResult,
  { simulateSaveFailure = false }: { simulateSaveFailure?: boolean } = {}
): Promise<{ ok: boolean }> {
  if (simulateSaveFailure) return { ok: false };
  return { ok: true };
}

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
      effort: recommendation === "high" ? "high" : "low",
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
