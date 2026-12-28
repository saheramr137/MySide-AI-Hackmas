import { MeResponseSchema, SignInOptionsSchema } from "@myside/contracts";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { startServer, type TestServer } from "./server.js";

const code = (body: unknown) => (body as { error: { code: string } }).error.code;
let server: TestServer;

beforeEach(async () => {
  server = await startServer();
});
afterEach(() => server.stop());

const PRIVATE = [
  ["GET", "/api/me"],
  ["GET", "/api/orders"],
  ["GET", "/api/tasks"],
  ["GET", "/api/view?workspace=orders"],
  ["POST", "/api/view/apply"],
  ["POST", "/api/trays/complete"],
  ["POST", "/api/agent/preview"],
] as const;

describe("without a valid session", () => {
  test.each(PRIVATE)("%s %s is refused", async (method, path) => {
    const res = await fetch(server.url + path, { method });
    expect(res.status).toBe(401);
    expect(code(await res.json())).toBe("UNAUTHENTICATED");
  });

  test("health and sign-in options stay open", async () => {
    expect((await server.anonymous.get("/api/health")).status).toBe(200);
    const options = SignInOptionsSchema.parse(
      (await server.anonymous.get("/api/session/options")).body,
    );
    expect(options.demoUsers.map((user) => user.role)).toEqual(["owner", "baker"]);
  });

  test("a made-up cookie is refused", async () => {
    const res = await fetch(`${server.url}/api/me`, { headers: { cookie: "myside_session=x" } });
    expect(res.status).toBe(401);
  });
});

test("a server that others can reach offers no demo accounts", async () => {
  const hosted = await startServer({ demoSignIn: false });
  expect((await hosted.anonymous.get("/api/session/options")).body).toEqual({
    workos: false,
    visitorDemo: false,
    demoUsers: [],
  });
  const attempt = await hosted.anonymous.post("/api/session", { userId: "user-owner" });
  expect(attempt.status).toBe(404);
  expect(attempt.headers.get("set-cookie")).toBeNull();
  await hosted.stop();
});

test("the cookie is hidden from scripts and other sites, and only its hash is stored", async () => {
  const res = await server.anonymous.post("/api/session", { userId: "user-baker" });
  const cookie = res.headers.get("set-cookie") ?? "";
  expect(cookie).toMatch(/HttpOnly/);
  expect(cookie).toMatch(/SameSite=Lax/);
  const token = cookie.split(";")[0]?.split("=")[1] ?? "";
  const stored = JSON.stringify(server.db.prepare("SELECT * FROM sessions").all());
  expect(token.length).toBeGreaterThan(40);
  expect(stored).not.toContain(token);
});

test("signing out and expiry both end a session", async () => {
  const baker = await server.signIn("baker");
  expect(MeResponseSchema.parse((await baker.get("/api/me")).body).role).toBe("baker");
  expect((await baker.delete("/api/session")).status).toBe(204);
  expect((await baker.get("/api/me")).status).toBe(401);

  const owner = await server.signIn("owner");
  server.db.prepare("UPDATE sessions SET expires_at = ?").run(Date.now() - 1);
  expect((await owner.get("/api/me")).status).toBe(401);
});

test("two people stay signed in side by side as themselves", async () => {
  const [owner, baker] = [await server.signIn("owner"), await server.signIn("baker")];
  const roles = await Promise.all([owner, baker].map((person) => person.get("/api/me")));
  expect(roles.map(({ body }) => MeResponseSchema.parse(body).role)).toEqual(["owner", "baker"]);
});

test("an unknown account cannot be used", async () => {
  expect((await server.anonymous.post("/api/session", { userId: "admin" })).status).toBe(404);
  expect((await server.anonymous.post("/api/session", { role: "owner" })).status).toBe(400);
});
