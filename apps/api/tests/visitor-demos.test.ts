import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DatasetListResponse, MeResponse, OrdersResponse } from "@myside/contracts";
import { DEMO_ROLE_HEADER } from "@myside/contracts";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openDatabase } from "../src/infrastructure/database.js";
import { openOperations } from "../src/infrastructure/operations.js";
import { interpretPhrases } from "../src/modules/agent/phrases.js";
import { providerBudget, speechWithinBudget } from "../src/modules/agent/provider-budget.js";
import { sqlitePreferences } from "../src/modules/preferences/preferences.store.js";
import { visitorDemos, type VisitorDemos } from "../src/modules/visitors/visitors.service.js";
import { workspaceApi } from "../src/workspace-api.js";
import { createOldDatabase } from "./old-databases.js";
import { startServer, type TestServer } from "./server.js";

const HOUR = 60 * 60 * 1000;
let directory: string;
let registry: ReturnType<typeof openOperations>;
let visitors: VisitorDemos;
let server: TestServer;

const createVisitors = (mostAtOnce = 5) =>
  visitorDemos({
    registry,
    directory: join(directory, "demos"),
    mostAtOnce,
    addressHeader: "x-visitor",
    open: (db, tenantId) =>
      workspaceApi({
        db,
        tenantId,
        agent: { interpret: interpretPhrases, hasModel: true, dailyLimit: 3 },
        preferences: sqlitePreferences(db),
      }),
  });

const start = async (more: Partial<Parameters<typeof startServer>[0]> = {}) => {
  server = await startServer({ visitors, ...more });
};
beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), "myside-demos-"));
  registry = openOperations(join(directory, "myside.db"));
  visitors = createVisitors();
  await start();
});
afterEach(async () => {
  vi.useRealTimers();
  await server.stop();
  visitors.close();
  registry.close();
  rmSync(directory, { recursive: true, force: true });
});

/** A browser: whatever cookies it holds, and the role that its page names. */
function browser(cookie: string, role?: string) {
  const send = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(server.url + path, {
      method,
      headers: {
        cookie,
        ...(role !== undefined && { [DEMO_ROLE_HEADER]: role }),
        ...(body !== undefined && { "content-type": "application/json" }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return { status: response.status, body: (text ? JSON.parse(text) : null) as unknown };
  };
  return {
    get: (path: string) => send("GET", path),
    post: (path: string, body: unknown) => send("POST", path, body),
    patch: (path: string, body: unknown) => send("PATCH", path, body),
    delete: (path: string) => send("DELETE", path),
  };
}

async function begin(address?: string) {
  const response = await fetch(`${server.url}/api/demo/start`, {
    method: "POST",
    headers: address ? { "x-visitor": address } : {},
  });
  const setCookie = response.headers.get("set-cookie") ?? "";
  const cookie = setCookie.split(";")[0] ?? "";
  return { status: response.status, headers: response.headers, setCookie, cookie, response };
}

const bakeFirstTray = (expectedRecordsVersion = 1) => ({
  ...{ actionId: randomUUID(), expectedRecordsVersion },
  ...{ capacity: 6, trayNumber: 1 },
});
const baked = async (client: ReturnType<typeof browser>) =>
  ((await client.get("/api/orders")).body as OrdersResponse).orders.reduce(
    (sum, order) => sum + order.completed,
    0,
  );

describe("one visitor", () => {
  test("starts with one request, as the owner of a workspace that ends", async () => {
    const { status, setCookie, response, cookie } = await begin();
    const me = (await response.json()) as MeResponse;
    expect(status).toBe(200);
    expect(setCookie).toMatch(
      /^myside_demo=[\w-]{43}; Max-Age=1(?:4400|4399); .*HttpOnly; SameSite=Strict$/,
    );
    expect(me).toMatchObject({ role: "owner" });
    const left = Date.parse(me.demo?.expiresAt ?? "") - Date.now();
    expect(left).toBeGreaterThan(3.9 * HOUR);
    expect(left).toBeLessThanOrEqual(4 * HOUR);
    // The token itself is never stored.
    const token = cookie.split("=")[1] ?? "";
    expect(JSON.stringify(registry.prepare("SELECT * FROM visitor_demos").all())).not.toContain(
      token,
    );
  });

  test("sees the shared records as both roles, each with their own permissions and settings", async () => {
    const { cookie } = await begin();
    const [owner, baker] = [browser(cookie, "owner"), browser(cookie, "baker")];
    expect((await owner.post("/api/trays/complete", bakeFirstTray())).status).toBe(403);
    expect((await baker.post("/api/demo/reset", { actionId: randomUUID() })).status).toBe(403);

    expect((await baker.post("/api/trays/complete", bakeFirstTray())).status).toBe(200);
    expect(await baked(owner)).toBe(6);

    const changes = { ovenCapacity: 7 };
    await baker.patch("/api/preferences", { expectedVersion: 0, changes });
    expect((await baker.get("/api/preferences")).body).toMatchObject({ preferences: changes });
    expect((await owner.get("/api/preferences")).body).toMatchObject({
      preferences: { ovenCapacity: null },
    });
    expect((await owner.post("/api/demo/reset", { actionId: randomUUID() })).status).toBe(200);
    expect(await baked(baker)).toBe(0);
  });

  test("comes back to the same workspace, also after the server has restarted", async () => {
    const { cookie } = await begin();
    await browser(cookie, "baker").post("/api/trays/complete", bakeFirstTray());
    expect((await browser(cookie).post("/api/demo/start", {})).status).toBe(200);
    await server.stop();
    visitors.close();
    visitors = createVisitors();
    await start();
    expect(await baked(browser(cookie, "owner"))).toBe(6);
    expect(registry.prepare("SELECT 1 FROM visitor_demos").all()).toHaveLength(1);
  });

  test("goes on with the same records if the database was upgraded in the meantime", async () => {
    const { cookie } = await begin();
    await server.stop();
    visitors.close();
    const demos = join(directory, "demos");
    const [file = ""] = readdirSync(demos);
    rmSync(join(demos, file));
    createOldDatabase(join(demos, file), 6);
    visitors = createVisitors();
    await start();
    // Three of Mona's five, as the version before had stored them.
    expect(await baked(browser(cookie, "owner"))).toBe(3);
    expect((await browser(cookie, "owner").get("/api/saved-views")).body).toEqual({ views: [] });
  });

  test("ends it by signing out, which deletes the records", async () => {
    const { cookie } = await begin();
    const demos = join(directory, "demos");
    expect(readdirSync(demos)).not.toEqual([]);
    expect((await browser(cookie, "baker").delete("/api/session")).status).toBe(204);
    expect(readdirSync(demos)).toEqual([]);
    expect((await browser(cookie, "owner").get("/api/me")).status).toBe(401);
  });
});

describe("apart from everything else", () => {
  test("a visitor can look at the example datasets, and upload nothing in either role", async () => {
    const response = await fetch(`${server.url}/api/demo/start`, { method: "POST" });
    const cookie = response.headers.get("set-cookie")?.split(";")[0] ?? "";
    for (const role of ["owner", "baker"]) {
      const { body } = await browser(cookie, role).get("/api/datasets");
      const { datasets, canImport } = body as DatasetListResponse;
      expect(datasets.length).toBeGreaterThan(0);
      expect(canImport).toBe(false);
      const upload = await fetch(`${server.url}/api/datasets/imports`, {
        method: "POST",
        headers: { cookie, [DEMO_ROLE_HEADER]: role, "content-type": "text/csv" },
        body: "Name,Amount\nA,1\n",
      });
      expect(upload.status).toBe(403);
      const confirm = {
        actionId: randomUUID(),
        title: "Mine",
        replaces: null,
        shared: false,
        columns: [{ index: 0, name: "Name", reading: "auto", fieldClass: "personal" }],
      };
      const confirmed = await browser(cookie, role).post(
        "/api/datasets/imports/any/confirm",
        confirm,
      );
      expect(confirmed.status).toBe(403);
    }
  });

  test("two visitors never see each other's records", async () => {
    const [first, second] = [await begin(), await begin()];
    await browser(first.cookie, "baker").post("/api/trays/complete", bakeFirstTray());
    expect(await baked(browser(first.cookie, "owner"))).toBe(6);
    expect(await baked(browser(second.cookie, "owner"))).toBe(0);
  });

  test("a demonstration and a real account in one browser do not reach each other", async () => {
    const real = await server.signIn("baker");
    const { cookie } = await begin();
    const both = `${real.cookie}; ${cookie}`;
    await browser(both, "baker").post("/api/trays/complete", bakeFirstTray());
    expect(await baked(browser(both, "owner"))).toBe(6);
    expect(await baked(browser(both))).toBe(0);
    expect((await browser(both).get("/api/me")).body).not.toHaveProperty("demo");
    // Leaving the demonstration does not sign the real person out.
    await browser(both, "owner").delete("/api/session");
    expect((await browser(both).get("/api/me")).status).toBe(200);
  });

  test("without a demonstration, its header is refused and never leads to the real account", async () => {
    const real = await server.signIn("owner");
    const { cookie } = await begin();
    for (const client of [
      browser(real.cookie, "owner"),
      browser(`${real.cookie}; myside_demo=made-up`, "owner"),
      browser(`${real.cookie}; ${cookie}`, "admin"),
      browser(`${real.cookie}; ${cookie}`, ""),
    ]) {
      for (const path of ["/api/me", "/api/orders", "/api/memory"]) {
        expect((await client.get(path)).status).toBe(401);
      }
      expect((await client.delete("/api/session")).status).toBe(401);
    }
    expect((await browser(cookie).get("/api/orders")).status).toBe(401);
    expect((await real.get("/api/me")).status).toBe(200);
  });

  test("it has no way to sign in, and unknown addresses end in it", async () => {
    const { cookie } = await begin();
    const demo = browser(cookie, "owner");
    expect((await demo.post("/api/session", { userId: "user-owner" })).status).toBe(404);
    expect((await demo.get("/api/session/sign-in")).status).toBe(404);
    expect((await demo.get("/api/anything")).status).toBe(404);
  });

  test("another site cannot start one", async () => {
    const response = await fetch(`${server.url}/api/demo/start`, {
      method: "POST",
      headers: { "sec-fetch-site": "cross-site" },
    });
    expect(response.status).toBe(403);
  });
});

describe("limits", () => {
  test("a server without them offers none, and says so", async () => {
    const { cookie } = await begin();
    expect((await server.anonymous.get("/api/session/options")).body).toMatchObject({
      visitorDemo: true,
    });
    await server.stop();
    await start({ visitors: undefined });
    expect((await server.anonymous.get("/api/session/options")).body).toMatchObject({
      visitorDemo: false,
    });
    expect((await begin()).status).toBe(404);
    expect((await browser(cookie, "owner").get("/api/orders")).status).toBe(401);
  });

  test("it ends by itself, and its records are deleted", async () => {
    const { cookie } = await begin();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 4 * HOUR + 1000 });
    expect((await browser(cookie, "owner").get("/api/orders")).status).toBe(401);
    await begin();
    expect(
      readdirSync(join(directory, "demos")).filter((name) => name.endsWith(".db")),
    ).toHaveLength(1);
  });

  test("only so many can be open at once, and the answer says when to try again", async () => {
    visitors.close();
    await server.stop();
    visitors = createVisitors(2);
    await start();
    await begin();
    const second = await begin();
    const third = await begin();
    expect(third.status).toBe(429);
    expect(Number(third.headers.get("retry-after"))).toBeGreaterThan(3 * 3600);
    await browser(second.cookie, "owner").delete("/api/session");
    expect((await begin()).status).toBe(200);
  });

  test("one address cannot open many, whatever it says about itself", async () => {
    visitors.close();
    await server.stop();
    visitors = createVisitors(50);
    await start();
    for (let index = 0; index < 10; index += 1) {
      expect((await begin(`made-up-${index}, 198.51.100.7`)).status).toBe(200);
    }
    expect((await begin("another, 198.51.100.7")).status).toBe(429);
    expect((await begin("198.51.100.8")).status).toBe(200);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + HOUR + 1000 });
    expect((await begin("198.51.100.7")).status).toBe(200);
  });

  test("leaving the address out does not escape the limit", async () => {
    visitors.close();
    await server.stop();
    visitors = createVisitors(50);
    await start();
    for (let index = 0; index < 10; index += 1) expect((await begin()).status).toBe(200);
    expect((await begin()).status).toBe(429);
    expect((await begin(" ")).status).toBe(429);
    expect((await begin("198.51.100.8")).status).toBe(200);
  });

  test("all addresses of one IPv6 network count as one", async () => {
    visitors.close();
    await server.stop();
    visitors = createVisitors(50);
    await start();
    for (let index = 0; index < 10; index += 1) {
      expect((await begin(`2001:DB8:0:7:${index}::${index}`)).status).toBe(200);
    }
    expect((await begin("2001:db8:0:7::1")).status).toBe(429);
    expect((await begin("2001:db8:0:8::1")).status).toBe(200);
    // The same network as before, written in another way.
    expect((await begin("2001:db8::7:0:0:0:1")).status).toBe(429);
    for (let index = 0; index < 10; index += 1) await begin("::ffff:198.51.100.7");
    expect((await begin("198.51.100.7")).status).toBe(429);
    expect((await begin("::ffff:198.51.100.8")).status).toBe(200);
  });

  test("the agent answers only so often in one demonstration, for both roles together", async () => {
    const { cookie } = await begin();
    const ask = (role: string) =>
      browser(cookie, role).post("/api/agent/preview", {
        ...{ workspace: "orders", request: "Show trays of 6", locale: "en" },
      });
    expect((await ask("owner")).status).toBe(200);
    expect((await ask("baker")).status).toBe(200);
    expect((await ask("baker")).status).toBe(200);
    expect((await ask("owner")).status).toBe(429);
  });

  test("a program that keeps asking is stopped", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { token } = visitors.start(undefined);
    for (let index = 0; index < 600; index += 1) visitors.find(token);
    expect(() => visitors.find(token)).toThrow("busy");
    vi.setSystemTime(Date.now() + 61_000);
    expect(visitors.find(token)).toBeDefined();
  });

  test("nobody can fill the disk", () => {
    let records: ReturnType<typeof openDatabase> | undefined;
    const small = visitorDemos({
      ...{ registry, directory: null, mostAtOnce: 5 },
      open: (db) => {
        records = db;
        return () => undefined;
      },
    });
    small.start(undefined);
    expect(records?.prepare("PRAGMA max_page_count").get()).toEqual({ max_page_count: 4096 });
    small.close();
  });

  test("recordings in demonstrations have a share of their own", () => {
    const limits = { callsPerMinute: 5, callsPerDay: 5, demoCallsPerDay: 1 };
    const budget = providerBudget(registry, limits);
    const transcribe = speechWithinBudget(
      () => Promise.resolve({ text: "text", unsure: [] }),
      budget,
      "demo",
    );
    const recording = { audio: Buffer.from(""), type: "audio/webm", language: "mixed" as const };
    const { signal } = new AbortController();
    void transcribe(recording, signal);
    expect(() => transcribe(recording, signal)).toThrow("Too many recordings");
    expect(budget.take("speech", "accounts")).toBeNull();
  });
});

test("records that cannot be deleted end anyway, stop nothing, and are deleted later", () => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval"] });
  visitors.close();
  visitors = createVisitors();
  const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { token } = visitors.start(undefined);
  const demos = join(directory, "demos");
  const file = readdirSync(demos).find((name) => name.endsWith(".db")) ?? "";
  // A directory in place of a file is refused on every system.
  mkdirSync(join(demos, `${file}-journal`));
  visitors.end(token);
  expect(report).toHaveBeenCalled();
  expect(visitors.find(token)).toBeUndefined();
  rmSync(join(demos, `${file}-journal`), { recursive: true });
  writeFileSync(join(demos, file), "");
  vi.advanceTimersByTime(5 * 60 * 1000);
  expect(readdirSync(demos)).toEqual([]);
  report.mockRestore();
});

test("records without a demonstration are removed at the start, and nothing else is", () => {
  const demos = join(directory, "demos");
  visitors.start(undefined);
  const kept = readdirSync(demos);
  const stray = `${randomUUID()}.db`;
  for (const name of [stray, `${stray}-wal`, "notes.txt"]) writeFileSync(join(demos, name), "");
  visitors.close();
  visitors = createVisitors();
  expect(existsSync(join(demos, stray))).toBe(false);
  expect(existsSync(join(demos, `${stray}-wal`))).toBe(false);
  expect(readdirSync(demos)).toContain("notes.txt");
  expect(readdirSync(demos)).toContain(kept.find((name) => name.endsWith(".db")));
});
