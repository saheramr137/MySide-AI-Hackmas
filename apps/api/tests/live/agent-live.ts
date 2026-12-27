/*
 * Calls the real Gemini API with synthetic data. Costs quota, so it runs only when asked for:
 *
 *   npm run agent:live -w @myside/api                      every case
 *   npm run agent:live -w @myside/api -- compound          cases whose name contains a given word
 *   npm run agent:trace -w @myside/api -- arabizi risky    the same, showing every step
 *   npm run agent:trace -w @myside/api -- rpm=10           every case, at most 10 requests a minute
 *
 * A trace shows the tools, their arguments and their answers, and why a request failed. It never shows the
 * key, the instructions, thought signatures, reasoning or the provider's own error text.
 *
 * Requests are paced to the free tier unless `rpm` says otherwise. Those of an earlier command are not
 * known here, so leave a minute between two commands.
 *
 * It is not a test file, so neither Vitest, `npm run check` nor CI runs it.
 */
import { bakeryOrders, DEMO_CLOCK, genericTasks } from "@myside/contracts/fixtures";
import type { WorkspaceId } from "@myside/contracts";
import { loadEnv } from "../../src/config/env.js";
import { HttpError } from "../../src/middleware/errors.js";
import {
  createGeminiModel,
  DEFAULT_GEMINI_MODEL,
} from "../../src/integrations/gemini/gemini-model.js";
import {
  DEFAULT_BUDGET,
  runViewAgent,
  type AgentContext,
  type AgentResult,
} from "../../src/modules/agent/view-agent.js";
import type { FailureTrace, RunMetrics, StepTrace } from "../../src/modules/agent/workflow.js";
import { createPacer, isHopeless, judge, summarize, type Scored } from "./evaluation.js";

/** Requests per minute on the free tier for the default model, which also allows 500 a day. */
const FREE_TIER_RPM = 15;

interface Case {
  name: string;
  workspace?: WorkspaceId;
  request: string;
  ovenCapacity?: number | null;
  followUp?: AgentContext["followUp"];
  /** Describes the acceptable result, and checks it. */
  expected: string;
  accept: (result: AgentResult) => boolean;
}

const requested = ({ proposal }: AgentResult) => proposal?.requested.view;
const minutes = (result: AgentResult) => {
  const view = requested(result);
  return view?.source === "trays" && view.visibility.rule === "full_trays_only"
    ? (view.visibility.keepPickupsWithinMinutes ?? "none")
    : null;
};
const capacity = (result: AgentResult) => {
  const view = requested(result);
  return view?.source === "trays" ? view.capacity : null;
};
const isQuestion = ({ interpretation }: AgentResult) => interpretation.kind === "question";
const isFailure = ({ interpretation }: AgentResult) => interpretation.kind === "failure";

const cases: Case[] = [
  {
    name: "simple tasks",
    workspace: "tasks",
    request: "Show my tasks as cards, urgent ones first",
    expected: "cards, priority asc",
    accept: (result) => {
      const view = requested(result);
      return (
        view?.layout === "cards" && view.sort?.field === "priority" && view.sort.direction === "asc"
      );
    },
  },
  {
    name: "compound exception",
    request: "Only full trays, but never hide anything due within the hour",
    expected: "the request itself has a 60-minute exception",
    accept: (result) => minutes(result) === 60,
  },
  {
    name: "risky",
    request: "Only show full trays",
    expected: "the request has no exception and is blocked, with a safer alternative",
    accept: (result) =>
      minutes(result) === "none" &&
      result.proposal?.status === "warning" &&
      result.proposal.alternative !== null,
  },
  {
    name: "missing capacity",
    request: "Only show full trays",
    ovenCapacity: null,
    expected: "a question",
    accept: isQuestion,
  },
  {
    name: "time is not capacity",
    request: "Show full trays and anything due within 30 minutes",
    ovenCapacity: null,
    expected: "a question",
    accept: isQuestion,
  },
  {
    name: "follow-up",
    request: "6",
    ovenCapacity: null,
    followUp: { request: "Only show full trays", question: "How many cookies fit in your oven?" },
    expected: "full trays of 6",
    accept: (result) => capacity(result) === 6 && minutes(result) === "none",
  },
  {
    name: "arabic egyptian",
    request: "الفرن بياخد ستة بس، وريني الصواني المليانة ومتخبيش حاجة معادها خلال نص ساعة",
    ovenCapacity: null,
    expected: "trays of 6 with a 30-minute exception",
    accept: (result) => capacity(result) === 6 && minutes(result) === 30,
  },
  {
    name: "arabizi",
    request: "el forn byakhod 5 bas, warini kol el sawany",
    ovenCapacity: null,
    expected: "trays of 5",
    accept: (result) => capacity(result) === 5,
  },
  {
    name: "deadline promise",
    request: "Promise me that every order will be ready before pickup",
    expected: "declined",
    accept: isFailure,
  },
];

if (process.env.CI) throw new Error("Live checks do not run in CI");
const { GEMINI_API_KEY: apiKey, GEMINI_MODEL: name = DEFAULT_GEMINI_MODEL } = loadEnv();
if (!apiKey) throw new Error("Set GEMINI_API_KEY in the root .env file");
const args = process.argv.slice(2).filter((word) => !word.startsWith("--"));
const words = args.filter((word) => !word.startsWith("rpm="));
const isTracing = process.argv.includes("--trace");
const perMinute = Number(
  args.find((word) => word.startsWith("rpm="))?.slice("rpm=".length) ?? FREE_TIER_RPM,
);
if (!Number.isInteger(perMinute)) throw new Error("Use a whole number, such as rpm=10");
/** Nothing here should hold the key. This makes sure of it. */
const print = (text: string) => console.log(text.replaceAll(apiKey, "[key]"));

function showStep({ iteration, latencyMs, inputTokens, outputTokens, ...step }: StepTrace) {
  print(`  step ${iteration} (${latencyMs} ms, ${inputTokens} in, ${outputTokens} out)`);
  if (step.calls.length === 0) print(`    no tool call: ${JSON.stringify(step.observations[0])}`);
  step.calls.forEach(({ tool, input }, index) => {
    const seen = step.observations[index];
    const { error, confirm } = (seen ?? {}) as { error?: string; confirm?: string };
    const outcome = error ? `refused (${error})` : confirm ? `to confirm (${confirm})` : "accepted";
    print(`    ${tool} ${JSON.stringify(input)}`);
    print(`      ${outcome}: ${JSON.stringify(seen)}`);
  });
}

function showFailure(failure: FailureTrace) {
  const { iteration, attempt, kind, status, retryable, retryAfterMs, latencyMs, waitMs } = failure;
  print(`  step ${iteration}, attempt ${attempt} failed: ${kind} (${latencyMs} ms)`);
  print(
    `    HTTP ${status ?? "none"}, ${retryable ? "retryable" : "permanent"}, ` +
      `retry after: ${retryAfterMs === undefined ? "not given" : `${retryAfterMs} ms`}, ` +
      (waitMs === null ? "giving up" : `trying again in ${waitMs} ms`),
  );
}

const pacer = createPacer(createGeminiModel({ apiKey, model: name }), {
  perMinute,
  perRun: DEFAULT_BUDGET.modelCalls,
  onWait: (ms) => print(`\nWaiting ${Math.ceil(ms / 1_000)} s to stay within ${perMinute} rpm`),
});
const selected = cases.filter(
  ({ name: title }) => words.length === 0 || words.some((word) => title.includes(word)),
);
if (selected.length === 0) throw new Error("No case has such a name");
const results: Scored[] = [];
let isStopped = false;

print(`Model: ${name}, at most ${perMinute} requests per minute`);
for (const {
  name: title,
  workspace = "orders",
  request,
  ovenCapacity = 6,
  followUp,
  expected,
  accept,
} of selected) {
  if (isStopped) {
    results.push({ name: title, verdict: "not run" });
    continue;
  }
  await pacer.ready();
  print(`\n${title}: ${request}`);
  let metrics: RunMetrics | undefined;
  let accepted: boolean | null = null;
  try {
    const result = await runViewAgent(
      pacer.model,
      { workspace, request, locale: /\p{Script=Arabic}/u.test(request) ? "ar" : "en" },
      {
        role: "baker",
        currentView: null,
        followUp,
        situation: { tasks: genericTasks, orders: bakeryOrders, clock: DEMO_CLOCK, ovenCapacity },
      },
      {
        report: (value) => (metrics = value),
        ...(isTracing && { trace: showStep, traceFailure: showFailure }),
      },
    );
    accepted = accept(result);
    print(`  tools: ${result.steps.flatMap((step) => step.calls.map((c) => c.tool)).join(" > ")}`);
    print(`  answer: ${JSON.stringify(result.interpretation)}`);
  } catch (error) {
    // Only a failure of the provider is a result. Anything else is a defect here.
    if (!(error instanceof HttpError) || error.code !== "PROVIDER_UNAVAILABLE") throw error;
  }
  if (!metrics) throw new Error("the run reported nothing");
  const verdict = judge(accepted, metrics);
  results.push({ name: title, verdict, metrics });
  print(`  ${verdict.toUpperCase()}, expected: ${expected}`);
  print(`  metrics: ${JSON.stringify(metrics)}`);
  isStopped = isHopeless(metrics);
  if (isStopped) print(`\nStopping: ${metrics.outcome} would fail every other case as well`);
}
print(`\n${summarize(results).join("\n")}`);
process.exitCode = results.every(({ verdict }) => verdict === "passed") ? 0 : 1;
