import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  MemoriesResponseSchema,
  PersonalPreviewResponseSchema,
  ViewResponseSchema,
  type MemorySuggestion,
  type ViewSpec,
} from "@myside/contracts";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openDatabase, type Database } from "../src/infrastructure/database.js";
import type { AssistantContext, Suggestion } from "../src/modules/agent/assistant.js";
import type { MemoryChange, Preference } from "../src/modules/memory/memory.js";
import { sqlitePreferences } from "../src/modules/preferences/preferences.store.js";
import { startServer, type Client, type TestServer } from "./server.js";

/* Memory as people use it: real requests, sessions and storage. Only the understanding is scripted. */

const table: ViewSpec = {
  schemaVersion: 1,
  source: "tasks",
  layout: "table",
  fields: ["priority"],
};
const cards: ViewSpec = { ...table, layout: "cards" };
const likes = (layout: "table" | "cards"): Preference => ({ key: "layout", layout });
type Remember = Extract<MemoryChange, { action: "remember" }>;
const remember = (preference: Preference, more: Partial<Remember> = {}): Remember => ({
  action: "remember",
  workspace: "tasks",
  preference,
  when: null,
  origin: "stated",
  replaces: null,
  ...more,
});
const changing = (...changes: MemoryChange[]): Suggestion => ({
  kind: "memory",
  memory: { kind: "changes", changes, settings: null },
});

let dir: string;
let server: TestServer;
let baker: Client;
let owner: Client;
/** Answers the next request, from what the server says about the person. */
let understand: (context: AssistantContext) => Suggestion;
let known: AssistantContext["personal"] | null;

async function start(db: Database = openDatabase(join(dir, "test.db")), tenantId?: string) {
  server = await startServer({
    db,
    tenantId,
    preferences: sqlitePreferences(db),
    interpret: (_request, context) => {
      known = context.personal;
      return Promise.resolve(understand(context));
    },
  });
  [baker, owner] = [await server.signIn("baker"), await server.signIn("owner")];
}
const stop = async () => {
  await server.stop();
  server.db.close();
};
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "myside-memory-"));
  known = null;
  await start();
});
afterEach(async () => {
  await stop();
  rmSync(dir, { recursive: true });
  vi.useRealTimers();
});

async function ask(suggestion: typeof understand | Suggestion, person = baker) {
  understand = typeof suggestion === "function" ? suggestion : () => suggestion;
  const { status, body } = await person.post("/api/agent/preview", {
    workspace: "tasks",
    request: "anything",
    locale: "en",
  });
  expect(status).toBe(200);
  return PersonalPreviewResponseSchema.parse(body);
}
async function suggest(...changes: MemoryChange[]): Promise<MemorySuggestion> {
  const response = await ask(changing(...changes));
  if (response.status !== "memory" || !response.suggestion) throw new Error("no suggestion");
  return response.suggestion;
}
const decide = (
  suggestionId: string,
  decision = "confirm",
  person = baker,
  actionId = randomUUID(),
) => person.post("/api/memory/decide", { actionId, suggestionId, decision });
const forget = (id: string, expectedVersion: number, person = baker) =>
  person.post("/api/memory/forget", { actionId: randomUUID(), id, expectedVersion });
const memories = async (person = baker) =>
  MemoriesResponseSchema.parse((await person.get("/api/memory")).body).memories;
const confirmed = async (...changes: MemoryChange[]) => {
  expect((await decide((await suggest(...changes)).suggestionId)).status).toBe(200);
  return memories();
};
const view = async (person = baker) =>
  ViewResponseSchema.parse((await person.get("/api/view?workspace=tasks")).body);
async function apply(answer: Suggestion, person = baker) {
  const proposal = await ask(answer, person);
  if (proposal.status !== "success") throw new Error("expected a proposal");
  const response = await person.post("/api/view/apply", {
    target: "preview",
    actionId: randomUUID(),
    expectedViewVersion: proposal.basedOn.viewVersion,
    previewId: proposal.previewId,
    option: "requested",
  });
  expect(response.status).toBe(200);
  return ViewResponseSchema.parse(response.body);
}
const goBack = (target: "saved" | "original", expectedViewVersion: number, person = baker) =>
  person.post("/api/view/apply", {
    target,
    actionId: randomUUID(),
    expectedViewVersion,
    workspace: "tasks",
  });
const rows = (name: string) =>
  (server.db.prepare(`SELECT count(*) AS n FROM ${name}`).get() as { n: number }).n;

describe("a memory", () => {
  test("is confirmed, survives a restart, is recalled, corrected and forgotten", async () => {
    const suggestion = await suggest(remember(likes("cards")));
    expect(suggestion.changes).toEqual([
      {
        action: "remember",
        workspace: "tasks",
        preference: likes("cards"),
        when: null,
        replaces: null,
      },
    ]);
    // Suggesting has saved nothing.
    expect(await memories()).toEqual([]);
    expect((await decide(suggestion.suggestionId)).body).toMatchObject({
      memories: [{ version: 1, preference: likes("cards") }],
    });

    await stop();
    await start();
    await ask({ kind: "failure", reason: "not_understood" });
    const [stored] = known?.memories ?? [];
    expect(stored).toMatchObject({ preference: likes("cards"), version: 1, origin: "stated" });

    const correction = await suggest(
      remember(likes("table"), { origin: "corrected", replaces: stored! }),
    );
    expect(correction.changes).toMatchObject([{ replaces: likes("cards") }]);
    await decide(correction.suggestionId);
    const [corrected] = await memories();
    expect(corrected).toMatchObject({ id: stored?.id, version: 2, preference: likes("table") });

    expect((await forget(corrected!.id, 1)).status).toBe(409);
    expect((await forget(corrected!.id, 2)).body).toEqual({ memories: [] });
    expect((await forget(corrected!.id, 2)).status).toBe(404);
    // No copy stays behind in the answers that are kept for retries.
    expect(JSON.stringify(server.db.prepare("SELECT response FROM actions").all())).not.toMatch(
      /layout|table/,
    );
  });

  test("is private to a person and to an organization", async () => {
    const [mine] = await confirmed(remember(likes("cards")));
    expect(await memories(owner)).toEqual([]);
    expect((await forget(mine!.id, 1, owner)).status).toBe(404);
    const { suggestionId } = await suggest(remember(likes("table"), { workspace: null }));
    expect((await decide(suggestionId, "confirm", owner)).status).toBe(404);
    expect((await decide(suggestionId, "reject", owner)).status).toBe(404);
    expect((await decide(suggestionId)).status).toBe(200);

    const { db } = server;
    await server.stop();
    await start(db, "org_other");
    expect(await memories()).toEqual([]);
    expect((await server.anonymous.get("/api/memory")).status).toBe(401);
    expect((await server.anonymous.post("/api/memory/decide", {})).status).toBe(401);
  });

  test("is decided once, whatever is repeated or sent at the same time", async () => {
    const { suggestionId } = await suggest(remember(likes("cards")));
    const actionId = randomUUID();
    const answers = await Promise.all(
      Array.from({ length: 5 }, () => decide(suggestionId, "confirm", baker, actionId)),
    );
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
    expect(await memories()).toHaveLength(1);
    expect((await decide(suggestionId)).status).toBe(404);
    expect((await decide(suggestionId, "reject", baker, actionId)).status).toBe(409);
  });

  test("that has changed since is not overwritten, and a failed decision changes nothing", async () => {
    const first = await suggest(remember(likes("cards")));
    const second = await suggest(remember(likes("table")));
    await decide(first.suggestionId);
    expect((await decide(second.suggestionId)).status).toBe(409);
    expect(await memories()).toMatchObject([{ preference: likes("cards"), version: 1 }]);

    const both = await suggest(
      remember(likes("table"), { workspace: null }),
      remember(likes("table")),
    );
    expect((await decide(both.suggestionId)).status).toBe(409);
    expect(await memories()).toHaveLength(1);
  });

  test("and a setting are confirmed together or not at all", async () => {
    const pending = (): Suggestion => ({
      kind: "memory",
      memory: {
        kind: "changes",
        changes: [remember(likes("cards"))],
        settings: { expectedVersion: 0, changes: { ovenCapacity: 5 } },
      },
    });
    const response = await ask(pending());
    if (response.status !== "memory" || !response.suggestion) throw new Error("no suggestion");
    expect(response.suggestion.changes[1]).toEqual({
      action: "set",
      settings: { ovenCapacity: 5 },
    });
    await baker.patch("/api/preferences", { expectedVersion: 0, changes: { locale: "ar" } });
    expect((await decide(response.suggestion.suggestionId)).status).toBe(409);
    expect(await memories()).toEqual([]);
    expect((await baker.get("/api/preferences")).body).toMatchObject({
      preferences: { ovenCapacity: null, locale: "ar" },
    });
  });

  test("cannot be confirmed too late", async () => {
    const { suggestionId } = await suggest(remember(likes("cards")));
    server.db.exec("UPDATE memory_suggestions SET created_at = created_at - 3700000");
    const late = await decide(suggestionId);
    expect([late.status, late.body]).toMatchObject([410, { error: { code: "PREVIEW_EXPIRED" } }]);
    expect(await memories()).toEqual([]);
  });

  test("that is damaged is left out, and the rest still works", async () => {
    await confirmed(remember(likes("cards")));
    server.db.exec("UPDATE memories SET preference = '{'");
    expect(await memories()).toEqual([]);
    expect((await ask({ kind: "failure", reason: "not_understood" })).status).toBe("failure");
  });

  test.each([
    ["a permission", { key: "permission", value: "finance.read" }],
    ["markup", { key: "layout", layout: "<b>" }],
  ])("%s from an interpreter is never even suggested", async (_name, preference) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    understand = () => changing(remember(preference as unknown as Preference));
    const res = await baker.post("/api/agent/preview", {
      workspace: "tasks",
      request: "anything",
      locale: "en",
    });
    expect(res.status).toBe(503);
    expect(rows("memory_suggestions")).toBe(0);
  });
});

test("approving a view and confirming a memory are separate", async () => {
  const both: Suggestion = {
    kind: "view",
    view: cards,
    asked: ["layout"],
    memory: { kind: "changes", changes: [remember(likes("cards"))], settings: null },
  };
  await apply(both);
  expect(await memories()).toEqual([]);

  const proposal = await ask({ ...both, view: table });
  if (proposal.status !== "success" || !proposal.memory) throw new Error("no suggestion");
  await decide(proposal.memory.suggestionId);
  expect(await memories()).toHaveLength(1);
  expect(await view()).toMatchObject({ viewVersion: 1, current: { view: cards } });
});

describe("a temporary view", () => {
  const forNow = (chosen: ViewSpec): Suggestion => ({
    kind: "view",
    view: chosen,
    temporary: true,
  });

  test("is in front of the saved view, which comes back unchanged", async () => {
    await apply({ kind: "view", view: cards });
    expect(await apply(forNow(table))).toMatchObject({
      viewVersion: 2,
      temporary: true,
      current: { view: table },
    });
    // After a restart too, and the agent builds on what the person sees.
    await stop();
    await start();
    expect(await view()).toMatchObject({ temporary: true, current: { view: table } });
    await ask((context) => {
      expect(context.currentView).toEqual(table);
      return { kind: "failure", reason: "not_understood" };
    });
    expect((await goBack("saved", 1)).status).toBe(409);
    expect((await goBack("saved", 2)).body).toMatchObject({
      viewVersion: 3,
      current: { view: cards },
    });
    expect(await view()).not.toHaveProperty("temporary");
    // There is nothing to return to now, so nothing changes.
    expect((await goBack("saved", 3)).body).toMatchObject({ viewVersion: 3 });
    expect((await view(owner)).viewVersion).toBe(0);
  });

  test("ends by itself, and with the next view", async () => {
    await apply(forNow(cards));
    expect((await view()).current?.view).toEqual(cards);
    server.db.exec("UPDATE temporary_views SET expires_at = 1");
    expect(await view()).toMatchObject({ current: null, viewVersion: 1 });

    await apply(forNow(cards));
    await apply({ kind: "view", view: { ...table, fields: [] } });
    expect(rows("temporary_views")).toBe(0);
    expect(await view()).toMatchObject({ current: { view: { layout: "table" } } });
    await apply(forNow(cards));
    expect((await goBack("original", 4)).body).toMatchObject({ current: null, viewVersion: 5 });
  });
});

describe("a choice that is made again and again", () => {
  const choose = (chosen: ViewSpec): Suggestion => ({
    kind: "view",
    view: chosen,
    asked: ["layout"],
  });
  /** Chooses cards three times, with the original view in between. */
  async function insist() {
    let last = await apply(choose(cards));
    for (let round = 0; round < 2; round++) {
      await goBack("original", last.viewVersion);
      last = await apply(choose(cards));
    }
    return last;
  }

  test("is suggested once it is a habit, and is remembered only if confirmed", async () => {
    const { suggestion, viewVersion } = await insist();
    expect(suggestion?.changes).toMatchObject([{ action: "remember", preference: likes("cards") }]);
    expect(await view()).not.toHaveProperty("suggestion");
    expect(await memories()).toEqual([]);
    await decide(suggestion!.suggestionId);
    expect(await memories()).toMatchObject([{ preference: likes("cards") }]);
    await goBack("original", viewVersion);
    expect(await apply(choose(cards))).not.toHaveProperty("suggestion");
  });

  test("is not suggested again after a refusal, for views of now, or for anyone else", async () => {
    const { suggestion, viewVersion } = await insist();
    await decide(suggestion!.suggestionId, "reject");
    await goBack("original", viewVersion);
    expect(await apply(choose(cards))).not.toHaveProperty("suggestion");
    expect(await memories()).toEqual([]);
    expect(await apply(choose(cards), owner)).not.toHaveProperty("suggestion");
    const decisions = rows("view_decisions");
    await apply({ ...choose(table), temporary: true } as Suggestion);
    expect(rows("view_decisions")).toBe(decisions);
  });

  test("is not suggested right after it was forgotten", async () => {
    const { suggestion, viewVersion } = await insist();
    await decide(suggestion!.suggestionId);
    const [stored] = await memories();
    await forget(stored!.id, 1);
    await goBack("original", viewVersion);
    expect(await apply(choose(cards))).not.toHaveProperty("suggestion");
  });
});

describe("resetting from the app", () => {
  const reset = (person: Client, actionId = randomUUID()) =>
    person.post("/api/demo/reset", { actionId });
  const bake = (expectedRecordsVersion: number) =>
    baker.post("/api/trays/complete", {
      actionId: randomUUID(),
      expectedRecordsVersion,
      capacity: 6,
      trayNumber: 1,
    });

  test("is for owners, happens once, and keeps what people confirmed", async () => {
    await confirmed(remember(likes("cards")));
    await apply({ kind: "view", view: cards, temporary: true });
    await bake(1);
    expect((await reset(baker)).status).toBe(403);
    expect((await server.anonymous.post("/api/demo/reset", {})).status).toBe(401);

    const actionId = randomUUID();
    const first = await reset(owner, actionId);
    expect([first.status, first.body]).toMatchObject([
      200,
      { recordsVersion: 3, orders: [{ completed: 0 }, { completed: 0 }] },
    ]);
    expect(await view()).toMatchObject({ current: null });
    expect(await memories()).toHaveLength(1);

    expect((await bake(3)).status).toBe(200);
    expect((await reset(owner, actionId)).body).toEqual(first.body);
    expect((await owner.get("/api/orders")).body).toMatchObject({ recordsVersion: 4 });
  });
});

test("the server says what it has", async () => {
  expect((await baker.get("/api/agent/status")).body).toEqual({ model: true, speech: false });
  const plain = await startServer({ transcribe: () => Promise.resolve({ text: "", unsure: [] }) });
  const person = await plain.signIn("owner");
  expect((await person.get("/api/agent/status")).body).toEqual({ model: false, speech: true });
  expect((await plain.anonymous.get("/api/agent/status")).status).toBe(401);
  await plain.stop();
});
