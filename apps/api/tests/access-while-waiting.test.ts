import { randomUUID } from "node:crypto";
import { request as httpRequest } from "node:http";
import { text } from "node:stream/consumers";
import {
  DEMO_ROLE_HEADER,
  type DatasetQueryResponse,
  type DatasetSummary,
  type ImportPreview,
  type ViewSpec,
} from "@myside/contracts";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";
import type { Database } from "../src/infrastructure/database.js";
import { openOperations } from "../src/infrastructure/operations.js";
import { HttpError } from "../src/middleware/errors.js";
import type { Assistant, Suggestion } from "../src/modules/agent/assistant.js";
import type { AgentModel } from "../src/modules/agent/workflow.js";
import { engineAnalysis } from "../src/modules/dataset-api/engine-analysis.js";
import type { FileContent, FileStore } from "../src/modules/files/file-store.js";
import type { Member } from "../src/modules/session/identity-provider.js";
import { visitorDemos } from "../src/modules/visitors/visitors.service.js";
import { workspaceApi } from "../src/workspace-api.js";
import { fakeIdentity, realOwner } from "./fake-identity.js";
import { scriptedAnalysis } from "./scripted-analysis.js";
import { startServer, type Client, type TestServer } from "./server.js";
import { slowService } from "./slow-service.js";

/*
 * A model, a file service or an upload can take a minute, and what somebody may do can change in that time. Each test holds
 * it back, changes something, and then lets it come: whoever has lost the access by then gets nothing, and nothing is stored
 * for them. How soon the server hears of a change at WorkOS itself is in `authkit.test.ts`.
 */

const TENANT = "org_studio";
const karim: Member = { id: "user_real_baker", name: "Karim", role: "baker" };

let identity: ReturnType<typeof fakeIdentity>;
let server: TestServer;
let db: Database;
let service: ReturnType<typeof slowService>;
let log: MockInstance<typeof console.error>;
let stops: (() => unknown)[] = [];

beforeEach(() => {
  log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  identity = fakeIdentity();
  service = slowService();
});
afterEach(async () => {
  for (const stop of stops.reverse()) await stop();
  stops = [];
  vi.restoreAllMocks();
});

/** As `service.during`, with what was stored just before the service answered. */
async function during<T>(send: () => Promise<T>, meanwhile: () => unknown, result: unknown) {
  let before: string[] = [];
  const response = await service.during(
    send,
    async () => {
      await meanwhile();
      before = stored();
    },
    result,
  );
  return { response, before };
}

async function start(options: Parameters<typeof startServer>[0] = {}) {
  server = await startServer({ identity, tenantId: TENANT, ...options });
  db = server.db;
  stops.push(() => server.stop());
}

const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => !pair?.endsWith("="))
    .join("; ");
/** To the stand-in for WorkOS and back, as a browser would. */
async function signIn(person: Member): Promise<Client> {
  identity.next = person;
  const begun = await fetch(`${server.url}/api/session/sign-in`, { redirect: "manual" });
  const back = await fetch(server.url + (begun.headers.get("location") ?? ""), {
    ...{ redirect: "manual", headers: { cookie: cookiesOf(begun) } },
  });
  return server.withCookie(cookiesOf(back));
}
/** What an administrator does at WorkOS while somebody is signed in. Null: the person is not a member any more. */
function changeRole({ id }: Member, role: Member["role"] | null): void {
  for (const [session, person] of identity.sessions) {
    if (person.id !== id) continue;
    if (role) identity.sessions.set(session, { ...person, role });
    else identity.sessions.delete(session);
  }
}
/** Everything that is stored, but for the sessions themselves: one that is found to be over is deleted. */
const stored = () =>
  (
    db
      .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name")
      .all() as unknown as { name: string }[]
  )
    .filter(({ name }) => name !== "sessions" && name !== "provider_sessions")
    .flatMap(({ name }) =>
      db
        .prepare(`SELECT * FROM ${name}`)
        .all()
        .map((row) => `${name} ${JSON.stringify(row)}`),
    );
const codeOf = ({ status, body }: { status: number; body: unknown }) => [
  status,
  (body as { error?: { code: string } }).error?.code,
];
const SIGNED_OUT = [401, "UNAUTHENTICATED"];
const FORBIDDEN = [403, "FORBIDDEN"];
const NOT_FOUND = [404, "NOT_FOUND"];
const CHANGED = [409, "STALE_VERSION"];

/** Ways in which a session itself ends, which the server knows of with the next look at it. */
const ENDINGS: [string, (person: Client) => unknown][] = [
  ["the person is not a member any more", () => changeRole(realOwner, null)],
  ["the person has signed out", (person) => person.delete("/api/session")],
  ["the session is too old", () => db.exec("UPDATE sessions SET expires_at = 1")],
  [
    "the session belongs to somebody else at the provider",
    () => identity.sessions.forEach((_, key) => identity.sessions.set(key, karim)),
  ],
];

describe("a typed question about data", () => {
  const plan = (input: object) => ({ calls: [{ tool: "plan_query", input }] });
  const byClient = plan({
    kind: "summary",
    groupBy: [{ field: "Client" }],
    measures: [{ as: "amount", op: "sum", field: "Amount" }],
  });
  const howMany = plan({ kind: "summary", measures: [{ as: "n", op: "count" }] });
  const FILE = ["Lesson,Subject,Hours", "2026-10-05,Physics,1.5", "2026-10-12,Music,2"].join("\n");

  const model: AgentModel = () => service.ask();
  beforeEach(() => start({ analysis: engineAnalysis(model) }));
  const ask = (person: Client, datasetId: string, more: object = {}) =>
    person.post("/api/datasets/query", {
      datasetId,
      text: "How much for each client or team?",
      ...more,
    });

  async function bring(person: Client, more: object = {}) {
    const response = await fetch(`${server.url}/api/datasets/imports`, {
      method: "POST",
      headers: { cookie: person.cookie, "content-type": "text/csv" },
      body: FILE,
    });
    const read = (await response.json()) as Extract<ImportPreview, { status: "ready" }>;
    const columns = read.columns.map(({ index, name }) => ({
      ...{ index, name, reading: "auto", fieldClass: "internal" },
    }));
    const { status, body } = await person.post(`/api/datasets/imports/${read.importId}/confirm`, {
      ...{ actionId: randomUUID(), title: "Mine", replaces: null, shared: false, columns },
      ...more,
    });
    expect(status).toBe(200);
    return body as DatasetSummary;
  }

  test("is answered and kept if nothing has changed", async () => {
    const owner = await signIn(realOwner);
    const { response } = await during(
      () => ask(owner, "example-invoices"),
      () => undefined,
      byClient,
    );
    expect(response).toMatchObject({ status: 200, body: { kind: "answer" } });
    expect(JSON.stringify(response.body)).toContain("Nile Studio");
    expect(stored().filter((row) => row.startsWith("dataset_conversations"))).toHaveLength(1);
    expect(service.calls.count).toBe(1);
  });

  test("by somebody whose new role has no access: like data that is not there", async () => {
    const owner = await signIn(realOwner);
    for (const role of ["personal", "baker"] as const) {
      changeRole(realOwner, "owner");
      const { response, before } = await during(
        () => ask(owner, "example-invoices"),
        () => changeRole(realOwner, role),
        byClient,
      );
      expect(codeOf(response), role).toEqual(NOT_FOUND);
      const missing = await ask(owner, "example-nothing");
      expect(response.body).toEqual(missing.body);
      expect(stored()).toEqual(before);
    }
    expect(service.calls.count).toBe(2);
  });

  test("by somebody whose new role may see other columns: asked again, and not answered as before", async () => {
    const owner = await signIn(realOwner);
    const salaries = plan({
      kind: "summary",
      groupBy: [{ field: "Team" }],
      measures: [{ as: "salary", op: "sum", field: "Expected salary" }],
    });
    const { response, before } = await during(
      () => ask(owner, "example-candidates"),
      () => changeRole(realOwner, "baker"),
      salaries,
    );
    expect(codeOf(response)).toEqual(CHANGED);
    expect(JSON.stringify(response.body)).not.toMatch(/salary|Design/);
    expect(stored()).toEqual(before);
  });

  test("goes on if the new role sees the same, and so does one about data of one's own", async () => {
    const owner = await signIn(realOwner);
    const { id } = await bring(owner);
    for (const datasetId of ["example-issues", id]) {
      changeRole(realOwner, "owner");
      const { response } = await during(
        () => ask(owner, datasetId),
        () => changeRole(realOwner, "personal"),
        howMany,
      );
      expect(response, datasetId).toMatchObject({ status: 200, body: { kind: "answer" } });
    }
  });

  test.each(ENDINGS)("is not answered when %s", async (_what, end) => {
    const owner = await signIn(realOwner);
    // Not even about data of their own, which stays there.
    const { id } = await bring(owner);
    const { response, before } = await during(
      () => ask(owner, id),
      () => end(owner),
      howMany,
    );
    expect(codeOf(response)).toEqual(SIGNED_OUT);
    expect(stored()).toEqual(before);
    expect(before.filter((row) => row.startsWith("dataset_conversations"))).toEqual([]);
    expect(before.filter((row) => row.startsWith("datasets") && row.includes(id))).toHaveLength(1);
  });

  test("about data that has been shared until now, or that is deleted in the meantime", async () => {
    const [owner, baker] = [await signIn(realOwner), await signIn(karim)];
    const first = await bring(owner, { shared: true });
    const unshare = { shared: false, replaces: { datasetId: first.id, version: 1 } };
    const revoked = await during(
      () => ask(baker, first.id),
      () => bring(owner, unshare),
      howMany,
    );
    expect(codeOf(revoked.response)).toEqual(NOT_FOUND);
    expect(stored()).toEqual(revoked.before);

    const second = await bring(owner, { shared: true });
    for (const person of [baker, owner]) {
      const { id } = person === baker ? second : first;
      const deleted = await during(
        () => ask(person, id),
        () => owner.delete(`/api/datasets/${id}`),
        howMany,
      );
      expect(codeOf(deleted.response)).toEqual(NOT_FOUND);
      expect(stored()).toEqual(deleted.before);
      expect(stored().filter((row) => row.includes(id))).toEqual([]);
    }
  });

  test("about data of which there is a newer version now: asked again, not answered from the old one", async () => {
    const owner = await signIn(realOwner);
    const { id } = await bring(owner);
    const { response, before } = await during(
      () => ask(owner, id),
      () => bring(owner, { replaces: { datasetId: id, version: 1 } }),
      howMany,
    );
    expect(codeOf(response)).toEqual(CHANGED);
    expect(stored()).toEqual(before);
    const again = await during(
      () => ask(owner, id),
      () => undefined,
      howMany,
    );
    expect(again.response).toMatchObject({ status: 200, body: { kind: "answer" } });
  });

  test("a question back or a refusal is not stored for somebody without access either", async () => {
    const owner = await signIn(realOwner);
    for (const [tool, input] of [
      ["ask_question", { question: "Which client?", choices: ["Nile Studio", "Delta Foods"] }],
      ["decline", { reason: "not_available" }],
    ] as const) {
      changeRole(realOwner, "owner");
      const { response, before } = await during(
        () => ask(owner, "example-invoices"),
        () => changeRole(realOwner, "personal"),
        { calls: [{ tool, input }] },
      );
      expect(codeOf(response), tool).toEqual(NOT_FOUND);
      expect(stored()).toEqual(before);
    }
  });
});

describe("the pick of a value", () => {
  type ValueQuestion = Extract<DatasetQueryResponse, { kind: "value_question" }>;
  /** Asked about a value that the code could not tell, the person has picked one, and the answer is awaited. */
  async function pick(meanwhile: (owner: Client) => unknown, result?: Error) {
    const { analysis } = scriptedAnalysis(
      { kind: "value_question", field: "Client", said: "Nile", choices: ["Nile Studio", "Nile"] },
      ({ access }) => service.ask().then(() => answerOf(access)),
    );
    await start({ analysis });
    const owner = await signIn(realOwner);
    const question = { datasetId: "example-invoices", text: "How much from Nile?" };
    const { body } = await owner.post("/api/datasets/query", question);
    const { conversationId, questionId, choices } = body as ValueQuestion;
    const choice = { conversationId, questionId, choiceId: choices[0]?.id };
    const { response, before } = await during(
      () => owner.post("/api/datasets/query", choice),
      () => meanwhile(owner),
      result,
    );
    return { response, before, owner, choice };
  }
  const answerOf = (access: Parameters<ReturnType<typeof engineAnalysis>["discover"]>[0]) => {
    const [first] = engineAnalysis().discover(access)?.questions ?? [];
    if (!first) throw new Error("there is nothing to say about it");
    return first;
  };

  test("is answered if nothing has changed", async () => {
    const { response } = await pick(() => undefined);
    expect(response).toMatchObject({ status: 200, body: { kind: "answer" } });
  });

  test("is not answered after the access has ended, and no answer can be kept later", async () => {
    const { response, before } = await pick(() => changeRole(realOwner, "personal"));
    expect(codeOf(response)).toEqual(NOT_FOUND);
    expect(stored()).toEqual(before);
    expect(before.join()).not.toContain("canKeep");
  });

  test("is not answered after the session has ended", async () => {
    const { response, before } = await pick((owner) => owner.delete("/api/session"));
    expect(codeOf(response)).toEqual(SIGNED_OUT);
    expect(stored()).toEqual(before);
  });

  test("a failure in the meantime says nothing about the data, and gives no access back", async () => {
    const { response, owner, choice } = await pick(
      () => changeRole(realOwner, "personal"),
      new HttpError("PROVIDER_UNAVAILABLE", "down"),
    );
    expect(codeOf(response)).toEqual([503, "PROVIDER_UNAVAILABLE"]);
    expect(JSON.stringify(response.body)).not.toMatch(/Nile|Client/);
    expect(codeOf(await owner.post("/api/datasets/query", choice))).toEqual(NOT_FOUND);
  });
});

describe("a preview of the assistant", () => {
  const cards: ViewSpec = {
    schemaVersion: 1,
    source: "tasks",
    layout: "cards",
    fields: ["priority"],
  };
  const memory: Extract<Suggestion, { kind: "memory" }>["memory"] = {
    kind: "changes",
    settings: null,
    changes: [
      {
        action: "remember",
        ...{ workspace: "tasks", preference: { key: "layout", layout: "cards" }, when: null },
        ...{ origin: "stated", replaces: null },
      },
    ],
  };
  const RESULTS: [string, Suggestion][] = [
    ["a view", { kind: "view", view: cards }],
    ["a view with something to remember", { kind: "view", view: cards, memory }],
    ["something to remember", { kind: "memory", memory }],
    ["a question", { kind: "question", question: "Which ones?", choices: ["All", "Mine"] }],
    ["a refusal", { kind: "failure", reason: "not_supported" }],
  ];
  const interpret: Assistant = () => service.ask();
  beforeEach(() => start({ interpret }));
  const ask = (person: Client, request = "Show my tasks as cards", workspace = "tasks") =>
    person.post("/api/agent/preview", { workspace, request, locale: "en" });
  const OF_A_PREVIEW = /^(previews|questions|memory_suggestions) /;

  test.each(RESULTS)("%s is prepared if nothing has changed", async (_what, result) => {
    const owner = await signIn(realOwner);
    const { response, before } = await during(
      () => ask(owner),
      () => undefined,
      result,
    );
    expect(response.status).toBe(200);
    expect(stored().length > before.length).toBe(result.kind !== "failure");
    expect(service.calls.count).toBe(1);
  });

  test.each(RESULTS)(
    "%s is not for somebody whose new role has no part in it",
    async (_, result) => {
      const owner = await signIn(realOwner);
      const { response, before } = await during(
        () => ask(owner),
        () => changeRole(realOwner, "personal"),
        result,
      );
      expect(codeOf(response)).toEqual(FORBIDDEN);
      expect(stored()).toEqual(before);
      expect(before.filter((row) => OF_A_PREVIEW.test(row))).toEqual([]);
      expect(service.calls.count).toBe(1);
    },
  );

  test.each(ENDINGS)("is not prepared when %s", async (_what, end) => {
    const owner = await signIn(realOwner);
    const { response, before } = await during(
      () => ask(owner),
      () => end(owner),
      { kind: "view", view: cards, memory },
    );
    expect(codeOf(response)).toEqual(SIGNED_OUT);
    expect(stored()).toEqual(before);
    expect(before.filter((row) => OF_A_PREVIEW.test(row))).toEqual([]);
  });

  test("a set phrase, used because the model is out, is no way around it", async () => {
    const owner = await signIn(realOwner);
    const down = new HttpError("PROVIDER_UNAVAILABLE", "down");
    const phrase = () => ask(owner, "Only show full trays", "orders");
    const without = await during(phrase, () => undefined, down);
    expect(without.response).toMatchObject({ status: 200, body: { withoutModel: true } });
    const { response, before } = await during(
      phrase,
      () => changeRole(realOwner, "personal"),
      down,
    );
    expect(codeOf(response)).toEqual(FORBIDDEN);
    expect(stored()).toEqual(before);
  });

  test("goes on for an owner who is a baker now, because both have these records", async () => {
    const owner = await signIn(realOwner);
    const { response } = await during(
      () => ask(owner),
      () => changeRole(realOwner, "baker"),
      { kind: "view", view: cards },
    );
    expect(response).toMatchObject({ status: 200, body: { status: "success" } });
  });

  test("the answer for one person is not stopped by what happens to another", async () => {
    const [owner, baker] = [await signIn(realOwner), await signIn(karim)];
    const { response } = await during(
      () => ask(owner),
      async () => {
        changeRole(karim, null);
        expect((await baker.get("/api/me")).status).toBe(401);
      },
      { kind: "view", view: cards },
    );
    expect(response.status).toBe(200);
  });
});

test("a demonstration that has ended while the model works gets no answer", async () => {
  const registry = openOperations(":memory:");
  const visitors = visitorDemos({
    ...{ registry, directory: null, mostAtOnce: 1 },
    open: (records, tenantId) =>
      workspaceApi({
        ...{ db: records, tenantId },
        agent: { interpret: () => service.ask(), hasModel: true, dailyLimit: 5 },
      }),
  });
  stops.push(() => {
    visitors.close();
    registry.close();
  });
  await start({ visitors });
  const begun = await fetch(`${server.url}/api/demo/start`, { method: "POST" });
  const headers = {
    ...{ cookie: cookiesOf(begun), "content-type": "application/json" },
    [DEMO_ROLE_HEADER]: "owner",
  };
  const send = (method: string, path: string, body?: object) =>
    fetch(server.url + path, { method, headers, ...(body && { body: JSON.stringify(body) }) });
  const request = { workspace: "tasks", request: "Show cards", locale: "en" };
  const { response } = await during(
    () => send("POST", "/api/agent/preview", request),
    async () => expect((await send("DELETE", "/api/session")).status).toBe(204),
    { kind: "question", question: "Which ones?", choices: [] },
  );
  expect(codeOf({ status: response.status, body: await response.json() })).toEqual(SIGNED_OUT);
  // It is an ordinary end, and nothing that somebody would have to look into.
  expect(log.mock.calls).toEqual([]);
});

test("signing out counts also while the provider is asked who it is", async () => {
  await start();
  const owner = await signIn(realOwner);
  const check = vi.spyOn(identity, "check").mockImplementation(() => service.ask());
  for (const path of ["/api/orders", "/api/me"]) {
    const { response } = await during(
      () => owner.get(path),
      () => owner.delete("/api/session"),
      { identity: realOwner, renewed: "a newer session" },
    );
    expect(codeOf(response), path).toEqual(SIGNED_OUT);
  }
  // The second one has no session to ask about.
  expect(check).toHaveBeenCalledTimes(1);
});

describe("an upload that takes its time", () => {
  /** Sends the first part, does something else once the server knows who it is, and then sends the rest. */
  async function upload(person: Client, path: string, type: string, parts: Buffer[], end: Change) {
    // It also remembers the uploads before this one.
    const known = vi.spyOn(identity, "check").mockClear();
    const upload = httpRequest(server.url + path, {
      ...{ method: "POST", headers: { cookie: person.cookie, "content-type": type } },
    });
    const response = new Promise<{ status: number; body: unknown }>((resolve, reject) => {
      upload.on("error", reject).on("response", (res) => {
        text(res).then(
          (body) => resolve({ status: res.statusCode ?? 0, body: JSON.parse(body) as unknown }),
          reject,
        );
      });
    });
    upload.write(parts[0]);
    await vi.waitFor(() => expect(known).toHaveBeenCalled());
    await end(person);
    const before = stored();
    upload.end(parts[1]);
    return { response: await response, before };
  }
  type Change = (person: Client) => unknown;
  const nothing: Change = () => undefined;
  const FILE = [Buffer.from("Lesson,Hours\n2026-10-05,"), Buffer.from("1.5\n")];
  /** Just enough to be taken for a recording. */
  const RECORDING = [Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(64)];

  test("of a file is not read or kept for somebody who may not import any more", async () => {
    await start();
    const owner = await signIn(realOwner);
    const send = (end: Change) => upload(owner, "/api/datasets/imports", "text/csv", FILE, end);
    expect((await send(nothing)).response).toMatchObject({
      status: 200,
      body: { status: "ready" },
    });
    const refused = await send(() => changeRole(realOwner, "baker"));
    expect(codeOf(refused.response)).toEqual(FORBIDDEN);
    expect(stored()).toEqual(refused.before);
    const ended = await send(() => changeRole(realOwner, null));
    expect(codeOf(ended.response)).toEqual(SIGNED_OUT);
    expect(stored()).toEqual(ended.before);
  });

  test("of a recording does not reach the paid service after the session has ended", async () => {
    const transcribe = vi.fn(() => Promise.resolve({ text: "Show cards", unsure: [] }));
    await start({ transcribe });
    const owner = await signIn(realOwner);
    const send = (end: Change) =>
      upload(owner, "/api/agent/transcribe", "audio/webm", RECORDING, end);
    expect((await send(nothing)).response).toMatchObject({ status: 200 });
    const { response, before } = await send((person) => person.delete("/api/session"));
    expect(codeOf(response)).toEqual(SIGNED_OUT);
    expect(transcribe).toHaveBeenCalledTimes(1);
    expect(stored()).toEqual(before);
  });
});

describe("a transcription that takes its time", () => {
  const SAID = "Show the late invoices";
  beforeEach(() =>
    start({ transcribe: async () => ({ text: await service.ask<string>(), unsure: [] }) }),
  );
  const transcribe = async (person: Client) => {
    const response = await fetch(`${server.url}/api/agent/transcribe`, {
      method: "POST",
      headers: { cookie: person.cookie, "content-type": "audio/webm" },
      body: Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(64)]),
    });
    return { status: response.status, body: await response.json() };
  };
  /** How often the service was asked, and how often that was counted. */
  const used = () => [
    service.calls.count,
    stored().filter((row) => row.startsWith("provider_requests")).length,
  ];

  test("is returned if nothing has changed, and asked for and counted once", async () => {
    const owner = await signIn(realOwner);
    const { response } = await during(
      () => transcribe(owner),
      () => undefined,
      SAID,
    );
    expect(response).toEqual({ status: 200, body: { text: SAID } });
    expect(used()).toEqual([1, 1]);
  });

  test("without any speech is still reported as that", async () => {
    const owner = await signIn(realOwner);
    const { response } = await during(
      () => transcribe(owner),
      () => undefined,
      "  ",
    );
    expect(codeOf(response)).toEqual([400, "BAD_REQUEST"]);
    expect(JSON.stringify(response.body)).toContain("No speech was heard");
    expect(used()).toEqual([1, 1]);
  });

  test.each(ENDINGS)("is not returned when %s", async (_what, end) => {
    // Whether anything was said is not told either.
    for (const [index, text] of [SAID, "  "].entries()) {
      identity.sessions.clear();
      const owner = await signIn(realOwner);
      const { response, before } = await during(
        () => transcribe(owner),
        () => end(owner),
        text,
      );
      expect(codeOf(response)).toEqual(SIGNED_OUT);
      expect(JSON.stringify(response.body)).not.toMatch(/invoices|speech/);
      expect(stored()).toEqual(before);
      expect(used()).toEqual([index + 1, index + 1]);
    }
  });
});

describe("orders from the file service", () => {
  const FILE = "order_id,customer,quantity,pickup_time\n42,Mona,6,18:00\n";
  const content: FileContent = {
    ...{ id: "1", name: "orders.csv", version: "1", checksum: "a".repeat(40) },
    bytes: Buffer.from(FILE),
  };
  const files: FileStore = {
    source: ["stand-in"],
    list: () => service.ask(),
    read: () => service.ask(),
  };
  beforeEach(() => start({ files }));
  const { id: fileId, version, checksum } = content;
  const REQUESTS: [string, (person: Client) => ReturnType<Client["get"]>, unknown][] = [
    [
      "the list of files",
      (person) => person.get("/api/imports/orders/files"),
      {
        files: [{ id: "1", name: "orders.csv", size: 60, modifiedAt: "2026-12-20T10:00:00Z" }],
        isPartial: false,
      },
    ],
    [
      "what is in a file",
      (person) => person.post("/api/imports/orders/preview", { fileId }),
      content,
    ],
    [
      "bringing them in",
      (person) =>
        person.post("/api/imports/orders/confirm", {
          ...{ actionId: randomUUID(), fileId, version, checksum },
        }),
      content,
    ],
  ];

  test.each(REQUESTS)("%s: only for whoever is still an owner", async (_what, send, result) => {
    const owner = await signIn(realOwner);
    for (const role of ["personal", "baker"] as const) {
      changeRole(realOwner, "owner");
      const { response, before } = await during(
        () => send(owner),
        () => changeRole(realOwner, role),
        result,
      );
      expect(codeOf(response), role).toEqual(FORBIDDEN);
      expect(JSON.stringify(response.body)).not.toMatch(/Mona|orders\.csv/);
      expect(stored()).toEqual(before);
    }
    changeRole(realOwner, "owner");
    const { response, before } = await during(
      () => send(owner),
      () => owner.delete("/api/session"),
      result,
    );
    expect(codeOf(response)).toEqual(SIGNED_OUT);
    expect(stored()).toEqual(before);
  });

  test.each(REQUESTS)("%s: as always if nothing has changed", async (_what, send, result) => {
    const owner = await signIn(realOwner);
    const { response } = await during(
      () => send(owner),
      () => undefined,
      result,
    );
    expect(response.status).toBe(200);
  });
});
