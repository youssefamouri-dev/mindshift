export type ReasoningEffort = "low" | "medium" | "high";
export type ComparisonMode = "live" | "mock";

export interface ComparisonRequest {
  mode: ComparisonMode;
}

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
  model: string;
  prompt: string;
  recommendation: Recommendation;
  attempts: [recommended: ComparisonAttempt, baseline: ComparisonAttempt];
}
