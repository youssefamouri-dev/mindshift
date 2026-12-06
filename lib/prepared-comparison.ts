import type { ComparisonAttempt, MockComparison, PreparedPromptId, ReasoningEffort, Recommendation } from "./comparison";

export const defaultComparisonModel = "gpt-6.2-sol";

export const deduplicationPrompt = "Implement and export `uniqueInOrder(ids: string[]): string[]` in TypeScript. Return the distinct IDs in first-seen order and treat IDs as case-sensitive. Leave the input array unchanged. Return only the TypeScript source with no dependencies, Markdown fences, or explanation.";

export const intervalCoveragePrompt = "Implement and export `totalCoveredMinutes(intervals: ReadonlyArray<readonly [number, number]>): number` in TypeScript. Each pair is a half-open interval [start, end) with integer endpoints and start ≤ end. Intervals may be unsorted, disjoint, overlapping, nested, duplicated, touching, or zero-length. Endpoints may be negative. Return the total number of minutes covered by the union, counting each covered minute once. Leave the input array and its pairs unchanged. Return only the TypeScript source with no dependencies, Markdown fences, or explanation.";

export const preparedPrompts = {
  deduplication: deduplicationPrompt,
  "interval-coverage": intervalCoveragePrompt,
} satisfies Record<PreparedPromptId, string>;

const deduplicationTask = /\b(?:deduplicates?|(?:removes?|drops?|eliminates?|filters? out) (?:the )?(?:duplicates|(?:duplicate|repeated) (?:ids|values|items|entries|strings|elements))|(?:returns?|keeps?) (?:(?:only )?(?:distinct|unique) (?:ids|values|items|entries|strings|elements)|each (?:id|value|item|string|element) (?:only )?once))\b/i;
const intervalTask = /^(?:merges? (?:\w+ ){0,3}(?:intervals|ranges|time windows)|(?:compute|calculate|find|return) (?:the )?union of)\b/i;
const intervalInput = /\b(?:intervals|ranges|time windows)\b/i;
const coverageTerms = /\b(?:covered|coverage|overlap\w*|union)\b/i;
const coveredLength = /\b(?:total (?:covered |coverage )?(?:minutes|length|duration|time)|total (?:number of )?minutes covered|(?:minutes|length|duration|time) covered|total coverage)\b/i;
const sharedConstraint = /^(?:(?:return|output) only (?:the )?(?:typescript|source|code)\b|(?:do not|don't|never) mutate\b|leave (?:the )?input\b.*\bunchanged$|without (?:mutating|modifying)\b)/i;
const deduplicationConstraint = /^(?:(?:keep(?:ing)?|preserv(?:e|ing)|maintain(?:ing)?) (?:the |their )?(?:original|first-seen|insertion|input) order|(?:treat|compare) (?:the )?ids as case-sensitive)\b/i;
const measureCoverage = /^(?:return|calculate|compute|determine|find|sum|measure)\b/i;
const inputIntroduction = /^(?:please\s+)?given [^,]+,\s*/i;
const taskIntroduction = /^(?:please )?(?:(?:implement|write|create|build) (?:and export )?(?:a|an) [\w -]*?(?:function|helper|routine) (?:to|that) )?/i;
const clauseSeparator = /[.!?;]\s*|\n+|(?:,\s*|\s+)(?:as well as|then|also|before|after|while)\s+|(?:,\s*|\s+and\s+)(?=(?:add|benchmark|build|calculate|compute|count|create|deduplicate|deploy|design|explain|filter|find|generate|implement|keep|log|maintain|measure|merge|output|parse|preserve|remove|return|save|sort|sum|test|validate|write)\b)/i;
const ambiguousDirective = /\b(?:(?:do not|don't|never) (?:deduplicate|remove|merge)\b|or (?:calculate|compute|deduplicate|merge|remove|return|sort)\b)/i;

function describesIntervalUnion(task: string, inputDescription: string) {
  return intervalInput.test(inputDescription + task) && coverageTerms.test(task) && (
    intervalTask.test(task) || (measureCoverage.test(task) && coveredLength.test(task))
  );
}

function normalizeWhitespace(text: string) {
  return text.trim().replace(/\s+/g, " ");
}

export function recommendEffort(prompt: string): Recommendation {
  const text = normalizeWhitespace(prompt);
  const inputDescription = prompt.trim().match(inputIntroduction)?.[0] ?? "";
  const [firstClause, ...continuations] = prompt.trim().slice(inputDescription.length)
    .split(clauseSeparator).map(normalizeWhitespace).filter(Boolean);
  const task = firstClause?.replace(taskIntroduction, "") ?? "";
  const matchesDeduplication = task.search(deduplicationTask) === 0 && continuations.every(
    (part) => sharedConstraint.test(part) || deduplicationConstraint.test(part),
  );
  const matchesIntervalUnion = describesIntervalUnion(task, inputDescription) && !deduplicationTask.test(text) && continuations.every(
    (part) => sharedConstraint.test(part) || (measureCoverage.test(part) && coveredLength.test(part) && coverageTerms.test(part)),
  );
  const ambiguous = ambiguousDirective.test(text);

  if (text === deduplicationPrompt || (matchesDeduplication && !ambiguous)) {
    return {
      effort: "low",
      rationale: "Standalone deduplication can use a single pass to keep the first occurrence of each item.",
    };
  }

  if (text === intervalCoveragePrompt || (matchesIntervalUnion && !ambiguous)) {
    return {
      effort: "medium",
      rationale: "Interval union requires accounting for overlaps between ranges so covered minutes are counted once.",
    };
  }

  return {
    effort: "high",
    rationale: "The prompt does not clearly describe one supported task. Both attempts use high effort, so there is no effort difference.",
  };
}

function mockAttempt(effort: ReasoningEffort, answer: string): ComparisonAttempt {
  return {
    effort,
    status: "completed",
    answer,
    error: null,
    elapsedMs: null,
    inputTokens: null,
    outputTokens: null,
    reasoningTokens: null,
    verdict: "pending",
  };
}

const recommendation = recommendEffort(deduplicationPrompt);

export const sampleComparison: MockComparison = {
  mode: "mock",
  status: "completed",
  model: defaultComparisonModel,
  prompt: deduplicationPrompt,
  recommendation,
  attempts: [
    mockAttempt(recommendation.effort, `export function uniqueInOrder(ids: string[]): string[] {
  return [...new Set(ids)];
}`),
    mockAttempt("high", `export function uniqueInOrder(ids: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}`),
  ],
};

const intervalRecommendation = recommendEffort(intervalCoveragePrompt);

const intervalSample: MockComparison = {
  mode: "mock",
  status: "completed",
  model: defaultComparisonModel,
  prompt: intervalCoveragePrompt,
  recommendation: intervalRecommendation,
  attempts: [
    mockAttempt(intervalRecommendation.effort, `export function totalCoveredMinutes(
  intervals: ReadonlyArray<readonly [number, number]>,
): number {
  const sorted = [...intervals].sort(([a], [b]) => a - b);
  let total = 0;
  let coveredUntil = -Infinity;
  for (const [start, end] of sorted) {
    total += Math.max(0, end - Math.max(start, coveredUntil));
    coveredUntil = Math.max(coveredUntil, end);
  }
  return total;
}`),
    mockAttempt("high", `export function totalCoveredMinutes(
  intervals: ReadonlyArray<readonly [number, number]>,
): number {
  const boundaries = intervals.flatMap(([start, end]) => [
    { minute: start, change: 1 },
    { minute: end, change: -1 },
  ]);
  boundaries.sort((a, b) => a.minute - b.minute);
  let total = 0;
  let active = 0;
  let previous = boundaries[0]?.minute ?? 0;
  for (const { minute, change } of boundaries) {
    if (active > 0) total += minute - previous;
    active += change;
    previous = minute;
  }
  return total;
}`),
  ],
};

export const mockComparisons = {
  deduplication: sampleComparison,
  "interval-coverage": intervalSample,
} satisfies Record<PreparedPromptId, MockComparison>;
