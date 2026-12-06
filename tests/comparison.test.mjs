import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import { after, before, test } from "node:test";

const require = createRequire(import.meta.url);
const captures = require("./fixtures/prepared-replay.json");
const prompt = "Implement and export `uniqueInOrder(ids: string[]): string[]` in TypeScript. Return the distinct IDs in first-seen order and treat IDs as case-sensitive. Leave the input array unchanged. Return only the TypeScript source with no dependencies, Markdown fences, or explanation.";
const intervalPrompt = "Implement and export `totalCoveredMinutes(intervals: ReadonlyArray<readonly [number, number]>): number` in TypeScript. Each pair is a half-open interval [start, end) with integer endpoints and start ≤ end. Intervals may be unsorted, disjoint, overlapping, nested, duplicated, touching, or zero-length. Endpoints may be negative. Return the total number of minutes covered by the union, counting each covered minute once. Leave the input array and its pairs unchanged. Return only the TypeScript source with no dependencies, Markdown fences, or explanation.";
const model = "controlled-model";
const calls = [];
const savedRuns = new Map();
const writes = [];
let rejectWrite = false;
let loseVerdictConfirmation = false;
const supabase = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString());
  const url = new URL(request.url, "http://localhost");
  writes.push({ method: request.method, path: url.pathname, apikey: request.headers.apikey, body });
  if (rejectWrite) {
    response.writeHead(503).end();
    return;
  }
  if (request.method === "POST") {
    savedRuns.set(body.id, body);
    response.writeHead(201).end();
    return;
  }
  const run = savedRuns.get(url.searchParams.get("id")?.replace(/^eq\./, ""));
  if (run) Object.assign(run, body);
  response.setHeader("content-type", "application/json");
  response.end(loseVerdictConfirmation ? "" : JSON.stringify(run ? [{ id: run.id }] : []));
});
let highResponseStatus = "completed";
const provider = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString());
  calls.push({ path: request.url, authorization: request.headers.authorization, body });
  const { effort } = body.reasoning;
  const low = effort === "low";
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify({
    status: effort === "high" ? highResponseStatus : "completed",
    output: [
      { type: "reasoning" },
      { type: "message", role: "assistant", content: [{ type: "output_text", text: effort + " answer" }] },
    ],
    usage: low ? { input_tokens: 51, output_tokens: 23, output_tokens_details: { reasoning_tokens: 0 } } : { input_tokens: 51 },
  }));
});

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

let app;
let route;
let appLog = "";
let testRoot;
let buildRoot;

before(async () => {
  // Stage the application under an ignored directory so Next cannot modify the active dev build or its generated types.
  await mkdir(".next", { recursive: true });
  buildRoot = await realpath(".next");
  testRoot = await mkdtemp(join(buildRoot, "comparison-test-"));
  await Promise.all(["app", "lib", "next.config.ts", "package.json", "tsconfig.json"].map(
    (path) => cp(path, join(testRoot, path), { recursive: true }),
  ));
  await writeFile(join(testRoot, "lib/server/prepared-replay.json"), JSON.stringify({
    ...captures,
    "interval-coverage": {
      ...captures.deduplication,
      prompt: intervalPrompt,
      recommendation: { effort: "medium", rationale: "Recorded interval-coverage rationale." },
      attempts: [{ ...captures.deduplication.attempts[0], effort: "medium" }],
    },
  }));
  const providerPort = await listen(provider);
  const supabasePort = await listen(supabase);
  const portReservation = createServer();
  const appPort = await listen(portReservation);
  await new Promise((resolve) => portReservation.close(resolve));
  route = `http://127.0.0.1:${appPort}/api/comparison`;
  app = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "dev", "--webpack", "--hostname", "127.0.0.1", "--port", String(appPort)], {
    cwd: testRoot,
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      OPENAI_API_KEY: "controlled-key",
      OPENAI_MODEL: model,
      OPENAI_BASE_URL: `http://127.0.0.1:${providerPort}/v1`,
      SUPABASE_URL: `http://127.0.0.1:${supabasePort}`,
      SUPABASE_SECRET_KEY: "controlled-secret-key",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  app.stdout.on("data", (chunk) => { appLog += chunk; });
  app.stderr.on("data", (chunk) => { appLog += chunk; });
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (appLog.includes("Ready")) return;
    if (app.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail(`Next.js did not start.\n${appLog}`);
});

after(async () => {
  if (app && app.exitCode === null && app.signalCode === null) {
    const closed = once(app, "close");
    app.kill();
    await closed;
  }
  provider.closeAllConnections();
  await new Promise((resolve) => provider.close(resolve));
  supabase.closeAllConnections();
  await new Promise((resolve) => supabase.close(resolve));
  if (testRoot) {
    const resolved = await realpath(testRoot);
    assert.equal(dirname(resolved), buildRoot);
    assert.match(basename(resolved), /^comparison-test-/);
    await rm(resolved, { recursive: true });
  }
});

async function compare(mode, selection = {}) {
  return fetch(route, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode, ...selection }),
    signal: AbortSignal.timeout(60_000),
  }).catch((error) => {
    throw new Error(`Comparison request failed.\n${appLog}`, { cause: error });
  });
}

async function updateVerdict(runId, attempt, verdict) {
  return fetch(route, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ runId, attempt, verdict }),
    signal: AbortSignal.timeout(10_000),
  });
}

test("the comparison route sends the exact prepared prompt with only reasoning effort changed", async () => {
  const response = await compare("live");
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.mode, "live");
  assert.equal(result.model, model);
  assert.equal(result.prompt, prompt);
  assert.equal(result.recommendation.effort, "low");
  assert.match(result.recommendation.rationale, /deduplication/i);
  assert.equal(result.attempts.length, 2);
  assert.deepEqual(result.attempts.map(({ elapsedMs, ...attempt }) => {
    assert.ok(Number.isFinite(elapsedMs) && elapsedMs >= 0);
    return attempt;
  }), [
    { effort: "low", status: "completed", answer: "low answer", error: null, inputTokens: 51, outputTokens: 23, reasoningTokens: 0, verdict: "pending" },
    { effort: "high", status: "completed", answer: "high answer", error: null, inputTokens: 51, outputTokens: null, reasoningTokens: null, verdict: "pending" },
  ]);
  assert.equal(calls.length, 2);
  for (const [index, effort] of ["low", "high"].entries()) {
    assert.deepEqual(calls[index], {
      path: "/v1/responses",
      authorization: "Bearer controlled-key",
      body: { model, input: prompt, reasoning: { effort }, max_output_tokens: 4096, store: false },
    });
  }
});

test("the interval coverage preset uses medium and sends the exact spec prompt to both attempts", async () => {
  const previousCallCount = calls.length;
  const response = await compare("live", { promptId: "interval-coverage" });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.prompt, intervalPrompt);
  assert.equal(result.recommendation.effort, "medium");
  assert.match(result.recommendation.rationale, /interval union/i);
  assert.equal(result.status, "completed");
  assert.deepEqual(calls.slice(previousCallCount).map(({ body }) => body), [
    { model, input: intervalPrompt, reasoning: { effort: "medium" }, max_output_tokens: 4096, store: false },
    { model, input: intervalPrompt, reasoning: { effort: "high" }, max_output_tokens: 4096, store: false },
  ]);
});

test("a prepared Live comparison returns its saved run ID and records both outcomes", async () => {
  const previousWriteCount = writes.length;
  const response = await compare("live", { promptId: "interval-coverage" });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.match(result.runId, /^[\da-f-]{36}$/i);
  const [write] = writes.slice(previousWriteCount);
  assert.equal(writes.length, previousWriteCount + 1);
  assert.equal(write.method, "POST");
  assert.equal(write.path, "/rest/v1/comparison_runs");
  assert.equal(write.apikey, "controlled-secret-key");
  const run = savedRuns.get(result.runId);
  assert.ok(Number.isFinite(Date.parse(run.created_at)));
  assert.equal(run.prompt_source, "prepared");
  assert.equal(run.prompt_id, "interval-coverage");
  assert.equal(run.prompt, intervalPrompt);
  assert.equal(run.model, model);
  assert.deepEqual(run.recommendation, result.recommendation);
  assert.equal(run.status, "completed");
  const [{ verdict: recommendedVerdict, ...recommended }, { verdict: baselineVerdict, ...baseline }] = result.attempts;
  assert.deepEqual(run.recommended_attempt, recommended);
  assert.deepEqual(run.baseline_attempt, baseline);
  assert.equal(run.recommended_verdict, recommendedVerdict);
  assert.equal(run.baseline_verdict, baselineVerdict);
});

test("either verdict can be updated independently on a saved run", async () => {
  const { runId } = await (await compare("live")).json();
  const recommended = await updateVerdict(runId, "recommended", "pass");
  assert.equal(recommended.status, 200);
  assert.deepEqual(await recommended.json(), { runId, attempt: "recommended", verdict: "pass" });
  assert.equal(savedRuns.get(runId).baseline_verdict, "pending");
  const baseline = await updateVerdict(runId, "baseline", "fail");
  assert.equal(baseline.status, 200);
  assert.deepEqual(await baseline.json(), { runId, attempt: "baseline", verdict: "fail" });
  assert.equal(savedRuns.get(runId).recommended_verdict, "pass");
  assert.equal(savedRuns.get(runId).baseline_verdict, "fail");
});

test("a failed comparison save returns both answers and an explicit save error", async () => {
  const previousRunCount = savedRuns.size;
  rejectWrite = true;
  try {
    const response = await compare("live");
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.runId, null);
    assert.match(result.saveError, /run not saved/i);
    assert.deepEqual(result.attempts.map(({ answer }) => answer), ["low answer", "high answer"]);
    assert.equal(savedRuns.size, previousRunCount);
  } finally {
    rejectWrite = false;
  }
});

test("a rejected verdict update leaves the previous verdict in place", async () => {
  const { runId } = await (await compare("live")).json();
  assert.equal((await updateVerdict(runId, "recommended", "pass")).status, 200);
  rejectWrite = true;
  try {
    const response = await updateVerdict(runId, "recommended", "fail");
    assert.equal(response.status, 502);
    assert.match((await response.json()).error, /verdict not saved/i);
    assert.equal(savedRuns.get(runId).recommended_verdict, "pass");
  } finally {
    rejectWrite = false;
  }
});

test("an unreadable verdict confirmation reports uncertainty", async () => {
  const { runId } = await (await compare("live")).json();
  loseVerdictConfirmation = true;
  try {
    const response = await updateVerdict(runId, "recommended", "pass");
    assert.equal(response.status, 502);
    assert.match((await response.json()).error, /could not confirm/i);
    assert.equal(savedRuns.get(runId).recommended_verdict, "pass");
  } finally {
    loseVerdictConfirmation = false;
  }
});

test("verdict changes require a valid decision and an existing saved run", async () => {
  const { runId } = await (await compare("live")).json();
  const previousWriteCount = writes.length;
  assert.equal((await updateVerdict(runId, "recommended", "pending")).status, 400);
  assert.equal((await updateVerdict(runId, "unknown", "pass")).status, 400);
  assert.equal((await updateVerdict("invalid", "baseline", "pass")).status, 400);
  assert.equal(writes.length, previousWriteCount);
  assert.equal((await updateVerdict("731842c0-d57a-44b5-92ad-380b0d028ddb", "baseline", "pass")).status, 404);
});

test("custom prompts use the same selector and retain the submitted text", async () => {
  const examples = [
    [prompt, "low", /deduplication/i],
    [intervalPrompt, "medium", /interval union/i],
    ["  Remove duplicate IDs from an array, keeping their original order.\n", "low", /deduplication/i],
    ["Write a TypeScript function to deduplicate strings while preserving their original order.", "low", /deduplication/i],
    ["Please return each ID once, retaining its first position.", "low", /deduplication/i],
    ["Given unsorted time ranges, merge overlapping intervals and return the total covered minutes.", "medium", /interval union/i],
    ["Given a list of intervals, compute the total duration covered.", "medium", /interval union/i],
    ["Implement a parser for a simple expression language.", "high", /both attempts use high/i],
    ["Do something with duplicate IDs.", "high", /both attempts use high/i],
    ["Write an essay about how to remove duplicate IDs.", "high", /both attempts use high/i],
    ["Do not remove duplicate IDs.", "high", /both attempts use high/i],
    ["Calculate the total time spent validating intervals.", "high", /both attempts use high/i],
    ["Compute total coverage of closed intervals and benchmark the algorithm.", "high", /both attempts use high/i],
    ["Remove duplicate IDs and sort the remaining IDs.", "high", /both attempts use high/i],
    ["Remove duplicate IDs before writing a parser.", "high", /both attempts use high/i],
    ["Deduplicate the IDs.\nWrite a parser for arithmetic expressions.", "high", /both attempts use high/i],
    ["Remove duplicate IDs and calculate the total length covered by overlapping intervals.", "high", /both attempts use high/i],
  ];

  for (const [prompt, expectedEffort, rationale] of examples) {
    const previousCallCount = calls.length;
    const response = await compare("live", { prompt });
    assert.equal(response.status, 200, prompt);
    const result = await response.json();
    assert.equal(result.prompt, prompt);
    assert.equal(result.recommendation.effort, expectedEffort, prompt);
    assert.match(result.recommendation.rationale, rationale);
    assert.equal(result.saveError, null);
    const run = savedRuns.get(result.runId);
    assert.equal(run.prompt_source, "custom");
    assert.equal(run.prompt_id, null);
    assert.equal(run.prompt, prompt);
    assert.deepEqual(calls.slice(previousCallCount).map(({ body }) => body), [
      { model, input: prompt, reasoning: { effort: expectedEffort }, max_output_tokens: 4096, store: false },
      { model, input: prompt, reasoning: { effort: "high" }, max_output_tokens: 4096, store: false },
    ]);
  }
});

test("invalid prompt selections do not dispatch provider requests", async () => {
  const previousCallCount = calls.length;
  for (const selection of [{ prompt: " \n" }, { prompt: 42 }, { promptId: "unknown" }, { promptId: "deduplication", prompt }]) {
    assert.equal((await compare("live", selection)).status, 400);
  }
  assert.equal(calls.length, previousCallCount);
});

test("Mock mode returns labeled sample answers with unavailable measurements", async () => {
  const previousCallCount = calls.length;
  const previousWriteCount = writes.length;
  const response = await compare("mock");
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.mode, "mock");
  assert.equal(result.prompt, prompt);
  assert.equal(result.model, "gpt-6.2-sol");
  assert.equal(result.recommendation.effort, "low");
  assert.deepEqual(result.attempts.map((attempt) => attempt.effort), ["low", "high"]);
  for (const attempt of result.attempts) {
    assert.match(attempt.answer, /^export function uniqueInOrder/);
    assert.equal(attempt.status, "completed");
    assert.equal(attempt.verdict, "pending");
    for (const metric of ["elapsedMs", "inputTokens", "outputTokens", "reasoningTokens"]) {
      assert.equal(attempt[metric], null);
    }
  }
  assert.equal(calls.length, previousCallCount);
  assert.equal(writes.length, previousWriteCount);
  assert.equal("runId" in result, false);
});

test("Replay falls back to an illustrative interval-coverage pair when the capture is incomplete", async () => {
  const previousCallCount = calls.length;
  const previousWriteCount = writes.length;
  const response = await compare("replay", { promptId: "interval-coverage" });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.mode, "mock");
  assert.equal(result.prompt, intervalPrompt);
  assert.deepEqual(result.attempts.map(({ effort }) => effort), ["medium", "high"]);
  for (const attempt of result.attempts) {
    assert.match(attempt.answer, /^export function totalCoveredMinutes/);
    assert.equal(attempt.verdict, "pending");
    for (const metric of ["elapsedMs", "inputTokens", "outputTokens", "reasoningTokens"]) {
      assert.equal(attempt[metric], null);
    }
  }
  assert.equal("capturedAt" in result, false);
  assert.equal("runId" in result, false);
  assert.equal(calls.length, previousCallCount);
  assert.equal(writes.length, previousWriteCount);
});

test("Replay returns the original capture without contacting the provider or saving a run", async () => {
  const previousCallCount = calls.length;
  const previousWriteCount = writes.length;
  const response = await compare("replay", { promptId: "deduplication" });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ...captures.deduplication, mode: "replay" });
  assert.equal(calls.length, previousCallCount);
  assert.equal(writes.length, previousWriteCount);
});

test("a partial failure preserves the available answers and a retry runs a new pair", async () => {
  const previousCallCount = calls.length;
  highResponseStatus = "incomplete";
  try {
    const response = await compare("live");
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.status, "inconclusive");
    assert.equal(result.attempts[0].status, "completed");
    assert.equal(result.attempts[0].answer, "low answer");
    assert.equal(result.attempts[1].status, "failed");
    assert.equal(result.attempts[1].answer, "high answer");
    assert.equal(result.attempts[1].inputTokens, 51);
    assert.match(result.attempts[1].error, /complete the answer/);
    const run = savedRuns.get(result.runId);
    assert.equal(run.status, "inconclusive");
    const { verdict, ...baseline } = result.attempts[1];
    assert.deepEqual(run.baseline_attempt, baseline);
    assert.equal(run.baseline_verdict, verdict);
  } finally {
    highResponseStatus = "completed";
  }

  const retry = await compare("live");
  assert.equal(retry.status, 200);
  const result = await retry.json();
  assert.equal(result.status, "completed");
  assert.deepEqual(result.attempts.map(({ status, answer }) => ({ status, answer })), [
    { status: "completed", answer: "low answer" },
    { status: "completed", answer: "high answer" },
  ]);
  assert.deepEqual(calls.slice(previousCallCount).map(({ body }) => [body.input, body.reasoning.effort]), [
    [prompt, "low"], [prompt, "high"], [prompt, "low"], [prompt, "high"],
  ]);
});
