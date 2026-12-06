import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { readPreparedReplay } from "../lib/server/prepared-replay.mjs";

const require = createRequire(import.meta.url);
const captures = require("./fixtures/prepared-replay.json");
const capture = captures.deduplication;

test("an incomplete or mismatched capture is unavailable for Replay", () => {
  const [recommended, baseline] = capture.attempts;
  const candidates = [
    undefined,
    { ...capture, attempts: [recommended] },
    { ...capture, attempts: [recommended, { ...baseline, status: "failed" }] },
    { ...capture, attempts: [recommended, { ...baseline, answer: " " }] },
    { ...capture, attempts: [recommended, { ...baseline, verdict: "pending" }] },
    { ...capture, attempts: [recommended, { ...baseline, elapsedMs: null }] },
    { ...capture, attempts: [recommended, { ...baseline, reasoningTokens: undefined }] },
    { ...capture, capturedAt: undefined },
    { ...capture, capturedAt: "2026" },
    { ...capture, capturedAt: "2026-02-30T10:15:00.000Z" },
    { ...capture, model: "" },
    { ...capture, prompt: "A different prepared prompt" },
  ];
  for (const candidate of candidates) {
    assert.equal(readPreparedReplay(capture.prompt, candidate), null, JSON.stringify(candidate));
  }
});
