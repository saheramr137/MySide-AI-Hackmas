/*
 * Checks with the real Gemini API whether the model understands requests about memory. Synthetic people and
 * tasks, and a store that ends with the process. Costs quota, so it runs only when asked for:
 *
 *   npm run agent:memory -w "@myside/api"                         every scenario
 *   npm run agent:memory:trace -w "@myside/api" -- rpm=10         the same with every step, at most 10 rpm
 *   npm run agent:memory:trace -w "@myside/api" -- rpm=10 arabic  scenarios whose name contains a word
 *
 * The code judges every answer; no model does. See `session.ts` for the limits and what a trace leaves out.
 */
import { isHopeless, summarizeUsage, summarizeVerdicts } from "./evaluation.js";
import { play, scenarios, summarizeMeasures, type ScenarioResult } from "./memory-scenarios.js";
import { startLive } from "./session.js";

const { name: model, perMinute, words, print, pacer, traces } = startLive();
const selected = scenarios.filter(
  ({ name }) => words.length === 0 || words.some((word) => name.includes(word)),
);
if (selected.length === 0) throw new Error("No scenario has such a name");

print(`Model: ${model}, at most ${perMinute} requests per minute`);
const results: ScenarioResult[] = [];
let isStopped = false;
for (const scenario of selected) {
  const { name, measures } = scenario;
  if (isStopped) {
    results.push({
      name,
      verdict: "not run",
      checks: [],
      unreached: [...measures],
      runs: [],
      sentBack: [],
    });
    continue;
  }
  print(`\n${name}`);
  const result = await play(scenario, {
    ...{ model: pacer.model, ready: pacer.ready },
    ...{ options: traces, print },
  });
  results.push(result);
  const last = result.runs.at(-1);
  print(`  ${result.verdict.toUpperCase()}${last ? `, last run: ${last.outcome}` : ""}`);
  isStopped = last !== undefined && isHopeless(last);
  if (isStopped) print("\nStopping: every other scenario would fail in the same way");
}

const runs = results.flatMap((result) => result.runs);
print(`\n${summarizeVerdicts(results).join("\n")}`);
print(`\n${summarizeMeasures(results).join("\n")}`);
const sentBack = results.flatMap((result) => result.sentBack);
print(`Calls that the code sent back: ${sentBack.length} ${[...new Set(sentBack)].join(", ")}`);
print(`\nConversations: ${runs.length}\n${summarizeUsage(runs).join("\n")}`);
process.exitCode = results.every(({ verdict }) => verdict === "passed") ? 0 : 1;
