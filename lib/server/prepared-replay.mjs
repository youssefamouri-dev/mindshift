// @ts-check

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** @param {unknown} value @returns {value is string} */
function isNonBlank(value) {
  return typeof value === "string" && value.trim().length > 0;
}

/** @param {unknown} value @returns {value is number} */
function isMeasurement(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** @param {unknown} value @returns {value is string} */
function isCaptureTime(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  ) return false;

  // Date.parse can roll an invalid day into the next month.
  const date = value.slice(0, 10);
  return new Date(date).toISOString().slice(0, 10) === date;
}

/**
 * @param {unknown} value
 * @param {import("../comparison-contract").ReasoningEffort} effort
 * @returns {value is import("../comparison-contract").ComparisonAttempt}
 */
function isCapturedAttempt(value, effort) {
  return isRecord(value) &&
    value.status === "completed" &&
    value.effort === effort &&
    isNonBlank(value.answer) &&
    value.error === null &&
    (value.verdict === "pass" || value.verdict === "fail") &&
    isMeasurement(value.elapsedMs) &&
    [value.inputTokens, value.outputTokens, value.reasoningTokens].every(
      (count) => count === null || isMeasurement(count),
    );
}

/**
 * @param {string} expectedPrompt
 * @param {unknown} capture
 * @returns {import("../comparison-contract").ReplayComparison | null}
 */
export function readPreparedReplay(expectedPrompt, capture) {
  if (!isRecord(capture)) return null;

  const { status, capturedAt, model, prompt, recommendation, attempts } = capture;
  if (
    status !== "completed" ||
    !isCaptureTime(capturedAt) ||
    !isNonBlank(model) || prompt !== expectedPrompt ||
    !isRecord(recommendation) || !isNonBlank(recommendation.rationale) ||
    !Array.isArray(attempts) || attempts.length !== 2
  ) return null;

  const { effort, rationale } = recommendation;
  const [recommended, baseline] = attempts;
  if (
    (effort !== "low" && effort !== "medium" && effort !== "high") ||
    !isCapturedAttempt(recommended, effort) ||
    !isCapturedAttempt(baseline, "high")
  ) return null;

  return {
    mode: "replay",
    status,
    capturedAt,
    model,
    prompt,
    recommendation: { effort, rationale },
    attempts: [recommended, baseline],
  };
}
