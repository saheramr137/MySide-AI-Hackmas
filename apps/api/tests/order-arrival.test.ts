import { randomUUID } from "node:crypto";
import { canApply, DEMO_ROLE_HEADER, type ViewResponse, type ViewSpec } from "@myside/contracts";
import { exampleOrders, incomingOrder } from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { openDatabase, transaction } from "../src/infrastructure/database.js";
import { openOperations } from "../src/infrastructure/operations.js";
import { interpretPhrases } from "../src/modules/agent/phrases.js";
import { receiveOrders } from "../src/modules/orders/intake.js";
import { readOrders, readRecordsVersion } from "../src/modules/orders/orders.service.js";
import { sqlitePreferences } from "../src/modules/preferences/preferences.store.js";
import { visitorDemos } from "../src/modules/visitors/visitors.service.js";
import { workspaceApi } from "../src/workspace-api.js";
import { startServer, type Client, type TestServer } from "./server.js";

let server: TestServer;
let baker: Client;
beforeEach(async () => {
  const db = openDatabase(":memory:");
  server = await startServer({ db, preferences: sqlitePreferences(db) });
  baker = await server.signIn("baker");
});
afterEach(() => server.stop());

const view = async (client = baker) =>
  (await client.get("/api/view?workspace=orders")).body as ViewResponse;
const apply = (request: object, client = baker) =>
  client.post("/api/view/apply", { actionId: randomUUID(), ...request });
const arrive = (orders = [incomingOrder]) =>
  transaction(server.db, () => receiveOrders(server.db, orders));

/** Keeps a view in the way that people do, so it has passed every check. */
async function keep(request: string) {
  const { body } = await baker.post("/api/agent/preview", {
    ...{ workspace: "orders", request, locale: "en" },
  });
  const { previewId, basedOn } = body as {
    previewId: string;
    basedOn: { viewVersion: number };
  };
  const answer = await apply({
    ...{ target: "preview", previewId, option: "requested" },
    expectedViewVersion: basedOn.viewVersion,
  });
  expect(answer.status).toBe(200);
}
/** 14 cookies fill two trays of seven, so this hides nothing until something else arrives. */
async function keepFullTraysOfSeven() {
  await keep("Show trays of 7");
  await keep("Only show full trays");
}
const useSafer = (seen: ViewResponse, client = baker) =>
  apply(
    {
      ...{ target: "safer", workspace: "orders" },
      expectedViewVersion: seen.viewVersion,
      expectedRecordsVersion: seen.recordsVersion,
    },
    client,
  );

describe("new orders", () => {
  test("are added after the others, with one new version for all of them", () => {
    const before = readRecordsVersion(server.db);
    arrive([incomingOrder, { ...incomingOrder, id: "another" }]);
    expect(readOrders(server.db).map(({ id }) => id)).toEqual([
      ...exampleOrders.map(({ id }) => id),
      incomingOrder.id,
      "another",
    ]);
    expect(readRecordsVersion(server.db)).toBe(before + 1);
    arrive([]);
    expect(readRecordsVersion(server.db)).toBe(before + 1);
  });

  test("are refused outside of a transaction, also when there are none", () => {
    const before = [readOrders(server.db), readRecordsVersion(server.db)];
    for (const orders of [[incomingOrder], [incomingOrder, incomingOrder], []]) {
      expect(() => receiveOrders(server.db, orders)).toThrow("in a transaction");
    }
    expect([readOrders(server.db), readRecordsVersion(server.db)]).toEqual(before);
  });

  test("with an ID that exists are refused, and nothing of them is kept", () => {
    const before = readRecordsVersion(server.db);
    expect(() => arrive([incomingOrder, { ...incomingOrder, id: "sarah-001" }])).toThrow();
    expect(readOrders(server.db)).toEqual(exampleOrders);
    expect(readRecordsVersion(server.db)).toBe(before);
  });
});

describe("a view that was safe when it was kept", () => {
  test("is reported once an urgent order would be hidden, with a tested safer version", async () => {
    await keepFullTraysOfSeven();
    const before = await view();
    expect(before.current?.risks).toEqual([]);
    expect(before).not.toHaveProperty("safer");

    arrive();
    const after = await view();
    expect(after.current?.risks).toEqual([
      { kind: "hides_urgent_orders", severity: "blocking", orderIds: [incomingOrder.id] },
    ]);
    // It is only offered. What the person has kept is still in use.
    expect(after.viewVersion).toBe(before.viewVersion);
    expect(after.current?.view).toEqual(before.current?.view);
    expect(after.safer && canApply(after.safer)).toBe(true);
    expect(after.safer?.simulation).toMatchObject({ total: 17, shown: 17, hidden: [] });

    const orders = readOrders(server.db);
    const answer = await useSafer(after);
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ viewVersion: after.viewVersion + 1, current: after.safer });
    expect(answer.body).not.toHaveProperty("safer");
    expect(answer.body).not.toHaveProperty("suggestion");
    expect(readOrders(server.db)).toEqual(orders);
  });

  test("a view that already protects urgent work needs nothing", async () => {
    await keep("Show full trays plus anything due within 30 minutes");
    arrive();
    const after = await view();
    expect(after.current?.risks).toEqual([]);
    expect(after).not.toHaveProperty("safer");
    expect((await useSafer(after)).body).toMatchObject({ error: { code: "STALE_VERSION" } });
  });

  test("an order that is due later is a warning, and nobody is pressed to change the view", async () => {
    await keepFullTraysOfSeven();
    arrive([{ ...incomingOrder, pickupTime: "19:00" }]);
    const after = await view();
    expect(after.current?.risks).toMatchObject([{ kind: "hides_later_orders" }]);
    expect(after).not.toHaveProperty("safer");
    expect((await useSafer(after)).status).toBe(409);
  });

  test("nobody else is affected, and a request cannot bring a view of its own", async () => {
    await keepFullTraysOfSeven();
    arrive();
    const owner = await server.signIn("owner");
    expect(await view(owner)).toMatchObject({ current: null, viewVersion: 0 });
    expect((await useSafer(await view(), owner)).status).toBe(409);
    const seen = await view();
    const smuggled = await apply({
      ...{ target: "safer", workspace: "orders", view: { source: "trays" } satisfies object },
      expectedViewVersion: seen.viewVersion,
      expectedRecordsVersion: seen.recordsVersion,
    });
    expect(smuggled.status).toBe(400);
  });

  test("a version that was seen before the records changed again is refused", async () => {
    await keepFullTraysOfSeven();
    arrive();
    const seen = await view();
    arrive([{ ...incomingOrder, id: "one-more" }]);
    expect((await useSafer(seen)).body).toMatchObject({ error: { code: "STALE_VERSION" } });
    expect((await view()).viewVersion).toBe(seen.viewVersion);
    expect((await useSafer(await view())).status).toBe(200);
  });

  test("a view for now stays one, and the saved view behind it is untouched", async () => {
    await keepFullTraysOfSeven();
    const { current, viewVersion } = await view();
    server.db
      .prepare("INSERT INTO temporary_views VALUES ('user-baker', 'orders', ?, ?)")
      .run(JSON.stringify(current?.view), Date.now() + 60_000);
    arrive();
    const seen = await view();
    expect(seen).toMatchObject({ temporary: true, viewVersion });
    expect((await useSafer(seen)).body).toMatchObject({
      temporary: true,
      current: { risks: [] },
    });
    const { spec } = server.db
      .prepare("SELECT spec FROM views WHERE user_id = 'user-baker' AND workspace = 'orders'")
      .get() as { spec: string };
    expect(JSON.parse(spec) as ViewSpec).toEqual(current?.view);
  });

  test("a smaller oven is a reason as well", async () => {
    await keep("Show trays of 7");
    await baker.patch("/api/preferences", { expectedVersion: 0, changes: { ovenCapacity: 5 } });
    const seen = await view();
    expect(seen.current?.risks).toMatchObject([{ kind: "exceeds_oven_capacity" }]);
    expect(seen.safer?.view).toMatchObject({ capacity: 5 });
    expect((await useSafer(seen)).status).toBe(200);
  });
});

test("the made-up order arrives only in a demonstration, once, and again after a reset", async () => {
  const real = await server.signIn("owner");
  expect((await real.post("/api/demo/order", { actionId: randomUUID() })).status).toBe(404);
  expect(readOrders(server.db)).toEqual(exampleOrders);

  const registry = openOperations(":memory:");
  const visitors = visitorDemos({
    ...{ registry, directory: null, mostAtOnce: 1 },
    open: (db, tenantId) =>
      workspaceApi({
        db,
        tenantId,
        agent: { interpret: interpretPhrases, hasModel: false, dailyLimit: 5 },
      }),
  });
  const demo = await startServer({ visitors });
  const started = await fetch(`${demo.url}/api/demo/start`, { method: "POST" });
  const cookie = started.headers.get("set-cookie")?.split(";")[0] ?? "";
  const post = async (path: string, role: string) => {
    const response = await fetch(demo.url + path, {
      method: "POST",
      headers: { cookie, [DEMO_ROLE_HEADER]: role, "content-type": "application/json" },
      body: JSON.stringify({ actionId: randomUUID() }),
    });
    return ((await response.json()) as { orders: { id: string }[] }).orders.length;
  };
  expect(await post("/api/demo/order", "baker")).toBe(3);
  expect(await post("/api/demo/order", "owner")).toBe(3);
  expect(await post("/api/demo/reset", "owner")).toBe(2);
  expect(await post("/api/demo/order", "owner")).toBe(3);
  expect(readOrders(demo.db)).toEqual(exampleOrders);
  await demo.stop();
  visitors.close();
  registry.close();
});
