"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  requestComparison,
  runMockComparison,
  updateVerdict,
  DEDUP_PROMPT,
  DEDUP_CRITERIA,
  INTERVAL_PROMPT,
  INTERVAL_CRITERIA,
} from "@/lib/comparison";
import type { AttemptResult, ComparisonResult, Effort, Verdict } from "@/lib/types";

// ── helpers ───────────────────────────────────────────────────────────────────

function effortColor(effort: Effort) {
  if (effort === "low") return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (effort === "medium") return "bg-amber-100 text-amber-800 border-amber-200";
  return "bg-rose-100 text-rose-800 border-rose-200";
}

function verdictColor(verdict: AttemptResult["verdict"]) {
  if (verdict === "pass") return "bg-emerald-100 text-emerald-800";
  if (verdict === "fail") return "bg-rose-100 text-rose-800";
  return "bg-zinc-100 text-zinc-600";
}

function metric(label: string, value: number | null, unit = "") {
  return (
    <div className="flex justify-between text-sm">
      <span className="text-zinc-500">{label}</span>
      <span className="font-mono text-zinc-700">
        {value !== null ? `${value}${unit}` : "unavailable"}
      </span>
    </div>
  );
}

// ── sub-components ────────────────────────────────────────────────────────────

function AnswerCard({
  attempt,
  verdict,
  onVerdict,
  reviewDisabled,
  allowReset,
}: {
  attempt: AttemptResult;
  verdict: Verdict;
  onVerdict: (v: Verdict) => void;
  reviewDisabled: boolean;
  allowReset: boolean;
}) {
  return (
    <Card className="flex-1 min-w-0">
      <CardHeader className="pb-2 flex-row items-center gap-2 space-y-0">
        <CardTitle className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Effort
        </CardTitle>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${effortColor(attempt.effort)}`}
        >
          {attempt.effort}
        </span>
      </CardHeader>
      <CardContent className="space-y-4">
        {attempt.status === "failed" ? (
          <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {attempt.error ?? "This attempt failed."}
          </div>
        ) : null}
        {attempt.answer ? (
          <pre className="rounded-md bg-zinc-950 p-4 text-xs text-zinc-100 overflow-x-auto font-mono leading-relaxed whitespace-pre-wrap">
            {attempt.answer}
          </pre>
        ) : attempt.status !== "failed" ? (
          <p className="text-sm text-zinc-400 italic">No answer.</p>
        ) : null}

        <div className="space-y-1.5 border-t pt-3">
          {metric("Elapsed", attempt.elapsedMs, " ms")}
          {metric("Tokens in", attempt.tokensIn)}
          {metric("Tokens out", attempt.tokensOut)}
          {metric("Reasoning tokens", attempt.tokensReasoning)}
        </div>

        <div className="flex flex-col gap-2 border-t pt-3">
          <div className="flex items-center gap-2">
            <span className="text-sm text-zinc-500">Verdict</span>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${verdictColor(verdict)}`}
            >
              {verdict}
            </span>
          </div>
          {attempt.status !== "failed" && (
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={reviewDisabled}
                variant={verdict === "pass" ? "default" : "outline"}
                className={verdict === "pass" ? "bg-emerald-600 hover:bg-emerald-700 text-white" : "border-emerald-300 text-emerald-700 hover:bg-emerald-50"}
                onClick={() => onVerdict(allowReset && verdict === "pass" ? "pending" : "pass")}
              >
                Pass
              </Button>
              <Button
                size="sm"
                disabled={reviewDisabled}
                variant={verdict === "fail" ? "default" : "outline"}
                className={verdict === "fail" ? "bg-rose-600 hover:bg-rose-700 text-white" : "border-rose-300 text-rose-700 hover:bg-rose-50"}
                onClick={() => onVerdict(allowReset && verdict === "fail" ? "pending" : "fail")}
              >
                Fail
              </Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function HistoricalBenchmark() {
  return (
    <Card className="border-dashed border-zinc-300">
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <CardTitle className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Historical Benchmark
          </CardTitle>
          <Badge variant="outline" className="text-xs text-zinc-400">
            not a live run
          </Badge>
        </div>
        <p className="text-xs text-zinc-400 mt-1">
          GPT-5 (<code className="font-mono">gpt-5-2025-08-07</code>) · GPQA
          Diamond · 18 Nov 2026 · Azure DGX H200/H100 · 1,000 generated tokens
        </p>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-4">
          <div className="rounded-lg border bg-zinc-50 p-4 space-y-1">
            <div className="flex items-center gap-2 mb-2">
              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${effortColor("low")}`}>
                low
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500">Accuracy</span>
              <span className="font-mono font-semibold text-zinc-800">81%</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500">Modeled energy / query</span>
              <span className="font-mono font-semibold text-zinc-800">5.01 Wh</span>
            </div>
          </div>
          <div className="rounded-lg border bg-zinc-50 p-4 space-y-1">
            <div className="flex items-center gap-2 mb-2">
              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${effortColor("high")}`}>
                high
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500">Accuracy</span>
              <span className="font-mono font-semibold text-zinc-800">85%</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500">Modeled energy / query</span>
              <span className="font-mono font-semibold text-zinc-800">21.72 Wh</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function CriteriaList({ criteria }: { criteria: string[] }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400 mb-2">
        Acceptance criteria
      </p>
      <ul className="space-y-1">
        {criteria.map((c) => (
          <li key={c} className="flex items-start gap-2 text-sm text-zinc-600">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400" />
            {c}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── page ──────────────────────────────────────────────────────────────────────

type PromptTab = "dedup" | "interval" | "custom";

export default function Home() {
  const [tab, setTab] = useState<PromptTab>("dedup");
  const [customText, setCustomText] = useState("");
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [result, setResult] = useState<ComparisonResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingVerdict, setSavingVerdict] = useState(false);

  function activePrompt(): string {
    if (tab === "dedup") return DEDUP_PROMPT;
    if (tab === "interval") return INTERVAL_PROMPT;
    return customText.trim();
  }

  const canRun = tab !== "custom" || customText.trim().length > 0;

  async function handleRun(mode: "mock" | "live" | "replay") {
    const prompt = activePrompt();
    if (!prompt || (mode === "replay" && tab === "custom")) return;
    setRunning(true);
    setResult(null);
    setError(null);
    try {
      const promptId = tab === "interval" ? "interval-coverage" : "deduplication";
      const comparison = mode === "mock" ? runMockComparison(prompt, { simulateFailure: tab === "custom" && simulateFailure })
        : await requestComparison(tab === "custom" ? { mode: "live", prompt } : { mode, promptId });
      setResult(comparison);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The comparison could not run.");
    } finally {
      setRunning(false);
    }
  }

  function handleTabChange(value: string) {
    setTab(value as PromptTab);
    setResult(null);
    setError(null);
  }

  async function handleVerdict(side: "low" | "high", verdict: Verdict) {
    if (!result || savingVerdict || result[side].verdict === verdict) return;
    const current = result;
    if (current.mode === "live") {
      if (!current.runId || verdict === "pending") return;
      setSavingVerdict(true);
      setError(null);
      try {
        await updateVerdict({ runId: current.runId, attempt: side === "low" ? "recommended" : "baseline", verdict });
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Verdict could not be saved.");
        return;
      } finally {
        setSavingVerdict(false);
      }
    }
    setResult((previous) => previous === current ? { ...current, [side]: { ...current[side], verdict } } : previous);
  }

  const hasReplay = tab !== "custom";
  const busy = running || savingVerdict;
  const reviewDisabled = busy || result?.mode === "replay" || (result?.mode === "live" && !result.runId);

  return (
    <div className="min-h-screen bg-zinc-50 py-10 px-4">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* header */}
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            ThinkWise
          </h1>
          <p className="text-sm text-zinc-500 mt-0.5">
            Reasoning effort comparison
          </p>
        </div>

        {/* prompt selector */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
              Prompt
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Tabs value={tab} onValueChange={handleTabChange}>
              <TabsList className="mb-4">
                <TabsTrigger value="dedup" disabled={busy}>Deduplication</TabsTrigger>
                <TabsTrigger value="interval" disabled={busy}>Interval Coverage</TabsTrigger>
                <TabsTrigger value="custom" disabled={busy}>Custom</TabsTrigger>
              </TabsList>

              <TabsContent value="dedup" className="space-y-4">
                <p className="font-mono text-sm text-zinc-800 leading-relaxed bg-zinc-50 rounded-md p-4 border">
                  {DEDUP_PROMPT}
                </p>
                <CriteriaList criteria={DEDUP_CRITERIA} />
              </TabsContent>

              <TabsContent value="interval" className="space-y-4">
                <p className="font-mono text-sm text-zinc-800 leading-relaxed bg-zinc-50 rounded-md p-4 border">
                  {INTERVAL_PROMPT}
                </p>
                <CriteriaList criteria={INTERVAL_CRITERIA} />
              </TabsContent>

              <TabsContent value="custom" className="space-y-4">
                <Textarea
                  placeholder="Paste your coding prompt here…"
                  className="min-h-32 font-mono text-sm"
                  value={customText}
                  disabled={busy}
                  onChange={(e) => {
                    setCustomText(e.target.value);
                    setResult(null);
                    setError(null);
                  }}
                />
                <p className="text-xs text-zinc-400">
                  ThinkWise will choose the effort level from your prompt text.
                </p>
                <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={simulateFailure}
                    onChange={(e) => setSimulateFailure(e.target.checked)}
                    className="rounded border-zinc-300"
                  />
                  Simulate high-effort failure (mock testing)
                </label>
              </TabsContent>
            </Tabs>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                onClick={() => handleRun("mock")}
                disabled={busy || !canRun}
                className="w-full sm:w-auto"
              >
                {running ? "Running…" : "Run comparison"}
              </Button>
              <Button variant="outline" onClick={() => handleRun("live")} disabled={busy || !canRun}>
                Run live
              </Button>
              {hasReplay && (
                <Button
                  variant="outline"
                  onClick={() => handleRun("replay")}
                  disabled={busy}
                  className="w-full sm:w-auto"
                >
                  Load replay
                </Button>
              )}
            </div>
            <p className="mt-2 text-xs text-zinc-500">Live prompts and answers are saved to Supabase.</p>
          </CardContent>
        </Card>

        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}

        {result && (
          <>
            <div className="flex items-center gap-3">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide border ${
                  result.mode === "live"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                    : result.mode === "replay"
                    ? "bg-blue-50 text-blue-700 border-blue-300"
                    : "bg-zinc-100 text-zinc-500 border-zinc-300"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    result.mode === "live"
                      ? "bg-emerald-500"
                      : result.mode === "replay"
                      ? "bg-blue-500"
                      : "bg-zinc-400"
                  }`}
                />
                {result.mode}
              </span>
              <span className="text-xs text-zinc-400 font-mono">{result.model}</span>
            </div>

            {result.mode === "live" && result.runId && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                Prompt and answers saved to Supabase.
              </div>
            )}
            {result.mode === "live" && !result.runId && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                <span className="font-semibold">Run not saved.</span> The comparison is shown below but was not persisted.
              </div>
            )}

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
                  Recommendation
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <span
                  className={`inline-flex items-center rounded-full border px-3 py-1 text-sm font-bold uppercase ${effortColor(result.recommendation)}`}
                >
                  {result.recommendation}
                </span>
                <p className="text-sm text-zinc-700">{result.rationale}</p>
              </CardContent>
            </Card>

            {(result.low.status === "failed" || result.high.status === "failed") ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-center justify-between gap-4">
                <span>One attempt failed — this pair is <span className="font-semibold">inconclusive</span>. Retry to start a fresh comparison.</span>
                {hasReplay && (
                  <button
                    onClick={() => handleRun("replay")}
                    disabled={busy}
                    className="shrink-0 text-xs font-semibold text-rose-700 underline underline-offset-2 hover:text-rose-900"
                  >
                    Load replay
                  </button>
                )}
              </div>
            ) : result.low.effort === "high" && result.high.effort === "high" ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                Both attempts are running at <span className="font-semibold">high</span> effort — there is no effort difference to compare.
              </div>
            ) : null}

            <div className="flex flex-col sm:flex-row gap-4">
              <AnswerCard attempt={result.low} verdict={result.low.verdict} onVerdict={(verdict) => handleVerdict("low", verdict)} reviewDisabled={reviewDisabled} allowReset={result.mode === "mock"} />
              <AnswerCard attempt={result.high} verdict={result.high.verdict} onVerdict={(verdict) => handleVerdict("high", verdict)} reviewDisabled={reviewDisabled} allowReset={result.mode === "mock"} />
            </div>
          </>
        )}

        <HistoricalBenchmark />
      </div>
    </div>
  );
}
