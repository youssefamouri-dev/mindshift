import assert from "node:assert/strict";
import { test } from "node:test";
import { mockComparisons, preparedPrompts } from "../lib/prepared-comparison.mjs";
import { reviewAnswer } from "../scripts/review-prepared-answer.mjs";
import { runRehearsal, reviewRehearsal } from "../scripts/rehearse-comparisons.mjs";
import { readPreparedReplay } from "../lib/server/prepared-replay.mjs";

test("the reviewer checks every spec fixture on both mock answers per prompt", () => {
  for (const [id, comparison] of Object.entries(mockComparisons)) {
    for (const { answer } of comparison.attempts) {
      const review = reviewAnswer(id, answer);
      assert.equal(review.verdict, "pass", JSON.stringify(review));
      assert.equal(review.fixtures.length, id === "deduplication" ? 3 : 7);
      assert.ok(review.fixtures.every(({ expectedValue, inputPreserved }) => expectedValue && inputPreserved));
    }
  }
});

test("the reviewer rejects dependencies, non-source, invalid types, and missing exports", () => {
  for (const [check, answer] of [
    ["dependencyFree", 'import { uniq } from "other"; export const uniqueInOrder = uniq;'],
    ["dependencyFree", 'export function uniqueInOrder(ids: string[]) { void import("other"); return ids; }'],
    ["dependencyFree", '/// <reference path="other.ts" />\nexport function uniqueInOrder(ids: string[]) { return ids; }'],
    ["sourceOnly", '```ts\nexport function uniqueInOrder(ids: string[]) { return ids; }\n```'],
    ["compiles", 'export function uniqueInOrder(ids: string[]): string[] { return 1; }'],
    ["compiles", 'export function uniqueInOrder(ids: string[]): string[] { if (false) expected(ids); return [...new Set(ids)]; }'],
    ["requiredExport", 'export function other(ids: string[]): string[] { return ids; }'],
  ]) {
    const result = reviewAnswer("deduplication", answer);
    assert.equal(result.verdict, "fail", answer);
    assert.equal(result.checks[check], false, answer);
  }
});

test("the reviewer records wrong values and mutation of the input and its pairs", () => {
  const dedup = reviewAnswer("deduplication", `export function uniqueInOrder(ids: string[]): string[] {
    ids.sort(); return [...new Set(ids)];
  }`);
  assert.equal(dedup.verdict, "fail");
  assert.equal(dedup.fixtures[1].expectedValue, false);
  assert.equal(dedup.fixtures[1].inputPreserved, false);

  const interval = reviewAnswer("interval-coverage", `export function totalCoveredMinutes(input: ReadonlyArray<readonly [number, number]>): number {
    if (input.length) (input[0] as [number, number])[0] += 1;
    return 0;
  }`);
  assert.equal(interval.verdict, "fail");
  assert.equal(interval.fixtures[1].inputPreserved, false);
});

test("three alternating pairs produce reviewed captures and a quality-gated comparison", async () => {
  const calls = [];
  const results = await runRehearsal("controlled-model", async (prompt, effort) => {
    calls.push(effort);
    const id = Object.keys(preparedPrompts).find((key) => preparedPrompts[key] === prompt);
    const attempt = mockComparisons[id].attempts[effort === "high" ? 1 : 0];
    const pair = Math.floor((calls.length - 1) / 2) % 3;
    return {
      ...attempt,
      answer: id === "interval-coverage" && pair === 2 && effort === "medium"
        ? "export function totalCoveredMinutes(): number { return 0; }"
        : attempt.answer,
      elapsedMs: (effort === "high" ? [20, 50, 30] : [15, 99, 10])[pair],
      outputTokens: effort === "high" || pair !== 1 ? 100 : null,
    };
  });
  assert.deepEqual(calls, ["low", "high", "high", "low", "low", "high", "medium", "high", "high", "medium", "medium", "high"]);

  const { prompts, captures } = reviewRehearsal(results);
  assert.deepEqual(prompts.deduplication.medians.elapsedMs, { recommended: 15, baseline: 30 });
  assert.deepEqual(prompts.deduplication.medians.outputTokens, { recommended: null, baseline: 100 });
  assert.equal(prompts.deduplication.supportsLowerEffort, true);
  assert.equal(prompts["interval-coverage"].supportsLowerEffort, false);
  assert.equal(prompts["interval-coverage"].pairs[2].attempts[0].verdict, "fail");
  for (const [id, prompt] of Object.entries(preparedPrompts)) {
    assert.ok(readPreparedReplay(prompt, captures[id]));
  }

  for (const pair of results.deduplication) {
    pair.attempts[0] = { ...pair.attempts[0], status: "failed", answer: null, error: "Provider error" };
  }
  const partial = reviewRehearsal(results);
  assert.equal(partial.prompts.deduplication.pairs[0].attempts[0].verdict, "unavailable");
  assert.equal(partial.prompts.deduplication.medians.elapsedMs.recommended, null);
  assert.equal(partial.prompts.deduplication.supportsLowerEffort, false);
  assert.equal(partial.captures.deduplication, undefined);
});
