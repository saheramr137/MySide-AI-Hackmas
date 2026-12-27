import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PreviewResponseSchema, ViewResponseSchema, type WorkspaceId } from "@myside/contracts";
import {
  biggestOrdersPreview,
  traysOfFivePreview,
  urgentTasksPreview,
} from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openDatabase } from "../src/infrastructure/database.js";
import { startServer, type Client, type TestServer } from "./server.js";

const SAFE_500 = {
  status: 500,
  body: { error: { code: "INTERNAL_ERROR", message: "Something went wrong" } },
};
const completing = () => ({
  actionId: randomUUID(),
  expectedRecordsVersion: 1,
  capacity: 6,
  trayNumber: 1,
});

let server: TestServer;
let baker: Client;
let owner: Client;
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  server = await startServer();
  [baker, owner] = [await server.signIn("baker"), await server.signIn("owner")];
});
afterEach(async () => {
  await server.stop();
  vi.restoreAllMocks();
});

const stored = () => ({
  orders: server.db.prepare("SELECT * FROM orders").all(),
  version: server.db.prepare("SELECT version FROM records_version").get(),
  actions: server.db.prepare("SELECT * FROM actions").all(),
  views: server.db.prepare("SELECT * FROM views").all(),
});

describe("completing a tray keeps everything or nothing", () => {
  test.each([
    [
      "an answer that does not match the contract",
      // Each order is allowed, but their total is more than the contract's exact whole numbers.
      `UPDATE orders SET quantity = 9007199254740991, completed = 9007199254740991
       WHERE id = 'john-001'`,
      "UPDATE orders SET quantity = 10, completed = 0 WHERE id = 'john-001'",
    ],
    [
      "a failed write to the second order",
      `CREATE TRIGGER fail BEFORE UPDATE ON orders WHEN old.id = 'john-001'
       BEGIN SELECT RAISE(ABORT, 'secret detail'); END`,
      "DROP TRIGGER fail",
    ],
    [
      "a failed record of the action",
      `CREATE TRIGGER fail BEFORE INSERT ON actions BEGIN SELECT RAISE(ABORT, 'secret detail'); END`,
      "DROP TRIGGER fail",
    ],
    [
      "a failed commit",
      `CREATE TABLE late (id TEXT REFERENCES users (id) DEFERRABLE INITIALLY DEFERRED);
       CREATE TRIGGER fail AFTER INSERT ON actions BEGIN INSERT INTO late VALUES ('nobody'); END`,
      "DROP TRIGGER fail",
    ],
  ])("after %s, and the same request then works once", async (_name, breakIt, repair) => {
    const request = completing();
    server.db.exec(breakIt);
    const before = stored();
    const failed = await baker.post("/api/trays/complete", request);
    expect(failed).toMatchObject(SAFE_500);
    expect(stored()).toEqual(before);

    server.db.exec(repair);
    const first = await baker.post("/api/trays/complete", request);
    const again = await baker.post("/api/trays/complete", request);
    expect([first.status, again.status]).toEqual([200, 200]);
    expect(again.body).toEqual(first.body);
    expect(stored()).toMatchObject({
      orders: [{ completed: 4 }, { completed: 2 }],
      version: { version: 2 },
      actions: [{ action_id: request.actionId }],
    });
  });
});

describe("a saved view that cannot be used", () => {
  const save = (workspace: WorkspaceId, spec: unknown, userId = "user-baker") =>
    server.db
      .prepare("INSERT INTO views VALUES (?, ?, 3, ?)")
      .run(userId, workspace, typeof spec === "string" ? spec : JSON.stringify(spec));
  const read = async (person: Client, workspace: WorkspaceId) =>
    ViewResponseSchema.parse((await person.get(`/api/view?workspace=${workspace}`)).body);
  const restoring = (workspace: WorkspaceId) => ({
    target: "original",
    actionId: randomUUID(),
    expectedViewVersion: 3,
    workspace,
  });

  test.each([
    ["tasks", urgentTasksPreview.requested.view],
    ["orders", biggestOrdersPreview.requested.view],
    ["orders", traysOfFivePreview.requested.view],
  ] as const)("does not include a valid one in %s", async (workspace, view) => {
    save(workspace, view);
    expect((await read(baker, workspace)).current?.view).toEqual(view);
  });

  test.each([
    ["trays in tasks", "tasks", traysOfFivePreview.requested.view],
    ["orders in tasks", "tasks", biggestOrdersPreview.requested.view],
    ["tasks in orders", "orders", urgentTasksPreview.requested.view],
    ["an unknown configuration", "orders", { schemaVersion: 0 }],
    ["text that is not JSON", "orders", "{secret"],
  ] as const)("%s: the original is shown, and can be restored", async (_name, workspace, spec) => {
    save(workspace, spec);
    save(workspace, spec, "user-owner");
    const before = stored();
    expect(await read(baker, workspace)).toMatchObject({ viewVersion: 3, current: null });
    expect(stored()).toEqual(before);
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toMatch(/secret|user-/);

    const anonymous = await server.anonymous.post("/api/view/apply", restoring(workspace));
    expect(anonymous.status).toBe(401);
    const restored = await baker.post("/api/view/apply", restoring(workspace));
    expect(restored).toMatchObject({ status: 200, body: { viewVersion: 4, current: null } });
    // Only this person's view changed.
    expect(stored().views).toMatchObject([
      { user_id: "user-baker", version: 4, spec: null },
      { user_id: "user-owner", version: 3 },
    ]);
  });

  test("does not stop a new one from being previewed and kept", async () => {
    save("orders", "{");
    const before = stored();
    const request = { workspace: "orders", request: "Trays of five", locale: "en" };
    const { body } = await baker.post("/api/agent/preview", request);
    expect(stored()).toEqual(before);
    const preview = PreviewResponseSchema.parse(body);
    if (preview.status !== "success") throw new Error("expected a proposal");
    const applied = await baker.post("/api/view/apply", {
      target: "preview",
      actionId: randomUUID(),
      expectedViewVersion: 3,
      previewId: preview.previewId,
      option: "requested",
    });
    expect(applied).toMatchObject({ status: 200, body: { viewVersion: 4 } });
    expect((await read(owner, "orders")).viewVersion).toBe(0);
  });
});

describe("a database that cannot answer", () => {
  test("gives a safe error and never example data", async () => {
    server.db.close();
    for (const path of ["/api/orders", "/api/tasks", "/api/view?workspace=orders"]) {
      expect(await baker.get(path)).toMatchObject(SAFE_500);
    }
    expect((await server.anonymous.get("/api/health")).status).toBe(200);
  });

  test("while another process writes, reading works and a write fails soon, with no effect", async () => {
    const dir = mkdtempSync(join(tmpdir(), "myside-db-"));
    const path = join(dir, "test.db");
    const db = openDatabase(path);
    const locked = await startServer({ db });
    const person = await locked.signIn("baker");
    const other = new DatabaseSync(path);
    other.exec("BEGIN IMMEDIATE");
    for (const url of ["/api/orders", "/api/tasks", "/api/view?workspace=orders"]) {
      expect((await person.get(url)).status).toBe(200);
    }
    const request = completing();
    const started = performance.now();
    expect(await person.post("/api/trays/complete", request)).toMatchObject(SAFE_500);
    expect(performance.now() - started).toBeLessThan(3000);
    other.exec("ROLLBACK");
    other.close();
    const retried = await person.post("/api/trays/complete", request);
    expect(retried).toMatchObject({ status: 200, body: { orders: { recordsVersion: 2 } } });
    await locked.stop();
    db.close();
    rmSync(dir, { recursive: true });
  });
});
