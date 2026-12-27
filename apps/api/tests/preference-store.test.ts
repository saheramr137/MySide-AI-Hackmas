import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  PreviewResponseSchema,
  ViewResponseSchema,
  type PreviewResponse,
  type ViewSpec,
} from "@myside/contracts";
import { fullTraysPreview } from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { openDatabase, type Database } from "../src/infrastructure/database.js";
import type { Interpreter } from "../src/modules/agent/interpreter.js";
import { sqlitePreferences } from "../src/modules/preferences/preferences.store.js";
import { startServer, type Client, type TestServer } from "./server.js";

const PATH = "/api/preferences";
let dir: string;
let path: string;
let db: Database;
let server: TestServer;
let baker: Client;
let owner: Client;

/** Every request becomes trays of eight, all shown. */
const traysOfEight: Interpreter = () => {
  const view = { ...fullTraysPreview.requested.view, capacity: 8, visibility: { rule: "all" } };
  return Promise.resolve({ kind: "view", view: view as ViewSpec });
};
async function start() {
  db = openDatabase(path);
  server = await startServer({
    db,
    interpret: traysOfEight,
    preferences: sqlitePreferences(db),
  });
}
async function stop() {
  await server.stop();
  db.close();
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "myside-db-"));
  path = join(dir, "test.db");
  await start();
  [baker, owner] = [await server.signIn("baker"), await server.signIn("owner")];
});
afterEach(async () => {
  await stop();
  rmSync(dir, { recursive: true });
});

const change = (person: Client, expectedVersion: number, changes: object) =>
  person.patch(PATH, { expectedVersion, changes });
async function preview(person: Client): Promise<PreviewResponse> {
  const request = { workspace: "orders", request: "Trays of eight", locale: "en" };
  return PreviewResponseSchema.parse((await person.post("/api/agent/preview", request)).body);
}
const apply = (person: Client, response: PreviewResponse, option: "requested" | "alternative") =>
  person.post("/api/view/apply", {
    target: "preview",
    actionId: randomUUID(),
    expectedViewVersion: 0,
    previewId: "previewId" in response ? response.previewId : "none",
    option,
  });

describe("stored preferences", () => {
  test("survive a restart, and a change keeps the others", async () => {
    await change(baker, 0, { ovenCapacity: 6 });
    await change(baker, 1, { locale: "ar" });
    await stop();
    await start();
    const again = await server.signIn("baker");
    expect((await again.get(PATH)).body).toEqual({
      version: 2,
      preferences: { ovenCapacity: 6, locale: "ar" },
    });
    await change(again, 2, { ovenCapacity: null });
    expect((await again.get(PATH)).body).toEqual({
      version: 3,
      preferences: { ovenCapacity: null, locale: "ar" },
    });
  });

  test("A14: belong to one person, and need a session", async () => {
    await change(baker, 0, { ovenCapacity: 5 });
    await change(owner, 0, { ovenCapacity: 9 });
    expect((await change(owner, 1, { locale: "en" })).status).toBe(200);
    expect((await baker.get(PATH)).body).toEqual({
      version: 1,
      preferences: { ovenCapacity: 5, locale: null },
    });
    const anonymous = await fetch(server.url + PATH, { method: "PATCH" });
    expect(anonymous.status).toBe(401);
  });

  test("of two servers changing the same version, one succeeds", () => {
    const otherDb = openDatabase(path);
    const [here, there] = [sqlitePreferences(db), sqlitePreferences(otherDb)];
    const [five, seven] = [
      { ovenCapacity: 5, locale: null },
      { ovenCapacity: 7, locale: null },
    ];
    for (const version of [0, 1]) {
      expect(here.replace("user-baker", version, five)).toBe(true);
      expect(there.replace("user-baker", version, seven)).toBe(false);
      expect(there.read("user-baker")).toEqual({ version: version + 1, preferences: five });
    }
    otherDb.close();
  });

  test.each([
    ["oven_capacity", 0],
    ["oven_capacity", 49],
    ["locale", "fr"],
    ["version", 0],
    ["user_id", "nobody"],
  ])("cannot hold a %s of %s, however it is written", async (column, invalid) => {
    await change(baker, 0, { ovenCapacity: 5 });
    const update = db.prepare(`UPDATE preferences SET ${column} = ?`);
    expect(() => update.run(invalid)).toThrow(/constraint failed/);
  });
});

describe("the confirmed oven capacity", () => {
  test("judges only its own person's previews, and previewing never changes it", async () => {
    await change(baker, 0, { ovenCapacity: 6 });
    const before = db.prepare("SELECT * FROM preferences").all();

    const mine = await preview(baker);
    expect(mine).toMatchObject({
      status: "warning",
      requested: {
        risks: [{ kind: "exceeds_oven_capacity", severity: "blocking", confirmedCapacity: 6 }],
      },
      alternative: { view: { capacity: 6 } },
    });
    // The owner has confirmed nothing, so there is nothing to exceed.
    expect((await preview(owner)).status).toBe("success");
    expect(db.prepare("SELECT * FROM preferences").all()).toEqual(before);

    expect(await apply(baker, mine, "requested")).toMatchObject({
      status: 422,
      body: { error: { code: "UNSAFE_VIEW" } },
    });
    expect((await apply(baker, mine, "alternative")).status).toBe(200);
    expect(db.prepare("SELECT * FROM preferences").all()).toEqual(before);
  });

  test("is read again when a view is approved", async () => {
    const response = await preview(baker);
    expect(response.status).toBe("success");
    await change(baker, 0, { ovenCapacity: 6 });
    expect((await apply(baker, response, "requested")).status).toBe(422);
    await change(baker, 1, { ovenCapacity: 8 });
    expect((await apply(baker, response, "requested")).status).toBe(200);
  });

  test("shows a risk on a view that was saved before it was confirmed", async () => {
    const risks = async () => {
      const { body } = await baker.get("/api/view?workspace=orders");
      return ViewResponseSchema.parse(body).current?.risks.map(({ kind }) => kind);
    };
    await apply(baker, await preview(baker), "requested");
    expect(await risks()).toEqual([]);
    await change(baker, 0, { ovenCapacity: 6 });
    expect(await risks()).toEqual(["exceeds_oven_capacity"]);
    await change(baker, 1, { ovenCapacity: null });
    expect(await risks()).toEqual([]);
  });
});
