import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DEMO_ROLE_HEADER,
  type DatasetDetail,
  type DatasetListResponse,
  type DatasetQueryResponse,
  type DatasetSummary,
  type DiscoveryResponse,
  type ImportPreview,
  type MeResponse,
  type OrdersResponse,
  type PreviewResponse,
  type TasksResponse,
  type ViewResponse,
} from "@myside/contracts";
import { saferTraysView } from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openDatabase } from "../src/infrastructure/database.js";
import { openOperations } from "../src/infrastructure/operations.js";
import { interpretPhrases } from "../src/modules/agent/phrases.js";
import { engineAnalysis } from "../src/modules/dataset-api/engine-analysis.js";
import { sqlitePreferences } from "../src/modules/preferences/preferences.store.js";
import { visitorDemos } from "../src/modules/visitors/visitors.service.js";
import { workspaceApi } from "../src/workspace-api.js";
import { bakeryWordsIn } from "./bakery-words.js";
import { fakeIdentity, realBaker, realOwner, realPerson } from "./fake-identity.js";
import { cookieOf, createOldDatabase, TENANT } from "./old-databases.js";
import { startServer, type Client } from "./server.js";

/*
 * What somebody finds in MySide before they have brought anything: nothing at all in a real account, and in the demonstration of a
 * visitor made-up examples from many kinds of work, none of them a bakery. What is there already, and what people import, stays.
 */

let dir: string;
let stops: (() => unknown)[] = [];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "myside-neutral-"));
});
afterEach(async () => {
  for (const stop of stops.reverse()) await stop();
  stops = [];
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

async function start(options: Parameters<typeof startServer>[0] = {}) {
  const started = await startServer({ analysis: engineAnalysis(), ...options });
  stops.push(() => started.stop());
  return started;
}
const body = async <Body>(answer: Promise<{ body: unknown }>) => (await answer).body as Body;

/** Everything that the data pages show of a dataset: its columns, overview, questions, and the answer to each question. */
async function readAll(client: Pick<Client, "get" | "post">, datasetId: string) {
  const detail = await body<DatasetDetail>(client.get(`/api/datasets/${datasetId}`));
  const found = await body<DiscoveryResponse>(client.get(`/api/datasets/${datasetId}/discovery`));
  const answers: DatasetQueryResponse[] = [];
  for (const { id: suggestionId } of found.questions) {
    const { status, body } = await client.post("/api/datasets/query", { datasetId, suggestionId });
    expect(status).toBe(200);
    answers.push(body as DatasetQueryResponse);
  }
  return { detail, found, answers };
}

describe("the demonstration of a visitor", () => {
  async function begin() {
    const registry = openOperations(join(dir, "myside.db"));
    const visitors = visitorDemos({
      ...{ registry, directory: join(dir, "demos"), mostAtOnce: 2, addressHeader: "x-visitor" },
      open: (db, tenantId) =>
        workspaceApi({
          ...{ db, tenantId, analysis: engineAnalysis(), preferences: sqlitePreferences(db) },
          agent: { interpret: interpretPhrases, hasModel: false, dailyLimit: 5 },
        }),
    });
    stops.push(
      () => registry.close(),
      () => visitors.close(),
    );
    const server = await start({ visitors });
    const started = await fetch(`${server.url}/api/demo/start`, { method: "POST" });
    const cookie = started.headers.get("set-cookie")?.split(";")[0] ?? "";
    const as = (role: string) => {
      const send = async (path: string, init: RequestInit = {}) => {
        const headers = { cookie, [DEMO_ROLE_HEADER]: role, "content-type": "application/json" };
        const response = await fetch(server.url + path, { ...init, headers });
        return { status: response.status, body: await response.json() };
      };
      return {
        get: (path: string) => send(path),
        post: (path: string, data: unknown) =>
          send(path, { method: "POST", body: JSON.stringify(data) }),
      };
    };
    return { server, as, started };
  }

  test("has examples of many kinds of work, and the engine answers every question about them", async () => {
    const { as } = await begin();
    const owner = as("owner") as unknown as Client;
    const { datasets } = await body<DatasetListResponse>(owner.get("/api/datasets"));
    const ids = datasets.map(({ id }) => id);
    for (const kind of ["expenses", "projects", "campaigns", "candidates", "shipments", "issues"]) {
      expect(ids).toContain(`example-${kind}`);
    }
    for (const { id, title, source } of datasets) {
      expect(source, id).toBe("example");
      const everything = await readAll(owner, id);
      expect(everything.found.questions.length, id).toBeGreaterThan(0);
      for (const answer of everything.answers) expect(answer.kind, id).toBe("answer");
      expect(bakeryWordsIn([title, everything]), id).toEqual([]);
    }
  });

  test("says that it is one, and its people, orders and tasks are of no trade", async () => {
    const { as } = await begin();
    for (const role of ["owner", "baker"]) {
      const client = as(role);
      const me = await body<MeResponse>(client.get("/api/me"));
      expect(me.demo?.expiresAt).toBeTruthy();
      const { orders } = await body<OrdersResponse>(client.get("/api/orders"));
      const { tasks } = await body<TasksResponse>(client.get("/api/tasks"));
      expect(orders.length * tasks.length).toBeGreaterThan(0);
      expect(bakeryWordsIn([me.user.name, orders, tasks])).toEqual([]);
    }
  });
});

describe("a new personal account", () => {
  test("is empty, and gets no preference, order or task of anybody's", async () => {
    const identity = fakeIdentity(realPerson);
    const db = openDatabase(join(dir, "accounts.db"), undefined, "accounts");
    stops.push(() => db.close());
    const server = await start({
      ...{ db, identity, tenantId: TENANT, preferences: sqlitePreferences(db) },
    });
    const person = server.addPerson(identity, realPerson.id, "personal");

    // Not even the examples: those are only for the demonstration.
    expect(await body(person.get("/api/datasets"))).toMatchObject({ datasets: [] });
    expect(await body(person.get("/api/saved-views"))).toEqual({ views: [] });
    expect(await body(person.get("/api/preferences"))).toEqual({
      version: 0,
      preferences: { ovenCapacity: null, locale: null },
    });
    for (const path of ["/api/orders", "/api/view?workspace=orders"]) {
      expect((await person.get(path)).status, path).toBe(403);
    }
    const tables = ["orders", "tasks", "datasets", "saved_views", "preferences", "memories"];
    for (const table of tables) {
      expect(db.prepare(`SELECT * FROM ${table}`).all(), table).toEqual([]);
    }
  });

  test("reads back what it imports as it was written, whatever the trade", async () => {
    const identity = fakeIdentity(realPerson);
    const db = openDatabase(join(dir, "accounts.db"), undefined, "accounts");
    stops.push(() => db.close());
    const server = await start({ db, identity, tenantId: TENANT });
    const person = server.addPerson(identity, realPerson.id, "personal");
    const rows = [
      ["2026-10-02", "Bakery on 5th, oven repair", "3"],
      ["2026-10-09", "Trays & cookies", "12"],
      ["2026-11-06", "مخبز النيل، صواني وكوكيز", "7"],
      ["2026-11-20", "Baker Street", "5"],
    ];
    const file = [["Date", "Baker's note", "Trays"], ...rows]
      .map((row) => row.map((cell) => `"${cell}"`).join(","))
      .join("\n");
    const upload = await fetch(`${server.url}/api/datasets/imports`, {
      method: "POST",
      headers: { cookie: person.cookie, "content-type": "text/csv" },
      body: file,
    });
    const read = (await upload.json()) as Extract<ImportPreview, { status: "ready" }>;
    expect(read.columns.map(({ name }) => name)).toEqual(["Date", "Baker's note", "Trays"]);
    const { id } = await body<DatasetSummary>(
      person.post(`/api/datasets/imports/${read.importId}/confirm`, {
        ...{ actionId: randomUUID(), title: "Bakery visits", replaces: null, shared: false },
        columns: read.columns.map(({ index, name }) => ({
          ...{ index, name, reading: "auto", fieldClass: "internal" },
        })),
      }),
    );
    const kept = db.prepare("SELECT columns, rows FROM dataset_versions WHERE dataset_id = ?");
    const { columns, rows: stored } = kept.get(id) as { columns: string; rows: string };
    expect([JSON.parse(columns), JSON.parse(stored)]).toEqual([
      ["Date", "Baker's note", "Trays"],
      rows,
    ]);
    const { detail, found, answers } = await readAll(person, id);
    expect(detail.title).toBe("Bakery visits");
    expect(detail.fields.map(({ name }) => name)).toEqual(["Date", "Baker's note", "Trays"]);
    expect(answers.length).toBeGreaterThan(0);
    expect(JSON.stringify([found, answers])).toContain("Trays");
  });
});

describe("a database from before", () => {
  test("keeps its views, capacities and roles, and shows them as they were", async () => {
    const path = join(dir, "old.db");
    createOldDatabase(path, "7 joined");
    const db = openDatabase(path);
    stops.push(() => db.close());
    const spec = JSON.stringify(saferTraysView.view);
    db.prepare("INSERT INTO views VALUES (?, 'orders', 3, ?)").run(realBaker.id, spec);
    db.exec(`DELETE FROM temporary_views`);
    db.prepare("UPDATE preferences SET oven_capacity = 6 WHERE user_id = ?").run(realBaker.id);

    const identity = fakeIdentity();
    identity.sessions.set(`sealed-${realBaker.id}`, realBaker);
    identity.sessions.set(`sealed-${realOwner.id}`, realOwner);
    const agent = { interpret: undefined };
    const server = await start({
      ...{ db, identity, tenantId: TENANT, preferences: sqlitePreferences(db), ...agent },
    });
    const operator = server.withCookie(cookieOf(realBaker.id));

    expect(await body<MeResponse>(operator.get("/api/me"))).toMatchObject({
      role: "baker",
      permissions: ["orders.read", "trays.complete"],
    });
    const view = await body<ViewResponse>(operator.get("/api/view?workspace=orders"));
    expect(view).toMatchObject({ viewVersion: 3, current: { view: saferTraysView.view } });
    expect(await body(operator.get("/api/preferences"))).toMatchObject({
      preferences: { ovenCapacity: 6 },
    });
    // The same person can go on in the words of today, and the old ones are still understood.
    for (const request of ["Only show full batches", "Only show full trays"]) {
      const preview = await body<PreviewResponse>(
        operator.post("/api/agent/preview", { workspace: "orders", request, locale: "en" }),
      );
      expect(preview, request).toMatchObject({
        requested: { view: { source: "trays", capacity: 6 } },
      });
    }
    // Completing what the contract calls a tray needs the same permission as before.
    const { recordsVersion } = view;
    const complete = { expectedRecordsVersion: recordsVersion, capacity: 6, trayNumber: 1 };
    const owner = server.withCookie(cookieOf(realOwner.id));
    const send = (client: Client) =>
      client.post("/api/trays/complete", { actionId: randomUUID(), ...complete });
    expect((await send(owner)).status).toBe(403);
    expect((await send(operator)).status).toBe(200);
  });
});

describe("the address that the first page had for a while", () => {
  test("goes to the first page, whatever comes with it", async () => {
    writeFileSync(join(dir, "index.html"), "<!doctype html><title>MySide AI</title>");
    const server = await start({ webDistDir: dir });
    for (const more of ["", "/", "?next=https://elsewhere.example", "?demo=owner"]) {
      const answer = await fetch(`${server.url}/bakery${more}`, { redirect: "manual" });
      expect([answer.status, answer.headers.get("location")], more).toEqual([302, "/"]);
    }
    expect((await fetch(`${server.url}/bakery`)).status).toBe(200);
  });
});
