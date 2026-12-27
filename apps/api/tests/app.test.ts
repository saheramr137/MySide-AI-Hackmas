import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApiErrorResponseSchema, OrdersResponseSchema } from "@myside/contracts";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { startServer, type Client, type TestServer } from "./server.js";

const INLINE = "document.title;";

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
    await mkdir(join(dir, "assets"));
    await writeFile(join(dir, "assets", "app-1a2b.js"), "export default 1;\n".repeat(500));
    await writeFile(
      join(dir, "index.html"),
      `<!doctype html><title>shell</title><script>${INLINE}</script>`,
    );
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

  test("files are compressed, and hashed ones are kept by the browser", async () => {
    const get = (encoding: string) =>
      fetch(`${url}/assets/app-1a2b.js`, { headers: { "accept-encoding": encoding } });
    for (const encoding of ["br", "gzip"]) {
      const res = await get(encoding);
      expect(res.headers.get("content-encoding")).toBe(encoding);
      expect(res.headers.get("vary")).toMatch(/accept-encoding/i);
      expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      expect(await res.text()).toHaveLength(9000);
    }
    expect((await get("identity")).headers.get("content-encoding")).toBeNull();
    const shell = await fetch(url, { headers: { accept: "text/html" } });
    expect(shell.headers.get("cache-control")).toBe("public, max-age=0");
  });

  test("a page may run only the app's own files and the script written in it", async () => {
    const policy = (await fetch(url)).headers.get("content-security-policy");
    const hash = createHash("sha256").update(INLINE).digest("base64");
    expect(policy).toContain(`script-src 'self' 'sha256-${hash}';`);
    expect(policy).toContain("default-src 'self';");
  });

  test("browsers are told to insist on HTTPS only where the app has it", async () => {
    const policy = async (origin?: string) => {
      const secure = await startServer({ origin });
      const { headers } = await fetch(`${secure.url}/api/health`);
      await secure.stop();
      return headers.get("strict-transport-security");
    };
    expect(await policy("https://myside.example")).toBe("max-age=31536000");
    expect(await policy()).toBeNull();
  });

  test("no page or answer can be shown inside another site", async () => {
    for (const path of ["/", "/api/health", "/api/orders"]) {
      const { headers } = await fetch(url + path, { headers: { accept: "text/html" } });
      expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
      expect(headers.get("x-content-type-options")).toBe("nosniff");
    }
  });
});
