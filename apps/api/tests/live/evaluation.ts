/* Pacing and scoring for the live check. Nothing in `src` uses this, and it sends nothing itself. */
import {
  isModelErrorKind,
  type AgentModel,
  type RunMetrics,
} from "../../src/modules/agent/workflow.js";

/** A provider's minute, with a margin for clocks and for requests that arrive late. */
const WINDOW_MS = 65_000;

/**
 * Keeps a model within a number of requests per minute. It counts the requests that were really sent,
 * retries included. It waits only in `ready`, between runs: a wait during a run would use up its deadline.
 */
export function createPacer(
  model: AgentModel,
  options: {
    perMinute: number;
    /** The most requests that one run can send. */
    perRun: number;
    onWait?: (ms: number) => void;
  },
): { model: AgentModel; ready: () => Promise<void> } {
  const { perMinute, perRun, onWait } = options;
  // Written so that NaN is refused as well.
  if (!(perMinute >= perRun))
    throw new Error(`One run can send ${perRun} requests: use at least that`);
  const sent: number[] = [];
  return {
    model: (request) => {
      sent.push(performance.now());
      return model(request);
    },
    ready: async () => {
      // The request that has to leave the window before a whole run fits into it.
      const blocking = sent.at(-(perMinute - perRun + 1));
      const wait = blocking === undefined ? 0 : Math.ceil(blocking + WINDOW_MS - performance.now());
      if (wait <= 0) return;
      onWait?.(wait);
      await new Promise((resolve) => setTimeout(resolve, wait));
    },
  };
}

/** Only `passed` counts towards the score. */
export type Verdict = "passed" | "semantic failure" | "provider failure" | "not run";

export interface Scored {
  name: string;
  verdict: Verdict;
  metrics?: RunMetrics;
}

/** `accepted` is null when the run gave no result. */
export function judge(accepted: boolean | null, metrics: RunMetrics): Verdict {
  if (isModelErrorKind(metrics.outcome)) return "provider failure";
  return accepted ? "passed" : "semantic failure";
}

/** Further requests would fail in the same way, whatever they ask. */
export const isHopeless = ({ outcome }: RunMetrics) =>
  outcome === "quota_exhausted" || outcome === "authentication";

export const summarize = (results: readonly Scored[]): string[] => [
  ...summarizeVerdicts(results),
  ...summarizeUsage(results.flatMap(({ metrics }) => metrics ?? [])),
];

export function summarizeVerdicts(results: readonly Pick<Scored, "name" | "verdict">[]): string[] {
  const named = (verdict: Verdict) => {
    const names = results.filter((result) => result.verdict === verdict).map(({ name }) => name);
    return `${names.length}${names.length > 0 && verdict !== "passed" ? ` (${names.join(", ")})` : ""}`;
  };
  return [
    `Score: ${named("passed")}/${results.length}`,
    `Semantic failures: ${named("semantic failure")}`,
    `Provider failures: ${named("provider failure")}`,
    `Not run: ${named("not run")}`,
  ];
}

export function summarizeUsage(runs: readonly RunMetrics[]): string[] {
  const total = (key: Exclude<keyof RunMetrics, "outcome">) =>
    runs.reduce((sum, metrics) => sum + metrics[key], 0);
  const slowest = Math.max(0, ...runs.map(({ latencyMs }) => latencyMs));
  return [
    `Model calls: ${total("modelCalls")}, provider attempts: ${total("attempts")}, retries: ${total("retries")}`,
    `Tool calls: ${total("toolCalls")}`,
    `Latency: ${Math.round(total("latencyMs") / Math.max(1, runs.length))} ms on average, ${slowest} ms at most`,
    `Tokens: ${total("inputTokens")} in, ${total("outputTokens")} out`,
  ];
}
