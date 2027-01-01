import { randomUUID } from "node:crypto";
import type { ImportPreview, MeResponse, ViewSpec } from "@myside/contracts";
import { exampleOrders } from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../src/infrastructure/database.js";
import { engineAnalysis } from "../src/modules/dataset-api/engine-analysis.js";
import type { Suggestion } from "../src/modules/agent/assistant.js";
import { resetDemonstration } from "../src/modules/demo/reset.js";
import { fakeIdentity } from "./fake-identity.js";
import { startServer, type Client, type TestServer } from "./server.js";

/*
 * The example orders and tasks are shared, so a reset of them is for everyone. Data that a person brought in, what they asked
 * about it and what they kept have nothing to do with these examples, and stay for everyone, also for whoever resets. Here
 * everybody has something in every table that names a person, and only the right rows may change.
 */

const cards: ViewSpec = {
  schemaVersion: 1,
  source: "tasks",
  layout: "cards",
  fields: ["priority"],
};
const TENANT = "org-1";
/** What belongs to the views of the examples. Of whoever resets, it goes back to the start. */
const OF_THE_EXAMPLES = ["previews", "temporary_views", "view_decisions", "views"];

let server: TestServer;
let db: Database;
let interpretation: Suggestion;
/** The two accounts of the demonstration, and two people who only share its records. */
let demo: Record<"owner" | "baker", Client>;
let people: Record<"nadia" | "karim", Client>;
let identity: ReturnType<typeof fakeIdentity>;
const add = (id: string, role: MeResponse["role"]) => server.addPerson(identity, id, role);

beforeEach(async () => {
  interpretation = { kind: "view", view: cards };
  identity = fakeIdentity();
  server = await startServer({
    ...{ tenantId: TENANT, analysis: engineAnalysis(), identity },
    interpret: () => Promise.resolve(interpretation),
  });
  db = server.db;
  demo = { owner: await server.signIn("owner"), baker: await server.signIn("baker") };
  people = { nadia: add("nadia", "owner"), karim: add("karim", "baker") };
  for (const id of ["user-owner", "user-baker", "nadia", "karim"]) fill(id, TENANT);
});
afterEach(() => server.stop());

/** One row in every table that a person can have something in. The same person can also be known to another organization. */
function fill(id: string, tenant: string): void {
  const about = `${tenant}-${id}`;
  const insert = (table: string, ...values: (string | number | null)[]) =>
    db
      .prepare(`INSERT OR IGNORE INTO ${table} VALUES (${values.map(() => "?").join()})`)
      .run(...values);
  const later = Date.now() + 3_600_000;
  insert("previews", `preview-${about}`, id, "tasks", "{}", Date.now());
  insert("questions", `preview-${about}`, "What I said");
  insert("views", id, "tasks", 3, JSON.stringify(cards));
  insert("temporary_views", id, "tasks", JSON.stringify(cards), later);
  insert("actions", id, `action-${about}`, "{}", "{}");
  insert("preferences", id, 1, 7, "ar");
  insert("view_decisions", null, id, "tasks", `decision of ${about}`);
  insert("declined_suggestions", id, "tasks", "layout");
  insert("memory_suggestions", `suggestion-${about}`, tenant, id, "[]", Date.now());
  insert(
    ...["memories", `memory-${about}`, tenant, id, 1, null, "layout", "{}"],
    ...[null, "stated", "2026-12-01T10:00:00.000Z"],
  );
  insert("dataset_imports", `import-${about}`, tenant, id, "{}", Date.now());
  insert("dataset_conversations", `chat-${about}`, tenant, id, "any", 1, "{}", later);
  // Only this organization has the examples.
  if (tenant !== TENANT) return;
  insert(
    ...["saved_views", `kept-${about}`, tenant, id, "example-issues"],
    ...[1, "Kept", "auto", "{}", Date.now()],
  );
}

/** Everything that names this person, in every table there is, also in those that are added later. */
function ownedBy(id: string): Record<string, unknown[]> {
  const tables = db
    .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name")
    .all() as unknown as { name: string }[];
  const named = tables.filter(({ name }) =>
    (db.prepare(`PRAGMA table_info(${name})`).all() as unknown as { name: string }[]).some(
      (column) => column.name === "user_id",
    ),
  );
  return Object.fromEntries(
    named.map(({ name }) => [name, db.prepare(`SELECT * FROM ${name} WHERE user_id = ?`).all(id)]),
  );
}
/** Everything but the views of the examples, and the actions, to which the reset itself is added. */
const unrelated = (id: string) =>
  Object.fromEntries(
    Object.entries(ownedBy(id)).filter(
      ([table]) => ![...OF_THE_EXAMPLES, "actions"].includes(table),
    ),
  );
const reset = (person: Client) => person.post("/api/demo/reset", { actionId: randomUUID() });
const viewOf = async (person: Client) =>
  (await person.get("/api/view?workspace=tasks")).body as { current: object | null };

describe("a reset of the examples", () => {
  test("by an account of the demonstration, changes nothing of anybody else", async () => {
    const before = [ownedBy("nadia"), ownedBy("karim")];
    db.exec("UPDATE orders SET completed = 1");
    const { status, body } = await reset(demo.owner);
    expect([status, body]).toMatchObject([200, { orders: exampleOrders }]);
    expect([ownedBy("nadia"), ownedBy("karim")]).toEqual(before);
  });

  test("by one of two owners, returns only their own view of the examples", async () => {
    const others = ["user-owner", "user-baker", "karim"];
    const before = others.map(ownedBy);
    expect((await reset(people.nadia)).status).toBe(200);
    expect(others.map(ownedBy)).toEqual(before);
    expect(ownedBy("nadia")).toMatchObject({
      views: [{ version: 4, spec: null }],
      ...{ previews: [], temporary_views: [], view_decisions: [] },
    });
    expect((await viewOf(people.nadia)).current).toBeNull();
    expect((await viewOf(people.karim)).current).not.toBeNull();
  });

  test.each(["user-owner", "nadia"])("by %s, keeps all else that is theirs", async (id) => {
    // The same person can be known to another organization as well.
    fill(id, "org-2");
    const before = unrelated(id);
    for (const table of ["dataset_imports", "dataset_conversations", "memory_suggestions"]) {
      expect(before[table], table).toHaveLength(2);
    }
    expect(before).toMatchObject({ saved_views: [{}], memories: [{}, {}], preferences: [{}] });
    expect((await reset(id === "nadia" ? people.nadia : demo.owner)).status).toBe(200);
    expect(unrelated(id)).toEqual(before);
    expect(ownedBy(id).actions).toHaveLength(3);
  });

  test("by the command on the server, which nobody signed in asks for", () => {
    const before = [ownedBy("nadia"), ownedBy("karim")];
    const demos = ["user-owner", "user-baker"];
    const kept = demos.map(unrelated);
    resetDemonstration(db);
    expect([ownedBy("nadia"), ownedBy("karim")]).toEqual(before);
    expect(demos.map(unrelated)).toEqual(kept);
    for (const id of demos) {
      expect(ownedBy(id)).toMatchObject({ views: [{ spec: null }], temporary_views: [] });
    }
  });

  test("returns the other account of the demonstration to the original view, and keeps its own data", async () => {
    const before = unrelated("user-baker");
    await reset(demo.owner);
    expect((await viewOf(demo.baker)).current).toBeNull();
    expect(unrelated("user-baker")).toEqual(before);
  });
});

describe("work that was begun before a reset", () => {
  const FILE = "Patient,Visit,Minutes\nA. N.,2026-11-02,30\nB. K.,2026-11-09,45\n";
  async function read(person: Client) {
    const response = await fetch(`${server.url}/api/datasets/imports`, {
      method: "POST",
      headers: { cookie: person.cookie, "content-type": "text/csv" },
      body: FILE,
    });
    const preview = (await response.json()) as ImportPreview;
    if (preview.status !== "ready") throw new Error("refused");
    return preview;
  }

  test.each([
    ["whoever did it", () => people.nadia],
    ["somebody else", () => demo.owner],
  ])("goes on after one by %s: a file, a conversation, a kept view", async (_name, who) => {
    const { importId, columns } = await read(people.nadia);
    const question = { datasetId: "example-expenses" };
    const { body: discovery } = await people.nadia.get("/api/datasets/example-expenses/discovery");
    const [first, second] = (discovery as { questions: { id: string }[] }).questions;
    const ask = (suggestionId = "", conversationId?: string) =>
      people.nadia.post("/api/datasets/query", { ...question, suggestionId, conversationId });
    const answer = (await ask(first?.id)).body as { conversationId: string; answerId: string };
    const { conversationId, answerId } = answer;
    const keep = (title: string) =>
      people.nadia.post("/api/saved-views", {
        ...{ actionId: randomUUID(), conversationId, answerId, title, display: "auto" },
      });
    const kept = (await keep("From before")).body as { id: string };

    expect((await reset(who())).status).toBe(200);

    // The same conversation, with the answer that was given before.
    const next = await ask(second?.id, conversationId);
    expect(next).toMatchObject({ status: 200, body: { conversationId } });
    expect((await keep("Kept after")).status).toBe(200);
    expect((await people.nadia.get(`/api/saved-views/${kept.id}`)).body).toMatchObject({
      ...{ status: "ready", view: { title: "From before" } },
    });
    const confirmed = await people.nadia.post(`/api/datasets/imports/${importId}/confirm`, {
      ...{ actionId: randomUUID(), title: "Clinic visits", replaces: null, shared: false },
      columns: columns.map(({ index, name }) => ({
        ...{ index, name, reading: "auto", fieldClass: "personal" },
      })),
    });
    expect(confirmed.status).toBe(200);
    const { id } = confirmed.body as { id: string };
    expect((await people.nadia.get(`/api/datasets/${id}`)).body).toMatchObject({
      ...{ title: "Clinic visits", mine: true, recordCount: 2 },
    });
    // And what is there already outlives the next one.
    await reset(who());
    expect((await people.nadia.get(`/api/datasets/${id}`)).status).toBe(200);
    expect((await people.nadia.get("/api/saved-views")).body).toMatchObject({
      views: expect.arrayContaining([expect.objectContaining({ id: kept.id })]) as unknown,
    });
  });

  test("a preference that was offered beside a view can still be confirmed, and the view cannot", async () => {
    const likes = {
      workspace: "tasks" as const,
      preference: { key: "layout" as const, layout: "cards" as const },
    };
    interpretation = {
      ...{ kind: "view", view: cards },
      memory: {
        kind: "changes",
        changes: [{ ...likes, action: "remember", when: null, origin: "stated", replaces: null }],
        settings: null,
      },
    };
    const proposed = (
      await people.nadia.post("/api/agent/preview", {
        ...{ workspace: "tasks", request: "I like cards", locale: "en" },
      })
    ).body as { previewId: string; memory: { suggestionId: string } };
    db.exec("DELETE FROM memories");
    await reset(people.nadia);
    const applied = await people.nadia.post("/api/view/apply", {
      ...{ target: "preview", actionId: randomUUID(), option: "requested" },
      ...{ expectedViewVersion: 4, previewId: proposed.previewId },
    });
    expect(applied.status).toBe(404);
    const { suggestionId } = proposed.memory;
    const decision = { actionId: randomUUID(), suggestionId, decision: "confirm" };
    expect(await people.nadia.post("/api/memory/decide", decision)).toMatchObject({
      ...{ status: 200, body: { memories: [likes] } },
    });
  });

  test("cannot approve a proposal that was tested on the records from before", async () => {
    db.exec("DELETE FROM temporary_views WHERE user_id = 'karim'");
    const proposal = (
      await people.karim.post("/api/agent/preview", {
        ...{ workspace: "tasks", request: "cards", locale: "en" },
      })
    ).body as { previewId: string; basedOn: { viewVersion: number } };
    await reset(people.nadia);
    const applied = await people.karim.post("/api/view/apply", {
      ...{ target: "preview", actionId: randomUUID(), option: "requested" },
      expectedViewVersion: proposal.basedOn.viewVersion,
      previewId: proposal.previewId,
    });
    expect(applied).toMatchObject({ status: 410, body: { error: { code: "PREVIEW_EXPIRED" } } });
  });
});
