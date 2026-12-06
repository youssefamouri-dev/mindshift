import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import { after, before, test } from "node:test";

const require = createRequire(import.meta.url);
const prompt = "Implement and export `uniqueInOrder(ids: string[]): string[]` in TypeScript. Return the distinct IDs in first-seen order and treat IDs as case-sensitive. Leave the input array unchanged. Return only the TypeScript source with no dependencies, Markdown fences, or explanation.";
const model = "controlled-model";
const calls = [];
let highResponseStatus = "completed";
const provider = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString());
  calls.push({ path: request.url, authorization: request.headers.authorization, body });
  const low = body.reasoning.effort === "low";
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify({
    status: low ? "completed" : highResponseStatus,
    output: [
      { type: "reasoning" },
      { type: "message", role: "assistant", content: [{ type: "output_text", text: low ? "low answer" : "high answer" }] },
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
  const providerPort = await listen(provider);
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
  if (testRoot) {
    const resolved = await realpath(testRoot);
    assert.equal(dirname(resolved), buildRoot);
    assert.match(basename(resolved), /^comparison-test-/);
    await rm(resolved, { recursive: true });
  }
});

async function compare(mode) {
  return fetch(route, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode }),
    signal: AbortSignal.timeout(60_000),
  }).catch((error) => {
    throw new Error(`Comparison request failed.\n${appLog}`, { cause: error });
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

test("Mock mode returns labeled sample answers with unavailable measurements", async () => {
  const previousCallCount = calls.length;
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
});

test("an incomplete provider response retains any returned text and usage", async () => {
  highResponseStatus = "incomplete";
  try {
    const response = await compare("live");
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.attempts[0].status, "completed");
    assert.equal(result.attempts[1].status, "failed");
    assert.equal(result.attempts[1].answer, "high answer");
    assert.equal(result.attempts[1].inputTokens, 51);
    assert.match(result.attempts[1].error, /complete the answer/);
  } finally {
    highResponseStatus = "completed";
  }
});
