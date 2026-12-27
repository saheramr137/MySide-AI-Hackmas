import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApiErrorResponseSchema, OrdersResponseSchema } from "@myside/contracts";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { startServer, type Client, type TestServer } from "./server.js";

describe("API", () => {
  let server: TestServer;
  let url: string;
  let baker: Client;

  beforeAll(async () => {
    server = await startServer();
    ({ url } = server);
    baker = await server.signIn("baker");
  });
  afterAll(() => server.stop());

  test("GET /api/health returns ok and ignores query strings", async () => {
    const res = await fetch(`${url}/api/health?x=1`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  test("GET /api/orders returns the exact synthetic data", async () => {
    const res = await baker.get("/api/orders");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(OrdersResponseSchema.parse(res.body)).toEqual({
      demoClock: "16:40",
      recordsVersion: 1,
      orders: [
        { id: "sarah-001", customer: "Sarah", quantity: 4, completed: 0, pickupTime: "16:55" },
        { id: "john-001", customer: "John", quantity: 10, completed: 0, pickupTime: "17:00" },
      ],
      totalQuantity: 14,
    });
  });

  test.each([
    ["unknown API route", "GET", "/api/unknown"],
    ["unknown non-API route", "GET", "/unknown"],
    ["unsupported method", "POST", "/api/orders"],
  ])("%s returns a structured 404", async (_name, method, path) => {
    const res = await fetch(url + path, { method, headers: { cookie: baker.cookie } });
    expect(res.status).toBe(404);
    expect(ApiErrorResponseSchema.parse(await res.json()).error.code).toBe("NOT_FOUND");
  });

  test("malformed JSON returns a structured 400 without internals", async () => {
    const res = await fetch(`${url}/api/orders`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{oops",
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: { code: "BAD_REQUEST", message: "The request could not be processed" },
    });
  });
});

describe("serving the built web app", () => {
  let server: TestServer;
  let url: string;
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "myside-web-"));
    await writeFile(join(dir, "index.html"), "<!doctype html><title>shell</title>");
    server = await startServer({ webDistDir: dir });
    ({ url } = server);
  });
  afterAll(async () => {
    await server.stop();
    await rm(dir, { recursive: true });
  });

  test.each(["/", "/some/client/route"])("%s returns the HTML shell", async (path) => {
    const res = await fetch(url + path, { headers: { accept: "text/html" } });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("shell");
  });

  test.each([
    ["/api/unknown", 401],
    ["/assets/missing.js", 404],
  ])("%s is never the HTML shell", async (path, status) => {
    const res = await fetch(url + path, { headers: { accept: "text/html" } });
    expect(res.status).toBe(status);
  });
});
