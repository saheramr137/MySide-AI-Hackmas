/*
 * Asks the real model every question in the scenarios about tables. Opt-in, paid from the free quota, and never in CI:
 *   npm run agent:datasets -- rpm=10            all
 *   npm run agent:datasets -- rpm=10 overdue    those with this word in their name
 *   npm run agent:datasets -- rpm=10 held-out   those about the tables that were kept back, once
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  ModelError,
  type AgentModel,
  type RunMetrics,
  type Step,
} from "../../src/modules/agent/workflow.js";
import { runQueryAgent, type QueryAnswer } from "../../src/modules/datasets/query-agent.js";
import { isRight, scenarios, TODAY, type Scenario } from "../datasets/scenarios.js";
import { RESERVED_TODAY, reservedScenarios } from "../datasets/reserved-scenarios.js";
import {
  isHopeless,
  judge,
  summarizeUsage,
  summarizeVerdicts,
  type Verdict,
} from "./evaluation.js";
import { startLive } from "./session.js";

/** Of all runs together. The file keeps the count, so a new run cannot start again from zero. */
const MAX_ATTEMPTS = 100;
const MAX_PER_MINUTE = 10;
/** Dollars for a million tokens. */
const PRICES = { input: 0.3, output: 2.5 };
const FOLDER = new URL("../../test-results/", import.meta.url);
const LEDGER = new URL("dataset-attempts.json", FOLDER);

const { name: modelName, perMinute, words, print, pacer, traces } = startLive();
if (perMinute > MAX_PER_MINUTE) throw new Error(`Use at most rpm=${MAX_PER_MINUTE}`);

mkdirSync(FOLDER, { recursive: true });
let attempts = readAttempts();
function readAttempts(): number {
  let text: string;
  try {
    text = readFileSync(LEDGER, "utf8");
  } catch {
    return 0;
  }
  const { attempts: count } = JSON.parse(text) as { attempts: unknown };
  if (!Number.isInteger(count)) throw new Error("The count of attempts cannot be read");
  return count as number;
}
let isCut = false;
const model: AgentModel = (request) => {
  if (attempts >= MAX_ATTEMPTS) {
    isCut = true;
    return Promise.reject(new ModelError("quota_exhausted"));
  }
  // Counted before it is sent, so that a crash cannot lose it.
  writeFileSync(LEDGER, JSON.stringify({ attempts: ++attempts }));
  return pacer.model(request);
};

const isHeldOut = words[0] === "held-out";
const today = isHeldOut ? RESERVED_TODAY : TODAY;
const chosen = isHeldOut
  ? reservedScenarios
  : scenarios.filter(({ name }) => words.length === 0 || words.some((word) => name.includes(word)));

interface Outcome {
  name: string;
  verdict: Verdict;
  language: Scenario["language"];
  request: string;
  answer?: QueryAnswer;
  metrics?: RunMetrics;
  /** Every call and what was said about it. The tables are synthetic, so it can be kept. */
  steps?: Step[];
  /** What was refused or doubted on the way. */
  corrections: string[];
}
const outcomes: Outcome[] = [];
let isOver = false;
print(`${modelName}, ${chosen.length} scenarios, ${attempts} of ${MAX_ATTEMPTS} attempts used`);

for (const scenario of chosen) {
  const { name, language, request, access, earlier, previousPlan } = scenario;
  const about = { name, language, request };
  if (isOver) {
    outcomes.push({ ...about, verdict: "not run", corrections: [] });
    continue;
  }
  await pacer.ready();
  let metrics: RunMetrics | undefined;
  const run = await runQueryAgent(
    model,
    request,
    { access, today, timeZone: "Africa/Cairo", ...(earlier && { earlier }), previousPlan },
    { ...traces, report: (one) => (metrics = one) },
  ).catch((error: unknown) => {
    // A failure of the provider is reported in the metrics. Anything else is a mistake of ours.
    if (!metrics || metrics.outcome === "failed") throw error;
    return null;
  });
  if (!metrics) throw new Error("no metrics");
  const verdict = isCut ? "not run" : judge(run && isRight(run.answer, scenario), metrics);
  const corrections = (run?.steps ?? []).flatMap(({ observations }) =>
    observations.flatMap((one) => {
      const { error, confirm } = one as { error?: string; confirm?: string };
      return error ?? confirm ?? [];
    }),
  );
  outcomes.push({
    ...about,
    verdict,
    ...(run && { answer: run.answer, steps: run.steps }),
    metrics,
    corrections,
  });
  isOver = isCut || isHopeless(metrics);
  print(
    `${verdict}: ${name} (${metrics.attempts} attempts, ${metrics.latencyMs} ms) ${corrections.join(", ")}`,
  );
  if (verdict === "semantic failure") {
    print(`  asked: ${request}`);
    print(`  wanted: ${JSON.stringify(scenario.expect)}`);
    print(`  got: ${JSON.stringify(run?.answer)}`);
  }
}

const runs = outcomes.flatMap(({ metrics }) => metrics ?? []);
const tokens = (key: "inputTokens" | "outputTokens") =>
  runs.reduce((sum, metrics) => sum + metrics[key], 0);
const cost =
  (tokens("inputTokens") * PRICES.input + tokens("outputTokens") * PRICES.output) / 1_000_000;
const summary = [
  ...summarizeVerdicts(outcomes),
  ...summarizeUsage(runs),
  `Cost at list prices: $${cost.toFixed(4)}, $${(cost / Math.max(1, runs.length)).toFixed(5)} for each request`,
  `Attempts of all runs together: ${attempts} of ${MAX_ATTEMPTS}`,
];
print(`\n${summary.join("\n")}`);
const file = `datasets-${isHeldOut ? "held-out-" : ""}${new Date().toISOString().replaceAll(":", "-")}.json`;
writeFileSync(
  new URL(file, FOLDER),
  JSON.stringify({ model: modelName, summary, outcomes }, null, 2),
);
print(`Report: test-results/${file}`);
if (outcomes.some(({ verdict }) => verdict !== "passed")) process.exitCode = 1;
