import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { PreviewResponseSchema, ViewResponseSchema } from "@myside/contracts";
import { traysOfFivePreview, urgentTasksPreview } from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { INTERPRETER_DEADLINE_MS, interpretSafely } from "../src/modules/agent/interpret-safely.js";
import type { Assistant } from "../src/modules/agent/assistant.js";
import type { Interpretation } from "../src/modules/agent/interpreter.js";
import { startServer, type Client, type TestServer } from "./server.js";

const UNAVAILABLE = { status: 503, body: { error: { code: "PROVIDER_UNAVAILABLE" } } };
const NOT_FOUND = { status: 404, body: { error: { code: "NOT_FOUND" } } };
const asking = (request: string, more: object = {}) => ({
  workspace: "orders",
  request,
  locale: "en",
  ...more,
});

let server: TestServer;
let baker: Client;
let interpret: Assistant;
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  server = await startServer({ interpret: (...args) => interpret(...args) });
  baker = await server.signIn("baker");
});
afterEach(async () => {
  await server.stop();
  vi.restoreAllMocks();
});
const previews = () => server.db.prepare("SELECT * FROM previews").all();

describe("an interpreter that cannot be relied on", () => {
  test.each<[string, unknown]>([
    ["nothing", null],
    ["text", "Show full trays"],
    ["no kind", { view: traysOfFivePreview.requested.view }],
    ["no view", { kind: "view" }],
    ["an unknown kind", { kind: "sql", query: "DROP TABLE orders" }],
    ["an empty question", { kind: "question", question: " ", choices: [] }],
    ["choices that are not a list", { kind: "question", question: "Which?", choices: "both" }],
    ["choices that are not text", { kind: "question", question: "Which?", choices: [{ a: 1 }] }],
    ["an empty choice", { kind: "question", question: "Which?", choices: [""] }],
    ["too many choices", { kind: "question", question: "Which?", choices: [..."abcde"] }],
    ["a choice too long to send", { kind: "question", question: "?", choices: ["a".repeat(501)] }],
    ["an unknown reason", { kind: "failure", reason: "secret-reason" }],
  ])("%s is answered as an outage, and nothing is stored", async (_name, answer) => {
    interpret = () => Promise.resolve(answer as Interpretation);
    expect(await baker.post("/api/agent/preview", asking("anything"))).toMatchObject(UNAVAILABLE);
    expect(previews()).toEqual([]);
  });

  test.each<[string, unknown]>([
    ["an empty view", { kind: "view", view: null }],
    ["a view of another workspace", { kind: "view", view: urgentTasksPreview.requested.view }],
    [
      "a view with something added",
      { kind: "view", view: { ...traysOfFivePreview.requested.view, html: "<script>" } },
    ],
  ])("%s is not understood, and nothing is stored", async (_name, answer) => {
    interpret = () => Promise.resolve(answer as Interpretation);
    const { body } = await baker.post("/api/agent/preview", asking("anything"));
    expect(body).toEqual({ status: "failure", reason: "not_understood" });
    expect(previews()).toEqual([]);
  });

  test("its errors reach neither the person nor the log, and it is asked once", async () => {
    const calls = vi.fn();
    const failures = [
      () => Promise.reject(Object.assign(new Error("Bearer secret-key"), { prompt: "secret" })),
      () => {
        throw new TypeError("secret");
      },
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      () => Promise.reject("secret text"),
    ];
    for (const fail of failures) {
      interpret = () => {
        calls();
        return fail();
      };
      const res = await baker.post("/api/agent/preview", asking("a private request"));
      expect(res).toMatchObject(UNAVAILABLE);
      expect(JSON.stringify(res.body)).not.toMatch(/secret/);
    }
    expect(calls).toHaveBeenCalledTimes(3);
    expect(inspect(vi.mocked(console.error).mock.calls)).not.toMatch(/secret|private|Bearer/);
  });

  test("one that never answers is given up on", async () => {
    vi.useFakeTimers();
    try {
      const waiting = interpretSafely(
        () => new Promise(() => undefined),
        { workspace: "orders", request: "anything", locale: "en" },
        {
          role: "baker",
          currentView: null,
          situation: { orders: [], tasks: [], clock: "16:40", ovenCapacity: null },
          personal: {
            memories: [],
            settings: { version: 0, preferences: { ovenCapacity: null, locale: null } },
          },
        },
        new AbortController().signal,
      );
      const outcome = expect(waiting).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
      await vi.advanceTimersByTimeAsync(INTERPRETER_DEADLINE_MS);
      await outcome;
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("answering a question", () => {
  const ask = async (person: Client, workspace = "orders") => {
    interpret = () => Promise.resolve({ kind: "question", question: "Which?", choices: ["This"] });
    const res = await person.post("/api/agent/preview", asking("Help", { workspace }));
    const question = PreviewResponseSchema.parse(res.body);
    if (question.status !== "question") throw new Error("expected a question");
    return question.previewId;
  };
  const answer = (person: Client, answersPreviewId: string, workspace = "orders") =>
    person.post("/api/agent/preview", asking("This", { answersPreviewId, workspace }));

  test("needs a recent question that this person was asked in this workspace", async () => {
    const owner = await server.signIn("owner");
    const [inOrders, inTasks] = [await ask(baker), await ask(baker, "tasks")];
    interpret = vi.fn(() =>
      Promise.resolve({ kind: "view", view: traysOfFivePreview.requested.view } as const),
    );
    expect(await answer(owner, inOrders)).toMatchObject(NOT_FOUND);
    expect(await answer(baker, inTasks)).toMatchObject(NOT_FOUND);
    expect(await answer(baker, "invented")).toMatchObject(NOT_FOUND);
    expect(interpret).not.toHaveBeenCalled();

    const proposal = await answer(baker, inOrders);
    expect(proposal).toMatchObject({ status: 200, body: { status: "success" } });
    // A proposal is not a question. The real question can be answered again, as a retry would.
    const { previewId } = proposal.body as { previewId: string };
    expect(await answer(baker, previewId)).toMatchObject(NOT_FOUND);
    expect((await answer(baker, inOrders)).status).toBe(200);

    server.db.prepare("UPDATE previews SET created_at = ?").run(Date.now() - 3_700_000);
    expect(await answer(baker, inOrders)).toMatchObject({
      status: 410,
      body: { error: { code: "PREVIEW_EXPIRED" } },
    });
  });

  test("the interpreter is given only what its interface names", async () => {
    const answersPreviewId = await ask(baker);
    const seen: unknown[] = [];
    interpret = (...args) => {
      seen.push(...args);
      return Promise.resolve({ kind: "failure", reason: "not_supported" });
    };
    await answer(baker, answersPreviewId);
    expect(seen).toEqual([
      { request: "This", workspace: "orders", locale: "en" },
      {
        personal: {
          memories: [],
          settings: { version: 0, preferences: { ovenCapacity: null, locale: null } },
        },
        role: "baker",
        currentView: null,
        followUp: { request: "Help", question: "Which?" },
        situation: {
          clock: "16:40",
          ovenCapacity: null,
          tasks: [],
          orders: [
            { id: "order-1", customer: "-", quantity: 4, completed: 0, pickupTime: "16:55" },
            { id: "order-2", customer: "-", quantity: 10, completed: 0, pickupTime: "17:00" },
          ],
        },
      },
      expect.any(AbortSignal),
    ]);
  });
});

test("a view that changed while a request was interpreted is not overwritten", async () => {
  const view = traysOfFivePreview.requested.view;
  let finish: (value: Interpretation) => void = () => undefined;
  const slow = new Promise<Interpretation>((resolve) => (finish = resolve));
  interpret = vi.fn(() => slow);
  const pending = baker.post("/api/agent/preview", asking("slow"));
  await vi.waitFor(() => expect(interpret).toHaveBeenCalled());
  server.db
    .prepare("INSERT INTO views VALUES ('user-baker', 'orders', 1, ?)")
    .run(JSON.stringify({ ...view, capacity: 4 }));
  finish({ kind: "view", view });

  const proposal = PreviewResponseSchema.parse((await pending).body);
  if (proposal.status !== "success") throw new Error("expected a proposal");
  expect(proposal.basedOn.viewVersion).toBe(0);
  const applied = await baker.post("/api/view/apply", {
    target: "preview",
    actionId: randomUUID(),
    expectedViewVersion: 1,
    previewId: proposal.previewId,
    option: "requested",
  });
  expect(applied).toMatchObject({ status: 409, body: { error: { code: "STALE_VERSION" } } });
  const now = ViewResponseSchema.parse((await baker.get("/api/view?workspace=orders")).body);
  expect(now).toMatchObject({ viewVersion: 1, current: { view: { capacity: 4 } } });
});
