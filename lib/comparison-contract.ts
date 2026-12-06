export type ReasoningEffort = "low" | "medium" | "high";
export type ComparisonMode = "live" | "replay" | "mock";

export type PreparedPromptId = "deduplication" | "interval-coverage";
export type ComparisonAttemptName = "recommended" | "baseline";
export type ReviewVerdict = "pass" | "fail";

export interface VerdictUpdate {
  runId: string;
  attempt: ComparisonAttemptName;
  verdict: ReviewVerdict;
}

export type ComparisonRequest =
  | { mode: "replay" | "mock"; promptId?: PreparedPromptId; prompt?: never }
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
  verdict: "pending" | ReviewVerdict;
}

export type ComparisonAttempt = AttemptMetrics & (
  | { status: "completed"; answer: string; error: null }
  | { status: "failed"; answer: string | null; error: string }
);

interface ComparisonDetails {
  status: "completed" | "inconclusive";
  model: string;
  prompt: string;
  recommendation: Recommendation;
  attempts: [recommended: ComparisonAttempt, baseline: ComparisonAttempt];
}

export type ComparisonSave =
  | { runId: string; saveError: null }
  | { runId: null; saveError: string };

export type LiveComparison = ComparisonDetails & { mode: "live" };
export type MockComparison = ComparisonDetails & { mode: "mock"; status: "completed" };
export type ReplayComparison = ComparisonDetails & { mode: "replay"; status: "completed"; capturedAt: string };

export type ComparisonResult =
  | MockComparison
  | ReplayComparison
  | (LiveComparison & ComparisonSave);
