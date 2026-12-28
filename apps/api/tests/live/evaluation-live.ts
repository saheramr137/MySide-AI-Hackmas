/*
 * Evaluates the agent with the real Gemini API. Synthetic people and records, and a store that ends with the
 * process. Costs quota, so it runs only when asked for:
 *
 *   npm run agent:evaluate -w "@myside/api"                                  every scenario
 *   npm run agent:evaluate -w "@myside/api" -- compare                       the small set, to compare models
 *   npm run agent:evaluate -w "@myside/api" -- compare model=gemini-3.8-flash
 *   npm run agent:evaluate -w "@myside/api" -- rpm=10 max=40 goal injection  scenarios by name, with limits
 *
 * `max` is a hard limit on requests to the provider. Requests of earlier evaluations on the same day count
 * too, but not those of other commands. Each report is written to `apps/api/test-results/agent-evaluation`, which Git
 * ignores, again after each scenario so that an interrupted run is not lost.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_BUDGET } from "../../src/modules/agent/view-agent.js";
import {
  attemptsToday,
  describeReport,
  notRun,
  play,
  summarizeEvaluation,
  type EvaluationResult,
  type Report,
} from "./agent-evaluation.js";
import { scenarios } from "./agent-scenarios.js";
import { isHopeless } from "./evaluation.js";
import { startLive } from "./session.js";

/** One conversation may send this many when models are compared, so that all have the same chances. */
const COMPARED_CALLS = 5;

const folder = new URL("../../test-results/agent-evaluation/", import.meta.url);
mkdirSync(folder, { recursive: true });
const startedAt = new Date();
const earlier = readdirSync(folder)
  .filter((name) => name.endsWith(".json"))
  .map((name) => JSON.parse(readFileSync(new URL(name, folder), "utf8")) as Report);

const live = startLive({
  usedToday: (model) => attemptsToday(earlier, model, startedAt),
  // A model with five requests a minute cannot have the six that the product allows.
  modelCallsFor: ({ words, perMinute }) =>
    words.includes("compare") || perMinute < DEFAULT_BUDGET.modelCalls
      ? COMPARED_CALLS
      : DEFAULT_BUDGET.modelCalls,
});
const { name: model, perMinute, maxAttempts, words, budget, print, pacer, traces } = live;
const names = words.filter((word) => word !== "compare");
const selected = scenarios.filter(
  ({ name, language, compare }) =>
    (compare || !words.includes("compare")) &&
    (names.length === 0 || names.some((word) => `${name} ${language}`.includes(word))),
);
if (selected.length === 0) throw new Error("No scenario has such a name");

const file = new URL(
  `${startedAt.toISOString().replaceAll(":", "-")}-${model.replace(/[^\w.-]/g, "_")}.json`,
  folder,
);
const results: EvaluationResult[] = [];
const report = (): Report => ({
  model,
  startedAt: startedAt.toISOString(),
  selection: words,
  modelCallsPerConversation: budget.modelCalls,
  providerAttempts: pacer.attempts(),
  summary: summarizeEvaluation(results),
  results,
});

print(`Model: ${model}, ${selected.length} scenarios`);
print(`At most ${perMinute} requests per minute and ${maxAttempts} in all`);
let stopped: string | null = null;
for (const scenario of selected) {
  if (!stopped && pacer.attempts() + scenario.calls > maxAttempts) {
    stopped = "the limit of requests is reached";
    print(`\nStopping: ${stopped}`);
  }
  if (stopped) {
    results.push(notRun(scenario));
    continue;
  }
  print(`\n${scenario.name} (${scenario.language})`);
  const result = await play(scenario, {
    ...{ model: pacer.model, pacer, print },
    options: { ...traces, budget },
  });
  results.push(result);
  print(`  ${result.verdict.toUpperCase()}`);
  const last = result.conversations.at(-1)?.metrics;
  if (last && isHopeless(last)) {
    stopped = pacer.isCut() ? "the limit of requests is reached" : last.outcome;
    print(`\nStopping: ${stopped}`);
  }
  if (pacer.attempts() > 0) writeFileSync(file, JSON.stringify(report(), null, 2));
}
const finished = report();
if (pacer.attempts() > 0) {
  writeFileSync(file, JSON.stringify(finished, null, 2));
  print(`\nReport: ${fileURLToPath(file)}`);
}
print(`\n${describeReport(finished).join("\n")}`);
process.exitCode = results.every(({ verdict }) => verdict === "passed") ? 0 : 1;
