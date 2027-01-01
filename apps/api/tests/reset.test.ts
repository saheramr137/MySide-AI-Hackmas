import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEMO_ROLE_HEADER, type Order } from "@myside/contracts";
import { exampleOrders, incomingOrder, isExampleOrder } from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { openDatabase, transaction, type Database } from "../src/infrastructure/database.js";
import { openOperations } from "../src/infrastructure/operations.js";
import { interpretPhrases } from "../src/modules/agent/phrases.js";
import { resetDemonstration } from "../src/modules/demo/reset.js";
import { receiveOrders } from "../src/modules/orders/intake.js";
import { visitorDemos } from "../src/modules/visitors/visitors.service.js";
import { workspaceApi } from "../src/workspace-api.js";
import { startServer, type TestServer } from "./server.js";

const imported: Order = {
  ...{ id: "from-outside-1042", customer: "Mona", quantity: 6, completed: 0, pickupTime: "18:00" },
};
const receive = (db: Database, ...orders: Order[]) =>
  transaction(db, () => receiveOrders(db, orders));
/** Everything that a reset touches, and what it must leave. */
const contents = (db: Database) =>
  ["orders", "tasks", "previews", "views", "records_version", "actions", "memories"].map((table) =>
    db.prepare(`SELECT * FROM ${table}`).all(),
  );

let server: TestServer;
beforeEach(async () => {
  server = await startServer();
});
afterEach(() => server.stop());

describe("resetting the example records", () => {
  test("is refused while there is an imported order, and changes nothing at all", async () => {
    const owner = await server.signIn("owner");
    receive(server.db, imported);
    // Work that has been done for it would be lost as well.
    server.db.exec("UPDATE orders SET completed = 2 WHERE id = 'from-outside-1042'");
    server.db.exec("INSERT INTO views VALUES ('user-baker', 'orders', 3, NULL)");
    const before = contents(server.db);

    const answer = await owner.post("/api/demo/reset", { actionId: randomUUID() });
    expect(answer.status).toBe(409);
    expect(answer.body).toMatchObject({ error: { code: "RECORDS_PROTECTED" } });
    expect(contents(server.db)).toEqual(before);
    expect(() => resetDemonstration(server.db)).toThrow("imported orders");
    expect(contents(server.db)).toEqual(before);
  });

  test("still replaces everything that is made up", async () => {
    const owner = await server.signIn("owner");
    receive(server.db, { ...incomingOrder, completed: 1 });
    server.db.exec("UPDATE orders SET completed = 4 WHERE id = 'sarah-001'");
    const answer = await owner.post("/api/demo/reset", { actionId: randomUUID() });
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ orders: exampleOrders });
  });

  test("a repeated reset gets its first answer and deletes nothing that has arrived since", async () => {
    const owner = await server.signIn("owner");
    const request = { actionId: randomUUID() };
    const first = await owner.post("/api/demo/reset", request);
    receive(server.db, imported);
    expect(await owner.post("/api/demo/reset", request)).toMatchObject({
      ...{ status: 200, body: first.body },
    });
    expect((await owner.get("/api/orders")).body).toMatchObject({
      orders: [...exampleOrders, imported],
    });
  });
});

test("only orders that MySide made up count as examples", () => {
  expect([...exampleOrders, incomingOrder].every(isExampleOrder)).toBe(true);
  for (const id of ["from-outside-1042", "sarah-002", "SARAH-001", "sarah-001 ", ""]) {
    expect(isExampleOrder({ id }), id).toBe(false);
  }
});

test("a visitor's demonstration resets and ends as before, while the real records have imports", async () => {
  receive(server.db, imported);
  const registry = openOperations(":memory:");
  const visitors = visitorDemos({
    ...{ registry, directory: null, mostAtOnce: 1 },
    open: (db, tenantId) =>
      workspaceApi({
        ...{ db, tenantId },
        agent: { interpret: interpretPhrases, hasModel: false, dailyLimit: 5 },
      }),
  });
  const shared = await startServer({ db: server.db, visitors });
  const started = await fetch(`${shared.url}/api/demo/start`, { method: "POST" });
  const cookie = started.headers.get("set-cookie")?.split(";")[0] ?? "";
  const send = (method: string, path: string) =>
    fetch(shared.url + path, {
      method,
      headers: { cookie, [DEMO_ROLE_HEADER]: "owner", "content-type": "application/json" },
      ...(method === "POST" && { body: JSON.stringify({ actionId: randomUUID() }) }),
    });
  const before = contents(server.db);

  expect(await (await send("POST", "/api/demo/order")).json()).toMatchObject({
    orders: [...exampleOrders, incomingOrder],
  });
  const reset = await send("POST", "/api/demo/reset");
  expect(reset.status).toBe(200);
  expect(await reset.json()).toMatchObject({ orders: exampleOrders });
  expect((await send("DELETE", "/api/session")).status).toBe(204);
  expect((await send("GET", "/api/orders")).status).toBe(401);
  expect(contents(server.db)).toEqual(before);

  await shared.stop();
  visitors.close();
  registry.close();
});

test("the command says why it did nothing, and fails", async () => {
  const directory = await mkdtemp(join(tmpdir(), "myside-reset-"));
  const path = join(directory, "myside.db");
  const run = async () => {
    const command = spawn(process.execPath, ["--import", "tsx", "src/reset.ts"], {
      cwd: join(import.meta.dirname, ".."),
      env: { ...process.env, DATABASE_PATH: path },
      stdio: ["ignore", "ignore", "pipe"],
    });
    let said = "";
    command.stderr.on("data", (part: Buffer) => (said += part.toString()));
    const [code] = (await once(command, "close")) as [number];
    return { code, said };
  };
  try {
    openDatabase(path).close();
    expect((await run()).code).toBe(0);
    const db = openDatabase(path);
    receive(db, imported);
    db.close();
    const refused = await run();
    expect(refused.code).toBe(1);
    expect(refused.said).toContain("There are imported orders");
    expect(refused.said).not.toContain("Mona");
    const after = openDatabase(path);
    expect(after.prepare("SELECT count(*) AS n FROM orders").get()).toEqual({ n: 3 });
    after.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);
