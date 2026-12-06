import type { ComparisonAttempt, ComparisonResult, LiveComparison, PreparedPromptId, ReasoningEffort } from "@/lib/comparison";
import { defaultComparisonModel, mockComparisons, preparedPrompts, recommendEffort } from "@/lib/prepared-comparison";
import { saveComparison, saveVerdict } from "@/lib/server/comparison-runs";
import { readPreparedReplay } from "@/lib/server/prepared-replay.mjs";
import captures from "@/lib/server/prepared-replay.json";

const preparedCaptures: Partial<Record<PreparedPromptId, unknown>> = captures;

interface OpenAIResponse {
  status?: string;
  output?: {
    type: string;
    role?: string;
    content?: { type: string; text?: string }[];
  }[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    output_tokens_details?: { reasoning_tokens?: number };
  };
}

async function runAttempt(
  apiKey: string,
  endpoint: string,
  model: string,
  prompt: string,
  effort: ReasoningEffort,
): Promise<ComparisonAttempt> {
  const started = performance.now();
  let usage: OpenAIResponse["usage"];

  const metrics = () => ({
    effort,
    elapsedMs: Math.round(performance.now() - started),
    inputTokens: usage?.input_tokens ?? null,
    outputTokens: usage?.output_tokens ?? null,
    reasoningTokens: usage?.output_tokens_details?.reasoning_tokens ?? null,
    verdict: "pending" as const,
  });

  function failed(error: string, answer: string | null = null): ComparisonAttempt {
    return { ...metrics(), status: "failed", answer, error };
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        input: prompt,
        reasoning: { effort },
        max_output_tokens: 4096,
        store: false,
      }),
      signal: AbortSignal.timeout(120_000),
    });

    if (!response.ok) return failed(`OpenAI returned HTTP ${response.status}.`);

    const result = await response.json() as OpenAIResponse;
    usage = result.usage;

    const answer = result.output
      ?.filter((item) => item.type === "message" && item.role === "assistant")
      .flatMap((item) => item.content ?? [])
      .filter((part) => part.type === "output_text")
      .map((part) => part.text ?? "")
      .join("");

    if (result.status !== "completed") {
      return failed("OpenAI did not complete the answer.", answer?.trim() ? answer : null);
    }
    if (!answer?.trim()) return failed("OpenAI returned no answer text.");

    return { ...metrics(), status: "completed", answer, error: null };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return failed(timedOut ? "The OpenAI request timed out." : "The OpenAI response could not be read.");
  }
}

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

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return Response.json({ error: "OpenAI credentials are unavailable." }, { status: 503 });

  const model = process.env.OPENAI_MODEL?.trim() || defaultComparisonModel;
  const baseUrl = process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1";
  const endpoint = `${baseUrl.replace(/\/$/, "")}/responses`;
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
