import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";
import {
  defineTool,
  ModelError,
  runWorkflow,
  type AgentModel,
  type Budget,
  type FailureTrace,
  type RunMetrics,
} from "../src/modules/agent/workflow.js";
import { createPacer, judge, summarize } from "./live/evaluation.js";

/* Every reply is scripted and every wait uses fake timers. Nothing is sent. */

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const call = (tool: string) => ({ calls: [{ tool, input: {} }] });
const overloaded = () => new ModelError("server_error", { status: 503 });

/** Runs a workflow with one tool that counts its uses and one that finishes. */
function start(replies: (() => unknown)[], limits: Partial<Budget> = {}) {
  const sentAt: number[] = [];
  const failures: FailureTrace[] = [];
  const began = performance.now();
  let metrics: RunMetrics | undefined;
  let used = 0;
  const model: AgentModel = async () => {
    sentAt.push(performance.now() - began);
    const reply = await replies[sentAt.length - 1]?.();
    if (reply instanceof Error) throw reply;
    return reply;
  };
  const input = z.strictObject({});
  const settled = runWorkflow<string>({
    model,
    instructions: "",
    task: {},
    tools: [
      defineTool({
        name: "work",
        description: "",
        input,
        run: () => ({ observe: { used: ++used } }),
      }),
      defineTool({ name: "finish", description: "", input, run: () => ({ finish: "done" }) }),
    ],
    budget: { modelCalls: 6, toolCalls: 10, timeoutMs: 20_000, ...limits },
    report: (value) => (metrics = value),
    traceFailure: (failure) => failures.push(failure),
  }).catch((error: unknown) => error);
  return {
    sentAt,
    failures,
    used: () => used,
    metrics: () => metrics,
    finish: async () => {
      await vi.runAllTimersAsync();
      return settled;
    },
  };
}

describe("trying again", () => {
  test("a passing failure is tried again, and no tool runs twice", async () => {
    const run = start([
      () => call("work"),
      overloaded,
      () => new ModelError("network"),
      () => call("finish"),
    ]);
    expect(await run.finish()).toMatchObject({
      result: "done",
      steps: [{ calls: [{ tool: "work" }] }, { calls: [{ tool: "finish" }] }],
    });
    expect(run.used()).toBe(1);
    expect(run.failures).toMatchObject([
      { iteration: 2, attempt: 1, kind: "server_error", status: 503 },
      { iteration: 2, attempt: 2, kind: "network", status: undefined },
    ]);
    expect(run.metrics()).toMatchObject({
      outcome: "finished",
      modelCalls: 2,
      attempts: 4,
      retries: 2,
      toolCalls: 2,
    });
  });

  test("it gives up after two retries, and reports the last failure", async () => {
    const run = start([overloaded, overloaded, overloaded, () => call("finish")]);
    expect(await run.finish()).toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    expect(run.sentAt).toHaveLength(3);
    expect(run.failures.at(-1)).toMatchObject({ attempt: 3, retryable: true, waitMs: null });
    expect(run.metrics()).toMatchObject({
      outcome: "server_error",
      modelCalls: 1,
      attempts: 3,
      retries: 2,
      toolCalls: 0,
    });
  });

  test.each([
    [0, [0, 1_000, 3_000]],
    [1, [0, 500, 1_500]],
  ])("the wait doubles, with jitter %d", async (random, times) => {
    vi.spyOn(Math, "random").mockReturnValue(random);
    const run = start([overloaded, overloaded, () => call("finish")]);
    await run.finish();
    expect(run.sentAt.map(Math.round)).toEqual(times);
  });

  test("it never asks again before the provider allows it", async () => {
    vi.spyOn(Math, "random").mockReturnValue(1);
    const limited = () => new ModelError("rate_limited", { status: 429, retryAfterMs: 7_000 });
    const run = start([limited, () => call("finish")]);
    await vi.advanceTimersByTimeAsync(7_000);
    expect(run.sentAt).toHaveLength(1);
    expect(await run.finish()).toMatchObject({ result: "done" });
    expect(run.sentAt.map(Math.round)).toEqual([0, 7_500]);
  });

  test.each(["quota_exhausted", "authentication", "invalid_request", "unknown"] as const)(
    "%s is not tried again",
    async (kind) => {
      const run = start([() => new ModelError(kind), () => call("finish")]);
      expect(await run.finish()).toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
      expect(run.metrics()).toMatchObject({ outcome: kind, attempts: 1, retries: 0 });
    },
  );
});

describe("limits on trying again", () => {
  test("a wait beyond the deadline is not started", async () => {
    const limited = () => new ModelError("rate_limited", { retryAfterMs: 30_000 });
    const run = start([limited, () => call("finish")]);
    await vi.advanceTimersByTimeAsync(0);
    // It ended at once, without waiting for the deadline.
    expect(run.metrics()).toMatchObject({ outcome: "rate_limited", attempts: 1, latencyMs: 0 });
    await run.finish();
  });

  test("the deadline also ends a retry that hangs", async () => {
    const run = start([overloaded, () => new Promise(() => {})], { timeoutMs: 5_000 });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(run.metrics()).toBeUndefined();
    expect(await run.finish()).toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    expect(run.metrics()).toMatchObject({ outcome: "timeout", attempts: 2, latencyMs: 5_000 });
    expect(run.failures.at(-1)).toMatchObject({ kind: "timeout", waitMs: null });
  });

  test("retries use up the budget for model calls", async () => {
    const spent = start([overloaded, overloaded, () => call("finish")], { modelCalls: 2 });
    expect(await spent.finish()).toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    expect(spent.metrics()).toMatchObject({ attempts: 2, retries: 1 });

    const later = start([overloaded, () => call("work"), () => call("finish")], { modelCalls: 2 });
    expect(await later.finish()).toMatchObject({ result: null });
    expect(later.metrics()).toMatchObject({ outcome: "out_of_budget", modelCalls: 1, attempts: 2 });
  });

  test("no timer is left behind", async () => {
    const run = start([() => call("finish")]);
    await vi.advanceTimersByTimeAsync(0);
    expect(run.metrics()?.outcome).toBe("finished");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the live check", () => {
  test("waits by the requests that were sent, never during a run", async () => {
    const waits: number[] = [];
    const pacer = createPacer(() => Promise.resolve({}), {
      perMinute: 15,
      perRun: 6,
      onWait: (ms) => waits.push(ms),
    });
    const began = performance.now();
    const send = async (count: number) => {
      const ready = pacer.ready();
      await vi.runAllTimersAsync();
      await ready;
      const signal = new AbortController().signal;
      const request = { instructions: "", task: {}, tools: [], steps: [], signal };
      for (let sent = 0; sent < count; sent++) await pacer.model(request);
    };
    await send(4);
    await vi.advanceTimersByTimeAsync(10_000);
    await send(5);
    expect(waits).toEqual([]);
    await send(1); // 9 sent: 6 more still fit into 15.
    expect(waits).toEqual([]);
    await send(1); // 10 sent: the first has to be a minute old.
    expect(waits).toEqual([55_000]);
    expect(performance.now() - began).toBe(65_000);
  });

  test("a limit that one run could exceed is refused", () => {
    const options = { perMinute: 5, perRun: 6 };
    expect(() => createPacer(() => Promise.resolve({}), options)).toThrow(/at least/);
    expect(() => createPacer(() => Promise.resolve({}), { ...options, perMinute: NaN })).toThrow();
  });

  test("failures of the provider lower the score, and are told apart", () => {
    const metrics = (outcome: RunMetrics["outcome"]): RunMetrics => ({
      outcome,
      modelCalls: 1,
      attempts: 2,
      retries: 1,
      toolCalls: 1,
      latencyMs: 100,
      inputTokens: 10,
      outputTokens: 1,
    });
    const score = (name: string, accepted: boolean | null, outcome: RunMetrics["outcome"]) => ({
      name,
      verdict: judge(accepted, metrics(outcome)),
      metrics: metrics(outcome),
    });
    expect(
      summarize([
        score("a", true, "finished"),
        score("b", false, "finished"),
        score("c", null, "server_error"),
        // Two empty replies end as a "failure" view, which must not pass for a refusal.
        score("d", true, "invalid_response"),
        { name: "e", verdict: "not run" },
      ]),
    ).toEqual([
      "Score: 1/5",
      "Semantic failures: 1 (b)",
      "Provider failures: 2 (c, d)",
      "Not run: 1 (e)",
      "Model calls: 4, provider attempts: 8, retries: 4",
      "Tool calls: 4",
      "Latency: 100 ms on average, 100 ms at most",
      "Tokens: 40 in, 4 out",
    ]);
  });
});
