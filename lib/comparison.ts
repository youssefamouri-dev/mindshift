export type ReasoningEffort = "low" | "medium" | "high";
export type ComparisonMode = "live" | "mock";

export type PreparedPromptId = "deduplication" | "interval-coverage";

export type ComparisonRequest =
  | { mode: "mock"; promptId?: "deduplication"; prompt?: never }
  | { mode: "live"; promptId?: PreparedPromptId; prompt?: never }
  | { mode: "live"; promptId?: never; prompt: string };

export interface Recommendation {
  effort: ReasoningEffort;
  rationale: string;
}

interface AttemptMetrics {
  effort: ReasoningEffort;
  elapsedMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  reasoningTokens: number | null;
  verdict: "pending";
}

export type ComparisonAttempt = AttemptMetrics & (
  | { status: "completed"; answer: string; error: null }
  | { status: "failed"; answer: string | null; error: string }
);

export interface ComparisonResult {
  mode: ComparisonMode;
  status: "completed" | "inconclusive";
  model: string;
  prompt: string;
  recommendation: Recommendation;
  attempts: [recommended: ComparisonAttempt, baseline: ComparisonAttempt];
}
