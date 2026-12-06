export type Effort = "low" | "medium" | "high";
export type Verdict = "pending" | "pass" | "fail";
export type Mode = "live" | "replay" | "mock";

export interface AttemptResult {
  effort: Effort;
  answer: string | null;
  elapsedMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  tokensReasoning: number | null;
  verdict: Verdict;
  status: "completed" | "failed" | "pending";
  error?: string | null;
}

export interface ComparisonResult {
  mode: Mode;
  model: string;
  prompt: string;
  recommendation: Effort;
  rationale: string;
  low: AttemptResult;
  high: AttemptResult;
  runId?: string | null;
}
