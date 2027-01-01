import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import {
  PreviewResponseSchema,
  ViewResponseSchema,
  type PreviewResponse,
  type ViewSpec,
} from "@myside/contracts";
import {
  exampleOrders,
  DEMO_CLOCK,
  fullTraysPreview,
  genericTasks,
  urgentTasksPreview,
} from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createGeminiModel } from "../src/integrations/gemini/gemini-model.js";
import { DEFAULT_BUDGET } from "../src/modules/agent/view-agent.js";
import { modelAssistant } from "../src/modules/agent/model-assistant.js";
import { resetDemonstration } from "../src/modules/demo/reset.js";
import { bakeryWordsIn } from "./bakery-words.js";
import { startServer, type Client, type TestServer } from "./server.js";

/*
 * The real agent, SDK, server and database. Only the network to Gemini is replaced, so this shows how the
 * parts work together and not how well the model understands people. No request leaves the machine.
 */

type TrayView = Extract<ViewSpec, { source: "trays" }>;
type Reply = () => Response | Promise<Response>;

const KEY = "test-key-not-real";
const HOW_MANY = "How many cookies fit in your oven?";
const fullTrays = (capacity: number, keepPickupsWithinMinutes?: number): TrayView => ({
  ...(fullTraysPreview.requested.view as TrayView),
  capacity,
  visibility: {
    rule: "full_trays_only",
    ...(keepPickupsWithinMinutes && { keepPickupsWithinMinutes }),
  },
});

const json = (body: unknown, status = 200) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
const use =
  (name: string, args: unknown = {}): Reply =>
  () =>
    json({
      candidates: [
        {
          content: {
            role: "model",
            parts: [
              { text: "PRIVATE-THOUGHT", thought: true },
              { functionCall: { id: "call", name, args }, thoughtSignature: "SIGNATURE" },
            ],
          },
        },
      ],
      usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 40 },
    });
const propose = (view: unknown) => use("propose_view", { view, asked: [] });
const ask = (question = HOW_MANY, choices: string[] = []) =>
  use("ask_question", { question, choices });
const refuse = (status: number, details: unknown[] = []): Reply => {
  return () => json({ error: { message: "PROVIDER-SECRET", details } }, status);
};

let server: TestServer;
let baker: Client;
let replies: Reply[];
let sent: { body: string; signal: AbortSignal | null | undefined }[];
let logs: unknown[][];
beforeEach(async () => {
  [replies, sent, logs] = [[], [], []];
  for (const method of ["info", "warn", "error"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void logs.push(args));
  }
  server = await startServer({ interpret: modelAssistant(gemini()) });
  baker = await server.signIn("baker");
});
afterEach(async () => {
  await server.stop();
  vi.restoreAllMocks();
});

function gemini() {
  return createGeminiModel({
    apiKey: KEY,
    fetch: async (_url, init) => {
      sent.push({ body: init?.body as string, signal: init?.signal });
      const reply = replies.shift();
      if (!reply) throw new Error("the script has ended");
      return reply();
    },
  });
}

const request = (text: string, more: object = {}) => ({
  workspace: "orders",
  request: text,
  locale: "en",
  ...more,
});
const send = (text: string, more: object = {}, person = baker) =>
  person.post("/api/agent/preview", request(text, more));

/** Sends a request that must be answered with the given status. */
async function get<Status extends PreviewResponse["status"]>(
  status: Status,
  text: string,
  script: Reply[],
  more: object = {},
) {
  replies = script;
  const response = PreviewResponseSchema.parse((await send(text, more)).body);
  if (response.status !== status) throw new Error(`expected ${status}: ${inspect(response)}`);
  return response as Extract<PreviewResponse, { status: Status }>;
}
const apply = (previewId: string, option: "requested" | "alternative", expectedViewVersion = 0) =>
  baker.post("/api/view/apply", {
    target: "preview",
    actionId: randomUUID(),
    previewId,
    option,
    expectedViewVersion,
  });
const savedView = async (person = baker) =>
  ViewResponseSchema.parse((await person.get("/api/view?workspace=orders")).body);
const confirmOven = (capacity: number) =>
  server.db
    .prepare(
      `INSERT INTO preferences VALUES ('user-baker', 1, ?, NULL)
       ON CONFLICT DO UPDATE SET oven_capacity = excluded.oven_capacity`,
    )
    .run(capacity);
const changeRecords = () => server.db.exec("UPDATE records_version SET version = version + 1");
const count = (table: string) =>
  Object.values(server.db.prepare(`SELECT count(*) FROM ${table}`).get() ?? {})[0];

describe("a request", () => {
  test("for tasks becomes a proposal, and nothing about the bakery is sent", async () => {
    const view = urgentTasksPreview.requested.view;
    confirmOven(6);
    const { requested } = await get(
      "success",
      "Show urgent tasks first as cards",
      [propose(view)],
      { workspace: "tasks" },
    );
    expect(requested).toEqual(urgentTasksPreview.requested);
    for (const { title } of genericTasks) expect(sent[0]?.body).not.toContain(title);
    expect(sent[0]?.body).not.toMatch(/oven|cookie|16:55/i);
  });

  test("for full trays shows what it hides, and a safer version that a person must approve", async () => {
    confirmOven(6);
    const before = await baker.get("/api/orders");
    const proposal = await get("warning", "Only show full trays", [
      propose(fullTrays(6)),
      propose(fullTrays(6, 60)),
    ]);
    expect(proposal.requested.simulation).toMatchObject({ total: 14, shown: 12 });
    expect(proposal.requested.risks).toMatchObject([{ kind: "hides_urgent_orders" }]);
    // The agent's own revision, on the real records: the server alone would have chosen 30 minutes.
    expect(proposal.alternative?.view).toEqual(fullTrays(6, 60));
    expect(proposal.alternative?.simulation).toMatchObject({ total: 14, shown: 14 });
    expect(JSON.stringify(proposal.alternative?.data)).toContain("sarah-001");

    expect(await savedView()).toMatchObject({ viewVersion: 0, current: null });
    expect(await apply(proposal.previewId, "requested")).toMatchObject({
      body: { error: { code: "UNSAFE_VIEW" } },
    });
    expect((await apply(proposal.previewId, "alternative")).status).toBe(200);
    expect(await savedView()).toMatchObject({ viewVersion: 1 });
    expect(await savedView(await server.signIn("owner"))).toMatchObject({ viewVersion: 0 });
    expect(await baker.get("/api/orders")).toMatchObject({ body: before.body });
  });

  test("uses the confirmed oven, and blocks a larger tray", async () => {
    confirmOven(5);
    const all = (capacity: number) => ({ ...fullTrays(capacity), visibility: { rule: "all" } });
    const { requested } = await get("success", "Group my trays", [propose(all(5))]);
    const trays = requested.data.source === "trays" ? requested.data.trays : [];
    expect(
      trays.map(({ portions }) => portions.reduce((sum, { quantity }) => sum + quantity, 0)),
    ).toEqual([5, 5, 4]);
    expect(sent[0]?.body).toContain('\\"confirmedBatchCapacity\\":5');

    const larger = await get("warning", "My oven fits 8", [propose(all(8)), propose(all(5))]);
    expect(larger.requested.risks).toMatchObject([{ kind: "exceeds_oven_capacity" }]);
    expect(larger.alternative?.view).toMatchObject({ capacity: 5 });
  });
});

describe("what leaves the server", () => {
  test("Gemini gets no name, real ID, key or money, and people and logs get nothing internal", async () => {
    confirmOven(6);
    const proposal = await get("warning", "Only show full trays", [
      use("read_records"),
      propose(fullTrays(6)),
      propose(fullTrays(6, 30)),
    ]);
    const everything = sent.map(({ body }) => body).join();
    for (const { id, customer } of exampleOrders) {
      expect(everything).not.toContain(id);
      expect(everything).not.toContain(customer);
    }
    // Later requests repeat what the model itself has said, so only the first one is all ours.
    expect(bakeryWordsIn(sent[0]?.body.replaceAll("Only show full trays", ""))).toEqual([]);
    expect(everything).not.toMatch(/user-baker|price|payment|revenue|paid/i);
    expect(everything).not.toContain(KEY);
    expect(everything).toContain('"leftToComplete":10');

    expect(Object.keys(proposal).sort()).toEqual(
      ["alternative", "basedOn", "previewId", "requested", "status"].sort(),
    );
    const visible = JSON.stringify(proposal) + inspect(logs, { depth: null });
    expect(visible).not.toMatch(/THOUGHT|SIGNATURE|propose_view|full trays|test-key/i);
    expect(logs).toEqual([["Agent run:", expect.stringContaining('"outcome":"finished"')]]);
  });

  test("a baker who asks for revenue gets a refusal, and there is none to send", async () => {
    const { reason } = await get("failure", "What did we earn today?", [
      use("read_records", { fields: ["revenue"] }),
      use("decline", { reason: "not_permitted" }),
    ]);
    expect(reason).toBe("not_permitted");
    expect(sent[1]?.body).toContain("invalid_input");
    expect(sent[1]?.body).not.toMatch(/price|payment|paid/i);
  });

  test("without a session, nothing is sent", async () => {
    const response = await server.anonymous.post("/api/agent/preview", request("Trays"));
    expect(response.status).toBe(401);
    expect(sent).toEqual([]);
  });
});

describe("answering a question", () => {
  test("continues the person's own request", async () => {
    const question = await get("question", "Only show full trays", [ask(HOW_MANY, ["5", "6"])]);
    expect(question).toMatchObject({ question: HOW_MANY, choices: ["5", "6"] });
    expect(JSON.stringify(question)).not.toContain("Only show full trays");

    const proposal = await get("warning", "6", [propose(fullTrays(6)), propose(fullTrays(6, 30))], {
      answersPreviewId: question.previewId,
    });
    expect(proposal.requested.view).toEqual(fullTrays(6));
    for (const text of ["Only show full trays", HOW_MANY]) expect(sent[1]?.body).toContain(text);
  });

  test("is refused, before Gemini is asked, for other people, workspaces, old and unknown questions", async () => {
    const { previewId } = await get("question", "Only show full trays", [ask()]);
    const answer = (more: object, person = baker) =>
      send("6", { answersPreviewId: previewId, ...more }, person);
    expect((await answer({}, await server.signIn("owner"))).status).toBe(404);
    expect((await answer({ workspace: "tasks" })).status).toBe(404);
    expect((await answer({ answersPreviewId: "invented" })).status).toBe(404);
    server.db.prepare("UPDATE previews SET created_at = ?").run(Date.now() - 3_700_000);
    expect((await answer({})).status).toBe(410);
    expect(sent).toHaveLength(1);
  });

  test("a question from before the request was kept has to be asked again", async () => {
    const { previewId } = await get("question", "Only show full trays", [ask()]);
    server.db.exec("DELETE FROM questions");
    expect(await send("6", { answersPreviewId: previewId })).toMatchObject({
      status: 410,
      body: { error: { code: "PREVIEW_EXPIRED" } },
    });
  });

  test("a second question keeps everything the person said", async () => {
    confirmOven(6);
    const first = await get("question", "Full trays and the close ones", [ask("How close?")]);
    const second = await get("question", "Not too far", [ask("Within how many minutes?")], {
      answersPreviewId: first.previewId,
    });
    const { requested } = await get("success", "30", [propose(fullTrays(6, 30))], {
      answersPreviewId: second.previewId,
    });
    expect(requested.view).toEqual(fullTrays(6, 30));
    expect(sent[2]?.body).toContain("Full trays and the close ones\\\\nNot too far");
  });

  /*
   * A limit of the agent, which takes one earlier question: a bare number that answered an older one has
   * lost its meaning. The person is asked again or refused, and never shown a guess.
   */
  test("a bare number that answered an older question is not guessed at", async () => {
    const first = await get("question", "Full trays and the close ones", [ask()]);
    const second = await get("question", "6", [ask("Within how many minutes?")], {
      answersPreviewId: first.previewId,
    });
    await get("question", "30", [propose(fullTrays(6, 30)), ask()], {
      answersPreviewId: second.previewId,
    });
    expect(sent.at(-1)?.body).toContain("capacity_not_stated");
  });

  test("an outage leaves the question open, and a reset removes what was said", async () => {
    const { previewId } = await get("question", "Only show full trays", [ask()]);
    replies = [refuse(401)];
    expect((await send("6", { answersPreviewId: previewId })).status).toBe(503);
    await get("warning", "6", [propose(fullTrays(6)), propose(fullTrays(6))], {
      answersPreviewId: previewId,
    });
    expect(count("questions")).toBe(1);
    resetDemonstration(server.db);
    expect(count("questions")).toBe(0);
  });
});

describe("a change while Gemini is working", () => {
  test("both versions are tested on the new records, and an unsafe revision is replaced", async () => {
    confirmOven(6);
    const proposal = await get("warning", "Only show full trays", [
      propose(fullTrays(6)),
      () => {
        confirmOven(4);
        server.db.exec("UPDATE orders SET completed = 4 WHERE id = 'sarah-001'");
        changeRecords();
        return propose(fullTrays(6, 60))();
      },
    ]);
    expect(proposal.basedOn.recordsVersion).toBe(2);
    expect(proposal.requested.simulation.total).toBe(10);
    expect(proposal.requested.risks).toContainEqual(
      expect.objectContaining({ kind: "exceeds_oven_capacity", confirmedCapacity: 4 }),
    );
    expect(proposal.alternative?.view).toMatchObject({ capacity: 4 });
  });

  test("a request that has become safe needs no alternative", async () => {
    confirmOven(6);
    const { requested } = await get("success", "Only show full trays", [
      propose(fullTrays(6)),
      () => {
        server.db.exec("UPDATE orders SET completed = quantity");
        changeRecords();
        return propose(fullTrays(6, 30))();
      },
    ]);
    expect(requested.simulation.total).toBe(0);
  });

  test("a view saved meanwhile is not overwritten, and nor are newer records ignored", async () => {
    confirmOven(6);
    const script = [propose(fullTrays(6)), propose(fullTrays(6, 30))];
    const first = await get("warning", "Only show full trays", [
      () => {
        server.db.exec("INSERT INTO views VALUES ('user-baker', 'orders', 1, NULL)");
        return propose(fullTrays(6))();
      },
      propose(fullTrays(6, 30)),
    ]);
    expect(await apply(first.previewId, "alternative", 1)).toMatchObject({
      body: { error: { code: "STALE_VERSION" } },
    });
    const second = await get("warning", "Only show full trays", script);
    changeRecords();
    expect(await apply(second.previewId, "alternative", 1)).toMatchObject({
      body: { error: { code: "PREVIEW_EXPIRED" } },
    });
    expect(await savedView()).toMatchObject({ viewVersion: 1, current: null });
  });
});

describe("when Gemini fails", () => {
  const perDay = [{ violations: [{ quotaId: "GenerateRequestsPerDay" }] }];
  // The agent alone decides about repeating, so these are exactly its own numbers.
  test.each<[string, Reply, number]>([
    ["refuses the key", refuse(401), 1],
    ["has no quota left today", refuse(429, perDay), 1],
    ["does not know the model", refuse(404), 1],
    ["is busy", refuse(429), 3],
    ["is down", refuse(503), 3],
    ["answers with something else", () => json("<html>PROVIDER-SECRET"), 3],
    ["cannot be reached", () => Promise.reject(new Error("PROVIDER-SECRET")), 3],
  ])(
    "it %s: a safe 503, and nothing is stored",
    async (_name, reply, requests) => {
      replies = Array.from({ length: 9 }, () => reply);
      const response = await send("a private request");
      expect(response).toMatchObject({
        status: 503,
        body: { error: { code: "PROVIDER_UNAVAILABLE" } },
      });
      expect(sent).toHaveLength(requests);
      const visible = JSON.stringify(response.body) + inspect(logs, { depth: null });
      expect(visible).not.toMatch(/PROVIDER-SECRET|private|test-key/);
      expect(count("previews")).toBe(0);
    },
    15_000,
  );

  test.each<[string, Reply]>([
    ["a view of another workspace", propose(urgentTasksPreview.requested.view)],
    ["markup in a view", propose({ ...fullTrays(6), html: "<script>" })],
    ["a tool that does not exist", use("complete_tray", { trayNumber: 1 })],
    ["an empty answer", () => json({ candidates: [] })],
  ])("%s never becomes a preview or a change", async (_name, reply) => {
    replies = Array.from({ length: 9 }, () => reply);
    expect((await send("Anything")).body).toEqual({ status: "failure", reason: "not_understood" });
    expect(sent.length).toBeLessThanOrEqual(DEFAULT_BUDGET.modelCalls);
    expect([count("previews"), count("views"), count("actions")]).toEqual([0, 0, 0]);
  });

  test("a model that never answers is given up on in time", async () => {
    vi.useFakeTimers();
    try {
      replies = [() => new Promise<Response>(() => undefined)];
      const waiting = modelAssistant(gemini())(
        { workspace: "orders", request: "Trays", locale: "en" },
        {
          role: "baker",
          currentView: null,
          situation: { orders: [], tasks: [], clock: DEMO_CLOCK, ovenCapacity: 6 },
          personal: {
            memories: [],
            settings: { version: 0, preferences: { ovenCapacity: null, locale: null } },
          },
        },
        new AbortController().signal,
      );
      const outcome = expect(waiting).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
      await vi.advanceTimersByTimeAsync(DEFAULT_BUDGET.timeoutMs);
      await outcome;
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test("a person who stops waiting stops the request, and it is not sent again", async () => {
    replies = Array.from({ length: 3 }, () => () => {
      const signal = sent.at(-1)?.signal;
      return new Promise<Response>((_resolve, reject) =>
        signal?.addEventListener("abort", () => reject(new Error("aborted"))),
      );
    });
    const stop = new AbortController();
    const waiting = fetch(`${server.url}/api/agent/preview`, {
      method: "POST",
      headers: { cookie: baker.cookie, "content-type": "application/json" },
      body: JSON.stringify(request("Trays")),
      signal: stop.signal,
    });
    const stopped = expect(waiting).rejects.toThrow();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    stop.abort();
    await stopped;
    // The run has ended once it is reported.
    await vi.waitFor(() => expect(logs.length).toBeGreaterThan(0), 5_000);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.signal?.aborted).toBe(true);
    expect(count("previews")).toBe(0);
  });
});
