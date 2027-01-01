import { randomUUID } from "node:crypto";
import { createServer, get as httpGet } from "node:http";
import type { AddressInfo } from "node:net";
import {
  OrdersResponseSchema,
  PreviewResponseSchema,
  TasksResponseSchema,
  ViewResponseSchema,
} from "@myside/contracts";
import { exampleOrders, genericTasks } from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openDatabase } from "../src/infrastructure/database.js";
import { stopServer } from "../src/infrastructure/stop.js";
import { resetDemonstration } from "../src/modules/demo/reset.js";
import { startServer, type Client, type TestServer } from "./server.js";

describe("resetting the demonstration", () => {
  let server: TestServer;
  let baker: Client;
  let owner: Client;
  beforeEach(async () => {
    server = await startServer();
    [baker, owner] = [await server.signIn("baker"), await server.signIn("owner")];
  });
  afterEach(() => server.stop());

  const completing = (expectedRecordsVersion: number) => ({
    actionId: randomUUID(),
    expectedRecordsVersion,
    capacity: 6,
    trayNumber: 1,
  });
  const propose = async (person: Client) => {
    const request = { workspace: "orders", request: "Trays of five", locale: "en" };
    const { body } = await person.post("/api/agent/preview", request);
    const response = PreviewResponseSchema.parse(body);
    if (response.status !== "success") throw new Error("expected a proposal");
    return response.previewId;
  };
  const applying = (previewId: string, expectedViewVersion: number) => ({
    target: "preview",
    actionId: randomUUID(),
    expectedViewVersion,
    previewId,
    option: "requested",
  });
  const readView = async (person: Client) =>
    ViewResponseSchema.parse((await person.get("/api/view?workspace=orders")).body);

  test("restores records and views together, and keeps sign-ins and preferences", async () => {
    const baked = completing(1);
    const first = await baker.post("/api/trays/complete", baked);
    await baker.post("/api/view/apply", applying(await propose(baker), 0));
    await baker.patch("/api/preferences", { expectedVersion: 0, changes: { ovenCapacity: 5 } });
    server.db.exec("DELETE FROM tasks WHERE position = 0");
    const open = await propose(owner);

    resetDemonstration(server.db);

    const orders = OrdersResponseSchema.parse((await owner.get("/api/orders")).body);
    expect(orders).toMatchObject({ recordsVersion: 3, orders: exampleOrders });
    expect(TasksResponseSchema.parse((await owner.get("/api/tasks")).body).tasks).toEqual(
      genericTasks,
    );
    expect(await readView(baker)).toMatchObject({ viewVersion: 2, current: null });

    // Screens from before cannot act on the new records, and a late retry does not bake again.
    for (const version of [1, 2]) {
      expect((await baker.post("/api/trays/complete", completing(version))).status).toBe(409);
    }
    expect((await owner.post("/api/view/apply", applying(open, 0))).status).toBe(404);
    expect((await baker.post("/api/trays/complete", baked)).body).toEqual(first.body);
    expect((await owner.get("/api/orders")).body).toEqual(orders);
    expect((await baker.post("/api/trays/complete", completing(3))).status).toBe(200);
  });

  test("does nothing at all if any part fails", async () => {
    await baker.post("/api/trays/complete", completing(1));
    const before = (await baker.get("/api/orders")).body;
    server.db.exec(`CREATE TRIGGER fail BEFORE UPDATE ON records_version
      BEGIN SELECT RAISE(ABORT, 'broken'); END`);
    expect(() => resetDemonstration(server.db)).toThrow("broken");
    expect((await baker.get("/api/orders")).body).toEqual(before);
  });
});

describe("stopping", () => {
  const start = async (answerAfterMs: number | null) => {
    const db = openDatabase(":memory:");
    const arrived = vi.fn();
    const server = createServer((_req, res) => {
      arrived();
      if (answerAfterMs !== null) setTimeout(() => res.end("done"), answerAfterMs);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const answer = new Promise<string>((resolve) => {
      httpGet({ port: (server.address() as AddressInfo).port, host: "127.0.0.1" }, (res) =>
        res.once("data", (data: Buffer) => resolve(data.toString())),
      ).once("error", () => resolve("cut off"));
    });
    await vi.waitFor(() => expect(arrived).toHaveBeenCalled());
    return { db, server, answer };
  };

  test("lets a request finish before the database closes", async () => {
    const { db, server, answer } = await start(100);
    await stopServer(server, db, 5000);
    expect(await answer).toBe("done");
    expect(db.isOpen).toBe(false);
  });

  test("does not wait forever", async () => {
    const { db, server, answer } = await start(null);
    await stopServer(server, db, 50);
    expect(await answer).toBe("cut off");
    expect(db.isOpen).toBe(false);
  });
});
