import type { ComparisonAttempt, ComparisonResult, ReasoningEffort } from "@/lib/comparison-contract";
import { defaultComparisonModel, preparedPrompts, recommendEffort, sampleComparison } from "@/lib/prepared-comparison";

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
  if (!input || typeof input !== "object" || !("mode" in input) || (input.mode !== "live" && input.mode !== "mock")) {
    return Response.json({ error: 'Provide mode "live" or "mock".' }, { status: 400 });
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

  if (mode === "mock") {
    if (customPrompt !== undefined || promptId === "interval-coverage") {
      return Response.json({ error: "Mock mode is available for the deduplication prompt." }, { status: 400 });
    }
    return Response.json(sampleComparison);
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return Response.json({ error: "OpenAI credentials are unavailable." }, { status: 503 });

  const model = process.env.OPENAI_MODEL?.trim() || defaultComparisonModel;
  const baseUrl = process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1";
  const endpoint = `${baseUrl.replace(/\/$/, "")}/responses`;
  const prompt = customPrompt ?? preparedPrompts[promptId ?? "deduplication"];
  const recommendation = recommendEffort(prompt);
  const recommended = await runAttempt(apiKey, endpoint, model, prompt, recommendation.effort);
  const baseline = await runAttempt(apiKey, endpoint, model, prompt, "high");

  return Response.json({
    mode,
    status: recommended.status === "completed" && baseline.status === "completed" ? "completed" : "inconclusive",
    model,
    prompt,
    recommendation,
    attempts: [recommended, baseline],
  } satisfies ComparisonResult);
}
