"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { runComparison, DEDUP_PROMPT } from "@/lib/comparison";
import type { AttemptResult, ComparisonResult, Effort } from "@/lib/types";

// ── helpers ──────────────────────────────────────────────────────────────────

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

function AnswerCard({ attempt }: { attempt: AttemptResult }) {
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
        {attempt.answer ? (
          <pre className="rounded-md bg-zinc-950 p-4 text-xs text-zinc-100 overflow-x-auto font-mono leading-relaxed whitespace-pre-wrap">
            {attempt.answer}
          </pre>
        ) : (
          <p className="text-sm text-zinc-400 italic">No answer.</p>
        )}

        <div className="space-y-1.5 border-t pt-3">
          {metric("Elapsed", attempt.elapsedMs, " ms")}
          {metric("Tokens in", attempt.tokensIn)}
          {metric("Tokens out", attempt.tokensOut)}
          {metric("Reasoning tokens", attempt.tokensReasoning)}
        </div>

        <div className="flex items-center gap-2 border-t pt-3">
          <span className="text-sm text-zinc-500">Verdict</span>
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${verdictColor(attempt.verdict)}`}
          >
            {attempt.verdict}
          </span>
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
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${effortColor("low")}`}
              >
                low
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500">Accuracy</span>
              <span className="font-mono font-semibold text-zinc-800">81%</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500">Modeled energy / query</span>
              <span className="font-mono font-semibold text-zinc-800">
                5.01 Wh
              </span>
            </div>
          </div>
          <div className="rounded-lg border bg-zinc-50 p-4 space-y-1">
            <div className="flex items-center gap-2 mb-2">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${effortColor("high")}`}
              >
                high
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500">Accuracy</span>
              <span className="font-mono font-semibold text-zinc-800">85%</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500">Modeled energy / query</span>
              <span className="font-mono font-semibold text-zinc-800">
                21.72 Wh
              </span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ── page ──────────────────────────────────────────────────────────────────────

const ACCEPTANCE_CRITERIA = [
  "Return the distinct IDs in first-seen order.",
  "Treat IDs as case-sensitive.",
  "Leave the input array unchanged.",
  "Return only the TypeScript source — no dependencies, Markdown fences, or explanation.",
];

export default function Home() {
  const [result, setResult] = useState<ComparisonResult | null>(null);
  const [running, setRunning] = useState(false);

  async function handleRun() {
    setRunning(true);
    try {
      const r = await runComparison(DEDUP_PROMPT);
      setResult(r);
    } finally {
      setRunning(false);
    }
  }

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

        {/* prompt card */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
              Prompt
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="font-mono text-sm text-zinc-800 leading-relaxed bg-zinc-50 rounded-md p-4 border">
              {DEDUP_PROMPT}
            </p>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400 mb-2">
                Acceptance criteria
              </p>
              <ul className="space-y-1">
                {ACCEPTANCE_CRITERIA.map((c) => (
                  <li key={c} className="flex items-start gap-2 text-sm text-zinc-600">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400" />
                    {c}
                  </li>
                ))}
              </ul>
            </div>

            <Button onClick={handleRun} disabled={running} className="w-full sm:w-auto">
              {running ? "Running…" : "Run comparison"}
            </Button>
          </CardContent>
        </Card>

        {result && (
          <>
            {/* mode badge */}
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-xs uppercase tracking-wide">
                {result.mode} · {result.model}
              </Badge>
            </div>

            {/* recommendation */}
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

            {/* answer cards */}
            <div className="flex flex-col sm:flex-row gap-4">
              <AnswerCard attempt={result.low} />
              <AnswerCard attempt={result.high} />
            </div>
          </>
        )}

        {/* historical benchmark — always visible */}
        <HistoricalBenchmark />
      </div>
    </div>
  );
}
