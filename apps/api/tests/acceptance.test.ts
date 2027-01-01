// The demonstration from beginning to end, over HTTP and without a stand-in for anything.
import { randomUUID } from "node:crypto";
import {
  OrdersResponseSchema,
  PreviewResponseSchema,
  sumQuantity,
  TasksResponseSchema,
  ViewResponseSchema,
  type AssessedView,
  type WorkspaceId,
} from "@myside/contracts";
import { exampleOrders, genericTasks } from "@myside/contracts/fixtures";
import { afterEach, beforeEach, expect, test } from "vitest";
import { startServer, type Client, type TestServer } from "./server.js";

let server: TestServer;
let baker: Client;
let owner: Client;
beforeEach(async () => {
  server = await startServer();
  [baker, owner] = [await server.signIn("baker"), await server.signIn("owner")];
});
afterEach(() => server.stop());

const readOrders = async (person: Client) =>
  OrdersResponseSchema.parse((await person.get("/api/orders")).body);
const readView = async (person: Client, workspace: WorkspaceId) =>
  ViewResponseSchema.parse((await person.get(`/api/view?workspace=${workspace}`)).body);
async function propose(person: Client, request: string, workspace: WorkspaceId = "orders") {
  const { body } = await person.post("/api/agent/preview", { workspace, request, locale: "en" });
  const response = PreviewResponseSchema.parse(body);
  if (response.status !== "success" && response.status !== "warning") {
    throw new Error(`expected a proposal, got ${JSON.stringify(response)}`);
  }
  return response;
}
const approving = (previewId: string, expectedViewVersion = 0, option = "requested") => ({
  target: "preview",
  actionId: randomUUID(),
  expectedViewVersion,
  previewId,
  option,
});
const baking = (expectedRecordsVersion: number, capacity = 6) => ({
  actionId: randomUUID(),
  expectedRecordsVersion,
  capacity,
  trayNumber: 1,
});
const sizes = (view: AssessedView | null) =>
  view?.data.source === "trays" ? view.data.trays.map((tray) => sumQuantity(tray.portions)) : null;

test("two people arrange the bakery differently and still work on the same orders", async () => {
  const fromSix = await propose(owner, "trays of 6");
  expect(sizes(fromSix.requested)).toEqual([6, 6, 2]);
  expect(sizes((await propose(baker, "trays of 5")).requested)).toEqual([5, 5, 4]);

  const risky = await propose(baker, "Only show full trays");
  if (risky.status !== "warning") throw new Error("expected a warning");
  expect(risky.requested.simulation).toMatchObject({ total: 14, shown: 12 });
  expect(risky.alternative?.simulation).toMatchObject({ total: 14, shown: 14, hidden: [] });
  expect(await readOrders(baker)).toMatchObject({ recordsVersion: 1, orders: exampleOrders });

  // The owner's approval is worth nothing in the baker's hands, not even as an exact copy.
  const approval = approving(fromSix.previewId);
  const kept = await owner.post("/api/view/apply", approval);
  expect((await baker.post("/api/view/apply", approval)).status).toBe(404);
  await baker.post("/api/view/apply", approving(risky.previewId, 0, "alternative"));
  expect((await readView(owner, "orders")).current?.view).toMatchObject({
    visibility: { rule: "all" },
  });
  expect((await readView(baker, "orders")).current?.view).toMatchObject({
    visibility: { rule: "full_trays_only", keepPickupsWithinMinutes: 30 },
  });

  const baked = baking(1);
  expect((await owner.post("/api/trays/complete", baked)).status).toBe(403);
  const first = await baker.post("/api/trays/complete", baked);
  expect((await baker.post("/api/trays/complete", baked)).body).toEqual(first.body);
  expect((await baker.post("/api/trays/complete", baking(1))).status).toBe(409);

  for (const person of [owner, baker]) {
    const { orders, recordsVersion } = await readOrders(person);
    expect(orders.map((order) => `${order.completed}/${order.quantity}`)).toEqual(["4/4", "2/10"]);
    expect(recordsVersion).toBe(2);
    // Eight are left, arranged as each person chose, although only one of them baked.
    const { current, viewVersion } = await readView(person, "orders");
    expect(sizes(current)).toEqual([6, 2]);
    expect(viewVersion).toBe(1);
  }
  // A retry of the first approval still gets its first answer.
  expect((await owner.post("/api/view/apply", approval)).body).toEqual(kept.body);
});

test("a workspace that has nothing to do with baking works the same way", async () => {
  const readTasks = async (person: Client) =>
    TasksResponseSchema.parse((await person.get("/api/tasks")).body);
  const { previewId, requested } = await propose(owner, "Urgent tasks first", "tasks");
  expect(requested).toMatchObject({
    view: { source: "tasks", sort: { field: "priority", direction: "asc" } },
    data: { tasks: genericTasks },
    simulation: { unit: "tasks", total: 3, shown: 3, hidden: [] },
    risks: [],
  });
  expect((await readView(owner, "tasks")).current).toBeNull();

  // Neither the orders nor a confirmed oven matter here.
  await owner.patch("/api/preferences", { expectedVersion: 0, changes: { ovenCapacity: 1 } });
  server.db.exec("DELETE FROM orders");
  expect((await owner.post("/api/view/apply", approving(previewId))).status).toBe(200);

  expect((await readView(owner, "tasks")).current?.view).toEqual(requested.view);
  expect(await readView(owner, "orders")).toMatchObject({ viewVersion: 0, current: null });
  expect(await readView(baker, "tasks")).toMatchObject({ viewVersion: 0, current: null });
  for (const person of [owner, baker]) {
    expect(await readTasks(person)).toEqual({ recordsVersion: 1, tasks: genericTasks });
  }

  const restore = { target: "original", actionId: randomUUID(), expectedViewVersion: 1 };
  await owner.post("/api/view/apply", { ...restore, workspace: "tasks" });
  expect((await readView(owner, "tasks")).current).toBeNull();
});
