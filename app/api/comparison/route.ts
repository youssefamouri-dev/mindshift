import type { ComparisonResult, LiveComparison, PreparedPromptId } from "@/lib/comparison-contract";
import { mockComparisons, preparedPrompts, recommendEffort } from "@/lib/prepared-comparison.mjs";
import { readOpenAIConfig, runAttempt } from "@/lib/server/openai-attempt.mjs";
import { saveComparison, saveVerdict } from "@/lib/server/comparison-runs";
import { readPreparedReplay } from "@/lib/server/prepared-replay.mjs";
import captures from "@/lib/server/prepared-replay.json";

const preparedCaptures: Partial<Record<PreparedPromptId, unknown>> = captures;

export async function POST(request: Request) {
  const input: unknown = await request.json().catch(() => null);
  if (
    !input || typeof input !== "object" || !("mode" in input) ||
    (input.mode !== "live" && input.mode !== "replay" && input.mode !== "mock")
  ) {
    return Response.json({ error: 'Provide mode "live", "replay", or "mock".' }, { status: 400 });
  }
  const { mode } = input;
  const customPrompt = "prompt" in input ? input.prompt : undefined;
  const promptId = "promptId" in input ? input.promptId : undefined;
  if (
    (customPrompt !== undefined && (typeof customPrompt !== "string" || !customPrompt.trim())) ||
    (promptId !== undefined && promptId !== "deduplication" && promptId !== "interval-coverage") ||
    (promptId !== undefined && customPrompt !== undefined)
  ) {
    return Response.json({ error: "Provide one prepared prompt ID or non-blank custom prompt text." }, { status: 400 });
  }

  const preparedId = promptId ?? "deduplication";
  const preparedPrompt = preparedPrompts[preparedId];
  if (mode !== "live") {
    if (customPrompt !== undefined) {
      return Response.json({ error: "Replay and Mock require a prepared prompt." }, { status: 400 });
    }
    const mock = mockComparisons[preparedId];
    const replay = mode === "replay" ? readPreparedReplay(preparedPrompt, preparedCaptures[preparedId]) : null;
    return Response.json(replay ?? mock);
  }

  const { apiKey, model, endpoint } = readOpenAIConfig();
  if (!apiKey) return Response.json({ error: "OpenAI credentials are unavailable." }, { status: 503 });

  const createdAt = new Date().toISOString();
  const prompt = customPrompt ?? preparedPrompt;
  const recommendation = recommendEffort(prompt);
  const recommended = await runAttempt(apiKey, endpoint, model, prompt, recommendation.effort);
  const baseline = await runAttempt(apiKey, endpoint, model, prompt, "high");

  const comparison = {
    mode,
    status: recommended.status === "completed" && baseline.status === "completed" ? "completed" : "inconclusive",
    model,
    prompt,
    recommendation,
    attempts: [recommended, baseline],
  } satisfies LiveComparison;
  const save = await saveComparison(comparison, createdAt, customPrompt === undefined ? preparedId : null);
  return Response.json({ ...comparison, ...save } satisfies ComparisonResult);
}

export async function PATCH(request: Request) {
  const input: unknown = await request.json().catch(() => null);
  if (!input || typeof input !== "object" || !("runId" in input) || !("attempt" in input) || !("verdict" in input)) {
    return Response.json({ error: "Provide a saved run ID, an attempt, and a verdict." }, { status: 400 });
  }

  const { runId, attempt, verdict } = input;
  if (
    typeof runId !== "string" || !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(runId) ||
    (attempt !== "recommended" && attempt !== "baseline") ||
    (verdict !== "pass" && verdict !== "fail")
  ) {
    return Response.json({ error: "Provide a saved run ID, recommended or baseline, and pass or fail." }, { status: 400 });
  }

  const update = { runId: runId.toLowerCase(), attempt, verdict } as const;
  const result = await saveVerdict(update);
  if (result === "missing") return Response.json({ error: "Saved run not found." }, { status: 404 });
  if (result === "failed") return Response.json({ error: "Verdict not saved." }, { status: 502 });
  if (result === "unconfirmed") return Response.json({ error: "Could not confirm the verdict update." }, { status: 502 });
  return Response.json(update);
}
