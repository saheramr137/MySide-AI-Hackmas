import type { PreviewRequest } from "@myside/contracts";
import {
  exampleOrders,
  DEMO_CLOCK,
  fullTraysPreview,
  genericTasks,
  saferTraysView,
} from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createGeminiModel, toGeminiSchema } from "../src/integrations/gemini/gemini-model.js";
import { runViewAgent, type AgentContext } from "../src/modules/agent/view-agent.js";
import type { FailureTrace, RunMetrics } from "../src/modules/agent/workflow.js";

/*
 * The real SDK, adapter, workflow and tools, with only the network replaced. The replies follow the
 * documented shape of generateContent. No request leaves the machine.
 */

const KEY = "test-key-not-real";
const context: AgentContext = {
  role: "baker",
  currentView: null,
  situation: { tasks: genericTasks, orders: exampleOrders, clock: DEMO_CLOCK, ovenCapacity: 6 },
};
const request: PreviewRequest = {
  workspace: "orders",
  request: "Only show full trays",
  locale: "en",
};
const unsafe = fullTraysPreview.requested.view;

interface Part {
  text?: string;
  thoughtSignature?: string;
  functionCall?: { id?: string; name: string; args?: unknown };
  functionResponse?: { id?: string; name: string; response: { output: unknown } };
}
interface Body {
  systemInstruction: { parts: Part[] };
  contents: { role: string; parts: Part[] }[];
  tools: { functionDeclarations: { name: string; parametersJsonSchema: unknown }[] }[];
  toolConfig: unknown;
  generationConfig: { maxOutputTokens: number };
}

const reply = (...parts: Part[]) => ({
  candidates: [{ content: { role: "model", parts }, finishReason: "STOP", index: 0 }],
  usageMetadata: {
    promptTokenCount: 900,
    candidatesTokenCount: 40,
    thoughtsTokenCount: 10,
    totalTokenCount: 950,
  },
});
const callPart = (id: string, name: string, args: unknown = {}, signature?: string): Part => ({
  functionCall: { id, name, args },
  ...(signature && { thoughtSignature: signature }),
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/** Answers each request in turn, and keeps what was sent. */
function gemini(...answers: unknown[]) {
  const sent: { url: string; key: string | null; body: Body }[] = [];
  const fetch: typeof globalThis.fetch = (url, init) => {
    sent.push({
      url: url instanceof Request ? url.url : url.toString(),
      key: new Headers(init?.headers).get("x-goog-api-key"),
      body: JSON.parse(init?.body as string) as Body,
    });
    const answer = answers[sent.length - 1];
    if (answer instanceof Promise) return answer as Promise<Response>;
    return Promise.resolve(answer instanceof Response ? answer : json(answer));
  };
  return { model: createGeminiModel({ apiKey: KEY, fetch }), sent };
}

function run(model: ReturnType<typeof gemini>["model"], input = request, timeoutMs = 5_000) {
  let metrics: RunMetrics | undefined;
  const failures: FailureTrace[] = [];
  const result = runViewAgent(model, input, context, {
    budget: { modelCalls: 6, toolCalls: 10, timeoutMs },
    report: (value) => (metrics = value),
    traceFailure: (failure) => failures.push(failure),
  });
  return { result, metrics: () => metrics, failures };
}

describe("a request to Gemini", () => {
  test("offers the tools, demands a call, and sends the key only as a header", async () => {
    const { model, sent } = gemini(reply(callPart("c1", "decline", { reason: "not_supported" })));
    await run(model).result;
    const [first] = sent;
    expect(first?.url).toMatch(/\/models\/gemini-3\.5-flash-lite:generateContent$/);
    expect(first?.key).toBe(KEY);
    expect(JSON.stringify(first?.body)).not.toContain(KEY);
    expect(first?.body.toolConfig).toEqual({ functionCallingConfig: { mode: "ANY" } });
    expect(first?.body.tools[0]?.functionDeclarations.map(({ name }) => name)).toEqual([
      "read_records",
      "test_view",
      "propose_view",
      "ask_question",
      "decline",
    ]);
    expect(first?.body.systemInstruction.parts[0]?.text).toMatch(
      /"full batches first" is "fullest_first"/,
    );
    expect(first?.body.contents).toHaveLength(1);
    expect(first?.body.contents[0]?.parts[0]?.text).toContain("Only show full trays");
  });

  test("schemas use only documented keywords, and keep their limits", async () => {
    const { model, sent } = gemini(reply(callPart("c1", "decline", { reason: "not_supported" })));
    await run(model).result;
    const schemas = JSON.stringify(sent[0]?.body.tools);
    expect(schemas).not.toMatch(/"(\$schema|const|oneOf|minLength|maxLength)"/);
    expect(schemas).toContain('"enum":["batches"]');
    expect(schemas).toContain('"minimum":1,"maximum":48');
    expect(toGeminiSchema({ oneOf: [{ const: 1, minLength: 1 }] })).toEqual({
      anyOf: [{ enum: [1] }],
    });
  });
});

describe("a conversation with Gemini", () => {
  const first = reply(
    { text: "private reasoning", thoughtSignature: "sig-a" },
    callPart("call-1", "read_records", {}, "sig-b"),
    callPart("call-2", "test_view", { view: saferTraysView.view }),
  );
  const second = reply(callPart("call-3", "propose_view", { view: unsafe }, "sig-c"));
  const third = reply(callPart("call-4", "propose_view", { view: saferTraysView.view }, "sig-d"));

  test("returns each reply unchanged, with every result under its own call", async () => {
    const { model, sent } = gemini(first, second, third);
    const { result, metrics } = run(model);
    const { proposal, steps } = await result;

    const history = sent[2]?.body.contents ?? [];
    expect(history.map(({ role }) => role)).toEqual(["user", "model", "user", "model", "user"]);
    expect(history[1]).toEqual(first.candidates[0]?.content);
    expect(history[3]).toEqual(second.candidates[0]?.content);
    expect(history[2]?.parts.map((part) => part.functionResponse)).toMatchObject([
      { id: "call-1", name: "read_records", response: { output: { clock: "16:40" } } },
      { id: "call-2", name: "test_view", response: { output: { shown: 14, risks: [] } } },
    ]);
    expect(history[4]?.parts.map((part) => part.functionResponse)).toMatchObject([
      {
        id: "call-3",
        name: "propose_view",
        response: { output: { shown: 12, risks: [{ kind: "hides_urgent_orders" }] } },
      },
    ]);

    expect(proposal).toEqual({
      status: "warning",
      requested: fullTraysPreview.requested,
      alternative: saferTraysView,
    });
    // Neither signatures nor reasoning leave the workflow.
    expect(JSON.stringify({ proposal, steps })).not.toMatch(/sig-|private reasoning/);
    expect(metrics()).toMatchObject({
      outcome: "finished",
      modelCalls: 3,
      toolCalls: 4,
      inputTokens: 2700,
      outputTokens: 150,
    });
  });

  test("understands an Arabic request sent as it was written", async () => {
    const arabic = "اعرض الصواني الممتلئة فقط، ولا تخفِ ما يستلم خلال ٣٠ دقيقة";
    const { model, sent } = gemini(
      reply(callPart("c1", "propose_view", { view: saferTraysView.view })),
    );
    const { proposal } = await run(model, { ...request, request: arabic, locale: "ar" }).result;
    expect(sent[0]?.body.contents[0]?.parts[0]?.text).toContain(arabic);
    expect(proposal).toEqual({ status: "success", requested: saferTraysView });
  });
});

describe("a reply from Gemini that cannot be used", () => {
  test.each<[string, unknown]>([
    ["invalid arguments", reply(callPart("c1", "propose_view", { view: { ...unsafe, sql: "x" } }))],
    ["missing arguments", reply({ functionCall: { id: "c1", name: "propose_view" } })],
    ["an unknown tool", reply(callPart("c1", "apply_view", { view: unsafe }))],
    ["text only", reply({ text: "Here is your view" })],
    ["no candidates", { promptFeedback: { blockReason: "OTHER" } }],
    ["a malformed call", { candidates: [{ finishReason: "MALFORMED_FUNCTION_CALL", index: 0 }] }],
  ])("%s: it is told, and nothing is executed", async (_name, answer) => {
    const { model, sent } = gemini(
      answer,
      reply(callPart("c2", "decline", { reason: "not_understood" })),
    );
    const { interpretation } = await run(model).result;
    expect(JSON.stringify(sent[1]?.body.contents.at(-1))).toMatch(/error/);
    expect(interpretation).toEqual({ kind: "failure", reason: "not_understood" });
  });

  test("empty replies end the run instead of using up the budget", async () => {
    const { model, sent } = gemini({}, {}, {});
    const { result, metrics } = run(model);
    expect((await result).interpretation.kind).toBe("failure");
    expect(sent).toHaveLength(2);
    expect(metrics()?.outcome).toBe("invalid_response");
  });
});

describe("a failure of Gemini", () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date("2026-12-27T12:00:00Z") }));
  afterEach(() => vi.useRealTimers());

  const failure = (status: number, details: unknown[] = [], headers: Record<string, string> = {}) =>
    new Response(
      JSON.stringify({
        error: { code: status, message: `details about ${KEY}`, status: "X", details },
      }),
      { status, headers: { "content-type": "application/json", ...headers } },
    );
  const quota = (quotaId: string) => ({
    "@type": "type.googleapis.com/google.rpc.QuotaFailure",
    violations: [{ quotaMetric: "generate_content_requests", quotaId, quotaValue: "15" }],
  });
  const retryInfo = { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "3.5s" };
  const answer = () => reply(callPart("c1", "decline", { reason: "not_supported" }));

  /** Lets the run finish, passing over every wait. */
  async function settle({ result }: ReturnType<typeof run>) {
    const settled = result.catch((reason: unknown) => reason);
    await vi.runAllTimersAsync();
    return settled;
  }

  test.each<[string, () => Response, Partial<FailureTrace>]>([
    [
      "a daily quota",
      () => failure(429, [quota("GenerateRequestsPerDayPerProjectPerModel-FreeTier"), retryInfo]),
      { kind: "quota_exhausted", status: 429, retryAfterMs: 3_500 },
    ],
    ["a missing key", () => failure(401), { kind: "authentication", status: 401 }],
    ["a refused key", () => failure(403), { kind: "authentication", status: 403 }],
    [
      "an invalid key",
      () => failure(400, [{ reason: "API_KEY_INVALID", domain: "googleapis.com" }]),
      { kind: "authentication", status: 400 },
    ],
    [
      "an invalid schema",
      () => failure(400, [{ fieldViolations: [{ field: "tools" }] }]),
      { kind: "invalid_request", status: 400 },
    ],
    ["an unknown model", () => failure(404), { kind: "invalid_request", status: 404 }],
    [
      "an unexpected status",
      () => new Response(null, { status: 302 }),
      { kind: "unknown", status: 302 },
    ],
  ])("%s is permanent: one request, and no details", async (_name, failed, expected) => {
    const { model, sent } = gemini(failed(), answer());
    const started = run(model);
    const error = await settle(started);
    expect(error).toMatchObject({ code: "PROVIDER_UNAVAILABLE", status: 503 });
    expect(sent).toHaveLength(1);
    expect(started.failures).toEqual([
      expect.objectContaining({ ...expected, retryable: false, waitMs: null }),
    ]);
    expect(started.metrics()).toMatchObject({
      outcome: expected.kind,
      modelCalls: 1,
      attempts: 1,
      retries: 0,
    });
    const visible = String(error) + JSON.stringify([error, started.failures, started.metrics()]);
    expect(visible).not.toMatch(/details about|test-key|googleapis/);
  });

  const perMinute = quota("GenerateRequestsPerMinutePerProjectPerModel-FreeTier");
  test.each<[string, () => unknown, Partial<FailureTrace>]>([
    [
      "a limit per minute",
      () => failure(429, [perMinute, retryInfo]),
      { kind: "rate_limited", status: 429, retryAfterMs: 3_500 },
    ],
    [
      "a limit with a header in seconds",
      () => failure(429, [], { "retry-after": "2" }),
      { kind: "rate_limited", retryAfterMs: 2_000 },
    ],
    [
      "overload with a header holding a date",
      () => failure(503, [], { "retry-after": "Sun, 27 Dec 2026 12:00:04 GMT" }),
      { kind: "server_error", status: 503, retryAfterMs: 4_000 },
    ],
    ["an internal error", () => failure(500), { kind: "server_error", status: 500 }],
    [
      "an error page",
      () => new Response("<html>", { status: 502 }),
      { kind: "server_error", status: 502 },
    ],
    ["a timeout of the server", () => failure(504), { kind: "timeout", status: 504 }],
    [
      "a reply cut short",
      () => new Response('{"candidates": [', { headers: { "content-type": "application/json" } }),
      { kind: "invalid_response", status: 200 },
    ],
    [
      "a connection that fails",
      () => Promise.reject(new TypeError("fetch failed")),
      { kind: "network", status: undefined },
    ],
  ])("%s is tried again", async (_name, failed, expected) => {
    const { model, sent } = gemini(failed(), answer());
    const started = run(model);
    expect(await settle(started)).toMatchObject({ interpretation: { reason: "not_supported" } });
    expect(sent).toHaveLength(2);
    // The same request again: nothing was added or carried out in between.
    expect(sent[1]?.body).toEqual(sent[0]?.body);
    expect(started.failures).toEqual([
      expect.objectContaining({ ...expected, iteration: 1, attempt: 1, retryable: true }),
    ]);
    expect(started.failures[0]?.waitMs).toBeGreaterThanOrEqual(
      (expected.retryAfterMs ?? 0) + 500 - 1,
    );
    expect(started.metrics()).toMatchObject({ outcome: "finished", attempts: 2, retries: 1 });
  });

  test("a connection lost while the reply arrives is a network failure", async () => {
    const body = new ReadableStream({
      start: (controller) => controller.error(new TypeError("terminated")),
    });
    const { model } = gemini(new Response(body), answer());
    const started = run(model);
    await settle(started);
    expect(started.failures).toMatchObject([{ kind: "network" }]);
  });

  test("the deadline cancels the request itself", async () => {
    let cancelled = false;
    const model = createGeminiModel({
      apiKey: KEY,
      fetch: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            cancelled = true;
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    });
    const started = run(model, request, 30);
    expect(await settle(started)).toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    expect(cancelled).toBe(true);
    expect(started.metrics()).toMatchObject({ outcome: "timeout", attempts: 1 });
  });
});
