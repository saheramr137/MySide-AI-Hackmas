/* What every live check needs: the real model, pacing and traces. It refuses to run in CI. */
import { loadEnv } from "../../src/config/env.js";
import {
  createGeminiModel,
  DEFAULT_GEMINI_MODEL,
} from "../../src/integrations/gemini/gemini-model.js";
import { DEFAULT_BUDGET, type AgentOptions } from "../../src/modules/agent/view-agent.js";
import type { FailureTrace, StepTrace } from "../../src/modules/agent/workflow.js";
import { createPacer, readSettings, type LiveSettings } from "./evaluation.js";

/**
 * Reads the key and the arguments: `model=`, `rpm=`, `max=`, `--trace`, and words that select cases by name.
 * `modelCallsFor` can give one conversation fewer requests than the product does.
 */
export function startLive({
  usedToday,
  modelCallsFor = () => DEFAULT_BUDGET.modelCalls,
}: {
  usedToday?: (model: string) => number;
  modelCallsFor?: (settings: LiveSettings) => number;
} = {}) {
  if (process.env.CI) throw new Error("Live checks do not run in CI");
  const env = loadEnv();
  const { GEMINI_API_KEY: apiKey, GEMINI_MODEL: defaultModel = DEFAULT_GEMINI_MODEL } = env;
  const { GOOGLE_GEMINI_BASE_URL: baseUrl, GOOGLE_GENAI_API_VERSION: apiVersion } = env;
  if (!apiKey) throw new Error("Set GEMINI_API_KEY in the root .env file");
  const settings = readSettings(process.argv.slice(2), defaultModel, usedToday);
  const { model: name, perMinute, maxAttempts, words } = settings;
  const budget = { ...DEFAULT_BUDGET, modelCalls: modelCallsFor(settings) };
  const isTracing = process.argv.includes("--trace");
  /** Nothing here should hold the key. This makes sure of it. */
  const print = (text: string) => console.log(text.replaceAll(apiKey, "[key]"));

  function showStep({ iteration, latencyMs, inputTokens, outputTokens, ...step }: StepTrace) {
    print(`  step ${iteration} (${latencyMs} ms, ${inputTokens} in, ${outputTokens} out)`);
    if (step.calls.length === 0) print(`    no tool call: ${JSON.stringify(step.observations[0])}`);
    step.calls.forEach(({ tool, input }, index) => {
      const seen = step.observations[index];
      const { error, confirm } = (seen ?? {}) as { error?: string; confirm?: string };
      const outcome = error
        ? `refused (${error})`
        : confirm
          ? `to confirm (${confirm})`
          : "accepted";
      print(`    ${tool} ${JSON.stringify(input)}`);
      print(`      ${outcome}: ${JSON.stringify(seen)}`);
    });
  }

  function showFailure(failure: FailureTrace) {
    const { iteration, attempt, kind, status, retryable, retryAfterMs, latencyMs, waitMs } =
      failure;
    print(`  step ${iteration}, attempt ${attempt} failed: ${kind} (${latencyMs} ms)`);
    print(
      `    HTTP ${status ?? "none"}, ${retryable ? "retryable" : "permanent"}, ` +
        `retry after: ${retryAfterMs === undefined ? "not given" : `${retryAfterMs} ms`}, ` +
        (waitMs === null ? "giving up" : `trying again in ${waitMs} ms`),
    );
  }

  const pacer = createPacer(createGeminiModel({ apiKey, model: name, baseUrl, apiVersion }), {
    perMinute,
    perRun: budget.modelCalls,
    maxAttempts,
    onWait: (ms) => print(`\nWaiting ${Math.ceil(ms / 1_000)} s to stay within ${perMinute} rpm`),
  });
  /** For `AgentOptions`. */
  const traces: Pick<AgentOptions, "trace" | "traceFailure"> = isTracing
    ? { trace: showStep, traceFailure: showFailure }
    : {};
  return { name, perMinute, maxAttempts, words, budget, print, pacer, traces };
}
