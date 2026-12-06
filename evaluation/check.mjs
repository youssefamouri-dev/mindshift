import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as answer from "./solution.ts";

const task = JSON.parse(readFileSync(new URL("./task.json", import.meta.url), "utf8"));
const solve = answer[task.export];
assert.equal(typeof solve, "function");
for (const [args, expected] of task.cases) {
  const original = structuredClone(args);
  assert.deepEqual(await solve(...args), expected);
  assert.deepEqual(args, original, "input mutated");
}
console.log("THINKWISE_TESTS_PASSED");
