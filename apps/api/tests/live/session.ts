/* What every live check needs: the real model, pacing and traces. It refuses to run in CI. */
import { loadEnv } from "../../src/config/env.js";
import {
  createGeminiModel,
  DEFAULT_GEMINI_MODEL,
} from "../../src/integrations/gemini/gemini-model.js";
import { DEFAULT_BUDGET } from "../../src/modules/agent/view-agent.js";
import type { FailureTrace, StepTrace } from "../../src/modules/agent/workflow.js";
import { createPacer } from "./evaluation.js";

/** Requests per minute on the free tier for the default model, which also allows 500 a day. */
const FREE_TIER_RPM = 15;

/** Reads the key and the arguments: `rpm=10`, `--trace`, and words that select cases by name. */
export function startLive() {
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

  const pacer = createPacer(createGeminiModel({ apiKey, model: name }), {
    perMinute,
    perRun: DEFAULT_BUDGET.modelCalls,
    onWait: (ms) => print(`\nWaiting ${Math.ceil(ms / 1_000)} s to stay within ${perMinute} rpm`),
  });
  /** For `AgentOptions`. */
  const traces = isTracing ? { trace: showStep, traceFailure: showFailure } : {};
  return { name, perMinute, words, print, pacer, traces };
}
