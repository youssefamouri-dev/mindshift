import { randomUUID } from "node:crypto";
import type { ComparisonSave, LiveComparison, PreparedPromptId, VerdictUpdate } from "../comparison-contract";

function supabaseTable() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !key) return null;

  return {
    endpoint: `${url.replace(/\/$/, "")}/rest/v1/comparison_runs`,
    headers: { apikey: key, "Content-Type": "application/json" },
  };
}

export async function saveComparison(
  comparison: LiveComparison,
  createdAt: string,
  preparedId: PreparedPromptId | null,
): Promise<ComparisonSave> {
  const runId = randomUUID();
  const [{ verdict: recommendedVerdict, ...recommended }, { verdict: baselineVerdict, ...baseline }] = comparison.attempts;
  const table = supabaseTable();
  if (!table) return { runId: null, saveError: "Run not saved. Supabase is not configured." };

  try {
    const response = await fetch(table.endpoint, {
      method: "POST",
      headers: { ...table.headers, Prefer: "return=minimal" },
      body: JSON.stringify({
        id: runId,
        created_at: createdAt,
        prompt_source: preparedId === null ? "custom" : "prepared",
        prompt_id: preparedId,
        prompt: comparison.prompt,
        model: comparison.model,
        status: comparison.status,
        recommendation: comparison.recommendation,
        recommended_attempt: recommended,
        baseline_attempt: baseline,
        recommended_verdict: recommendedVerdict,
        baseline_verdict: baselineVerdict,
      }),
      signal: AbortSignal.timeout(5_000),
    });
    if (response.ok) return { runId, saveError: null };
  } catch {
    // The comparison response still carries the completed attempts.
  }

  return { runId: null, saveError: "Run not saved. Supabase did not confirm the write." };
}

export async function saveVerdict({ runId, attempt, verdict }: VerdictUpdate): Promise<"saved" | "missing" | "failed" | "unconfirmed"> {
  const table = supabaseTable();
  if (!table) return "failed";

  const query = new URLSearchParams({ id: `eq.${runId}`, select: "id" });
  try {
    const response = await fetch(`${table.endpoint}?${query}`, {
      method: "PATCH",
      headers: { ...table.headers, Prefer: "return=representation" },
      body: JSON.stringify({ [`${attempt}_verdict`]: verdict }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return "failed";

    const rows: unknown = await response.json();
    if (Array.isArray(rows) && rows.length === 0) return "missing";
    if (Array.isArray(rows) && rows.length === 1 && rows[0]?.id === runId) return "saved";
  } catch {
    // A lost response can follow a committed update.
  }
  return "unconfirmed";
}
