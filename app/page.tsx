"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  DEDUP_CRITERIA,
  DEDUP_PROMPT,
  INTERVAL_CRITERIA,
  INTERVAL_PROMPT,
  requestComparison,
  runMockComparison,
  updateVerdict,
} from "@/lib/comparison";
import type { AttemptResult, ComparisonResult, Mode, Verdict } from "@/lib/types";
import styles from "./comparison.module.css";

const preparedPrompts = [
  { tab: "dedup", label: "Deduplication", prompt: DEDUP_PROMPT, criteria: DEDUP_CRITERIA },
  { tab: "interval", label: "Interval Coverage", prompt: INTERVAL_PROMPT, criteria: INTERVAL_CRITERIA },
] as const;

type PromptTab = (typeof preparedPrompts)[number]["tab"] | "custom";

const runLabels: Record<Mode, string> = {
  mock: "Run mock",
  live: "Run live",
  replay: "Load replay",
};

const loadingLabels: Record<Mode, string> = {
  mock: "Running mock comparison…",
  live: "Running live comparison…",
  replay: "Loading replay…",
};

function PreparedPrompt({ prompt, criteria }: { prompt: string; criteria: string[] }) {
  return (
    <div className={styles.promptLayout}>
      <p className={styles.promptText}>{prompt}</p>
      <div className={styles.criteria}>
        <h3>Acceptance criteria</h3>
        <ul>
          {criteria.map((criterion) => <li key={criterion}>{criterion}</li>)}
        </ul>
      </div>
    </div>
  );
}

function Attempt({
  title,
  attempt,
  onVerdict,
  reviewDisabled,
  reviewReadOnly,
  allowReset,
}: {
  title: string;
  attempt: AttemptResult;
  onVerdict: (verdict: Verdict) => void;
  reviewDisabled: boolean;
  reviewReadOnly: boolean;
  allowReset: boolean;
}) {
  const metrics = [
    { label: "Elapsed time", value: attempt.elapsedMs === null ? null : `${attempt.elapsedMs} ms` },
    { label: "Input tokens", value: attempt.tokensIn },
    { label: "Output tokens", value: attempt.tokensOut },
    { label: "Reasoning tokens", value: attempt.tokensReasoning },
  ];
  const { verdict } = attempt;

  return (
    <section className={styles.attempt} aria-label={title}>
      <header className={styles.attemptHeading}>
        <h3>{title}</h3>
        <span>{attempt.effort} effort</span>
      </header>

      <div className={styles.attemptOutput}>
        {attempt.status === "failed" && (
          <p className={styles.attemptError}><strong>This attempt failed.</strong> {attempt.error}</p>
        )}
        {attempt.answer ? (
          <pre className={styles.answer}><code>{attempt.answer}</code></pre>
        ) : attempt.status !== "failed" && (
          <p className={styles.answer}>No answer returned.</p>
        )}
      </div>

      <dl className={styles.metrics}>
        {metrics.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value ?? "unavailable"}</dd>
          </div>
        ))}
      </dl>

      <div className={styles.review}>
        <p>Verdict <span data-verdict={verdict} className={styles.verdict}>{verdict}</span></p>
        {attempt.status === "completed" && !reviewReadOnly && (
          <div className={styles.actions}>
            {(["pass", "fail"] as const).map((choice) => (
              <Button
                key={choice}
                type="button"
                variant="outline"
                className={styles.reviewButton}
                disabled={reviewDisabled}
                aria-pressed={verdict === choice}
                onClick={() => onVerdict(allowReset && verdict === choice ? "pending" : choice)}
              >
                {choice === "pass" ? "Pass" : "Fail"}
              </Button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function HistoricalBenchmark() {
  return (
    <section className={styles.benchmark} aria-labelledby="benchmark-title">
      <div>
        <h2 id="benchmark-title">Historical benchmark</h2>
        <p className={styles.benchmarkName}>GPQA Diamond</p>
        <p className={styles.secondary}>GPT-5 (<code>gpt-5-2025-08-07</code>) · 18 Nov 2026<br />Azure DGX H200/H100 · 1,000 generated tokens</p>
      </div>
      <table aria-labelledby="benchmark-title">
        <thead>
          <tr><th scope="col">Effort</th><th scope="col">Accuracy</th><th scope="col">Est. energy/query</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">Low</th><td>81%</td><td>5.01 Wh</td></tr>
          <tr><th scope="row">High</th><td>85%</td><td>21.72 Wh</td></tr>
        </tbody>
      </table>
    </section>
  );
}

export default function Home() {
  const [tab, setTab] = useState<PromptTab>("dedup");
  const [customText, setCustomText] = useState("");
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [result, setResult] = useState<ComparisonResult | null>(null);
  const [runningMode, setRunningMode] = useState<Mode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savingVerdict, setSavingVerdict] = useState(false);
  const resultsTitle = useRef<HTMLHeadingElement>(null);
  const focusResults = useRef(false);

  const prepared = preparedPrompts.find((entry) => entry.tab === tab);
  const prompt = prepared?.prompt ?? customText.trim();
  const busy = runningMode !== null || savingVerdict;

  useEffect(() => {
    if (result && focusResults.current) {
      focusResults.current = false;
      resultsTitle.current?.focus();
    }
  }, [result]);

  async function handleRun(mode: Mode) {
    if (busy || !prompt || (mode === "replay" && !prepared)) return;
    setRunningMode(mode);
    setResult(null);
    setError(null);
    try {
      const promptId = tab === "interval" ? "interval-coverage" : "deduplication";
      const comparison = mode === "mock"
        ? runMockComparison(prompt, { simulateFailure: !prepared && simulateFailure })
        : await requestComparison(prepared ? { mode, promptId } : { mode: "live", prompt });
      focusResults.current = true;
      setResult(comparison);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The comparison could not run.");
    } finally {
      setRunningMode(null);
    }
  }

  function handleTabChange(value: PromptTab) {
    setTab(value);
    setResult(null);
    setError(null);
  }

  async function handleVerdict(side: "low" | "high", verdict: Verdict) {
    if (!result || busy || result[side].verdict === verdict) return;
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

  const reviewReadOnly = result?.mode === "replay" || (result?.mode === "live" && !result.runId);
  const incomplete = result && (result.low.status === "failed" || result.high.status === "failed");

  return (
    <main className={styles.workspace}>
      <header className={styles.pageHeading}>
        <h1>ThinkWise</h1>
        <p>Compare recommended reasoning effort with a fixed high baseline.</p>
      </header>

      <section className={styles.promptSection} aria-labelledby="prompt-title">
        <h2 id="prompt-title">Prompt</h2>
        <Tabs value={tab} onValueChange={handleTabChange} className={styles.tabs}>
          <TabsList variant="line" className={styles.tabsList} aria-label="Prompt">
            {preparedPrompts.map(({ tab: value, label }) => (
              <TabsTrigger key={value} value={value} disabled={busy}>{label}</TabsTrigger>
            ))}
            <TabsTrigger value="custom" disabled={busy}>Custom</TabsTrigger>
          </TabsList>

          {preparedPrompts.map((entry) => (
            <TabsContent key={entry.tab} value={entry.tab}>
              <PreparedPrompt prompt={entry.prompt} criteria={entry.criteria} />
            </TabsContent>
          ))}

          <TabsContent value="custom" className={styles.customPanel}>
            <label htmlFor="custom-prompt">Coding prompt</label>
            <Textarea
              id="custom-prompt"
              placeholder="Paste your coding prompt here"
              className={styles.textarea}
              value={customText}
              disabled={busy}
              onChange={(event) => {
                setCustomText(event.target.value);
                setResult(null);
                setError(null);
              }}
            />
            <label className={styles.mockOption}>
              <input
                type="checkbox"
                checked={simulateFailure}
                disabled={busy}
                onChange={(event) => setSimulateFailure(event.target.checked)}
              />
              Simulate high-effort failure in mock mode
            </label>
          </TabsContent>
        </Tabs>

        <div className={styles.runFooter}>
          <div className={styles.actions}>
            {(["mock", "live", ...(prepared ? ["replay"] as const : [])] as const).map((mode) => (
              <Button
                key={mode}
                type="button"
                variant={mode === "mock" ? "default" : "outline"}
                className={styles.runButton}
                onClick={() => handleRun(mode)}
                disabled={busy || !prompt}
                aria-describedby={mode === "live" ? "live-storage" : undefined}
              >
                {runLabels[mode]}
              </Button>
            ))}
          </div>
          <p id="live-storage" className={styles.secondary}>Live prompts and answers are saved to Supabase.</p>
        </div>
      </section>

      <div role="status" className={busy ? styles.status : "sr-only"}>
        {runningMode && loadingLabels[runningMode]}
        {savingVerdict && "Saving verdict…"}
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}

      {result && (
        <section className={styles.results} aria-labelledby="results-title">
          <header className={styles.resultsHeader}>
            <h2 id="results-title" tabIndex={-1} ref={resultsTitle}>Comparison results</h2>
            <p className={styles.runMeta}><span>{result.mode}</span><code>{result.model}</code></p>
          </header>

          <div className={styles.recommendation}>
            <h3>Recommendation <span>{result.recommendation} effort</span></h3>
            <p>{result.rationale}</p>
          </div>

          {result.mode === "live" && (
            <p className={result.runId ? styles.secondary : styles.warning}>
              {result.runId ? "Prompt and answers saved to Supabase." : "Run not saved. Verdict editing is unavailable."}
            </p>
          )}

          {incomplete ? (
            <div className={styles.warning}>
              <p>One or more attempts failed. The comparison is <strong>inconclusive</strong>.</p>
              <Button type="button" variant="outline" className={styles.reviewButton} disabled={busy} onClick={() => handleRun(result.mode)}>
                Retry comparison
              </Button>
            </div>
          ) : result.low.effort === result.high.effort && (
            <p className={styles.warning}>Both attempts used high effort. The pair measures variation at the same effort.</p>
          )}

          <div className={styles.attempts}>
            <Attempt
              title="ThinkWise"
              attempt={result.low}
              onVerdict={(verdict) => handleVerdict("low", verdict)}
              reviewReadOnly={reviewReadOnly}
              reviewDisabled={busy}
              allowReset={result.mode === "mock"}
            />
            <Attempt
              title="Fixed high"
              attempt={result.high}
              onVerdict={(verdict) => handleVerdict("high", verdict)}
              reviewReadOnly={reviewReadOnly}
              reviewDisabled={busy}
              allowReset={result.mode === "mock"}
            />
          </div>
        </section>
      )}

      <HistoricalBenchmark />
    </main>
  );
}
