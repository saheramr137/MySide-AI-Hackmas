/* Pacing and scoring for the live check. Nothing in `src` uses this, and it sends nothing itself. */
import {
  isModelErrorKind,
  ModelError,
  type AgentModel,
  type RunMetrics,
} from "../../src/modules/agent/workflow.js";

/**
 * What the free tier allows, as the owner of the account gave it on 2026-12-27; Google does not publish it. The
 * identifiers are the stable ones in Google's documentation.
 */
const FREE_TIER: Readonly<
  Record<string, { perMinute: number; perDay: number; perCommand: number }>
> = {
  "gemini-3.5-flash-lite": { perMinute: 15, perDay: 500, perCommand: 100 },
  "gemini-3.8-flash": { perMinute: 5, perDay: 20, perCommand: 18 },
};

export interface LiveSettings {
  model: string;
  perMinute: number;
  /** The most requests that this command may send, failed ones included. */
  maxAttempts: number;
  /** Any other words. They select cases by name. */
  words: string[];
}

/**
 * Reads `model=`, `rpm=`, `max=` and words. `usedToday` is what earlier commands have sent to the model. It
 * refuses a mistake instead of ignoring it, because a wrong limit costs a day's quota.
 */
export function readSettings(
  args: readonly string[],
  defaultModel: string,
  usedToday: (model: string) => number = () => 0,
): LiveSettings {
  const given = new Map<string, string>();
  const words: string[] = [];
  for (const arg of args.filter((word) => !word.startsWith("--"))) {
    const [key = "", ...value] = arg.split("=");
    if (value.length === 0) words.push(arg);
    else if (["model", "rpm", "max"].includes(key)) given.set(key, value.join("="));
    else throw new Error(`Unknown setting ${key}: use model=, rpm= or max=`);
  }
  const number = (key: string, fallback: number | undefined) => {
    const value = given.has(key) ? Number(given.get(key)) : fallback;
    if (value === undefined) throw new Error(`The limits of this model are unknown: give ${key}=`);
    if (!Number.isInteger(value) || value < 1) {
      throw new Error(`Use a whole number, such as ${key}=10`);
    }
    return value;
  };
  const model = given.get("model") ?? defaultModel;
  const limits = Object.hasOwn(FREE_TIER, model) ? FREE_TIER[model] : undefined;
  const max = number("max", limits?.perCommand);
  const left = (limits?.perDay ?? Infinity) - usedToday(model);
  return {
    model,
    perMinute: number("rpm", limits?.perMinute),
    maxAttempts: Math.max(0, Math.min(max, left)),
    words,
  };
}

/** A provider's minute, with a margin for clocks and for requests that arrive late. */
const WINDOW_MS = 65_000;

export interface Pacer {
  model: AgentModel;
  /** Resolves when a whole run fits into the current minute. */
  ready: () => Promise<void>;
  /** The requests that were really sent. */
  attempts: () => number;
  /** Whether a request was held back because of `maxAttempts`. */
  isCut: () => boolean;
}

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
    /** After this many, nothing more is sent, also in the middle of a run. */
    maxAttempts?: number;
    onWait?: (ms: number) => void;
  },
): Pacer {
  const { perMinute, perRun, maxAttempts = Infinity, onWait } = options;
  // Written so that NaN is refused as well.
  if (!(perMinute >= perRun))
    throw new Error(`One run can send ${perRun} requests: use at least that`);
  const sent: number[] = [];
  let isCut = false;
  return {
    attempts: () => sent.length,
    isCut: () => isCut,
    model: (request) => {
      if (sent.length >= maxAttempts) {
        isCut = true;
        // Permanent, so that the run ends without another try.
        return Promise.reject(new ModelError("quota_exhausted"));
      }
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
