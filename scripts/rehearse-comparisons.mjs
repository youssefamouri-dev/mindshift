import { existsSync } from "node:fs";
import { open, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { preparedPrompts, recommendEffort } from "../lib/prepared-comparison.mjs";
import { readOpenAIConfig, runAttempt } from "../lib/server/openai-attempt.mjs";
import { readPreparedReplay } from "../lib/server/prepared-replay.mjs";
import { reviewAnswer } from "./review-prepared-answer.mjs";

const pairCount = 3;
const metrics = ["elapsedMs", "outputTokens"];

export async function runRehearsal(model, attempt) {
  const results = {};
  for (const [id, prompt] of Object.entries(preparedPrompts)) {
    const recommendation = recommendEffort(prompt);
    const pairs = [];
    for (let index = 0; index < pairCount; index += 1) {
      const order = index % 2 === 0 ? ["recommended", "baseline"] : ["baseline", "recommended"];
      const efforts = { recommended: recommendation.effort, baseline: "high" };
      const sides = {};
      for (const side of order) {
        sides[side] = await attempt(prompt, efforts[side]);
      }
      const attempts = [sides.recommended, sides.baseline];
      pairs.push({
        order,
        status: attempts.every(({ status }) => status === "completed") ? "completed" : "inconclusive",
        capturedAt: new Date().toISOString(),
        model,
        prompt,
        recommendation,
        attempts,
      });
    }
    results[id] = pairs;
  }
  return results;
}

export function reviewRehearsal(results) {
  const report = { prompts: {}, captures: {} };
  for (const [id, prompt] of Object.entries(preparedPrompts)) {
    const pairs = (results[id] ?? []).map((pair) => ({
      ...pair,
      attempts: pair.attempts.map((attempt) => {
        const review = attempt.status === "completed" ? reviewAnswer(id, attempt.answer) : null;
        return { ...attempt, verdict: review?.verdict ?? "unavailable", review };
      }),
    }));
    const medians = Object.fromEntries(metrics.map((metric) => [metric, {
      recommended: median(pairs, 0, metric),
      baseline: median(pairs, 1, metric),
    }]));
    const captures = pairs.flatMap((pair, index) => {
      const attempts = results[id][index].attempts.map((attempt, side) => ({
        ...attempt,
        verdict: pair.attempts[side].verdict,
      }));
      const replay = readPreparedReplay(prompt, { ...pair, attempts });
      return replay ? [replay] : [];
    });
    const capture = captures.find(({ attempts }) => attempts.every(({ verdict }) => verdict === "pass")) ?? captures[0];
    if (capture) report.captures[id] = capture;

    const missingEvidence = [];
    if (pairs.length !== pairCount) missingEvidence.push("Expected three rehearsal pairs.");
    for (const [index, pair] of pairs.entries()) {
      if (pair.attempts.some(({ status }) => status !== "completed")) {
        missingEvidence.push(`Pair ${index + 1} has an incomplete answer.`);
      }
    }
    for (const [metric, sides] of Object.entries(medians)) {
      for (const [side, value] of Object.entries(sides)) {
        if (value === null) missingEvidence.push(`${side} ${metric} median requires three completed measurements.`);
      }
    }
    if (!capture) missingEvidence.push("No complete measured pair is available for Replay.");

    const allAnswersPass = pairs.length === pairCount && pairs.every(
      ({ attempts }) => attempts.length === 2 && attempts.every(({ verdict }) => verdict === "pass"),
    );
    const comparable = pairs.length === pairCount && pairs.every(
      ({ model, recommendation }) => model === pairs[0].model && recommendation.effort === recommendEffort(prompt).effort,
    );
    if (pairs.length === pairCount && !comparable) missingEvidence.push("Model or recommended effort changed between pairs.");
    const supportsLowerEffort = comparable && allAnswersPass && captures.length === pairCount && Object.values(medians).some(
      ({ recommended, baseline }) => recommended !== null && baseline !== null && recommended < baseline,
    );
    report.prompts[id] = { pairs, medians, allAnswersPass, supportsLowerEffort, missingEvidence };
  }
  return report;
}

function median(pairs, side, metric) {
  const values = pairs.map(({ attempts }) => attempts[side].status === "completed" ? attempts[side][metric] : null);
  if (values.length !== pairCount || !values.every((value) => Number.isSafeInteger(value) && value >= 0)) return null;
  return values.sort((a, b) => a - b)[1];
}

async function main() {
  const { positionals: [command, path], values } = parseArgs({
    allowPositionals: true,
    options: { output: { type: "string" } },
  });
  if (command === "collect" && path && !values.output) {
    for (const envPath of [".env.local", ".env"]) {
      if (existsSync(envPath)) process.loadEnvFile(envPath);
    }
    const { apiKey, model, endpoint } = readOpenAIConfig();
    if (!apiKey) throw new Error("OpenAI credentials are unavailable.");
    const file = await open(path, "wx");
    try {
      const results = await runRehearsal(model, (prompt, effort) => runAttempt(apiKey, endpoint, model, prompt, effort));
      await file.writeFile(`${JSON.stringify(results, null, 2)}\n`);
    } finally {
      await file.close();
    }
    return;
  }
  if (command === "review" && path) {
    const report = reviewRehearsal(JSON.parse(await readFile(path, "utf8")));
    const json = `${JSON.stringify(report, null, 2)}\n`;
    if (values.output) await writeFile(values.output, json, { flag: "wx" });
    else process.stdout.write(json);
    return;
  }
  throw new Error("Usage: node scripts/rehearse-comparisons.mjs collect <raw.json> | review <raw.json> [--output <report.json>]");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
