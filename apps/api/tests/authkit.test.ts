import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";
import { openDatabase } from "../src/infrastructure/database.js";
import { authKit } from "../src/integrations/workos/authkit.js";
import { sqlitePreferences } from "../src/modules/preferences/preferences.store.js";
import { startServer, type TestServer } from "./server.js";
import { slowService } from "./slow-service.js";
import {
  API_KEY,
  CLIENT_ID,
  ORGANIZATION_ID,
  startFakeWorkOS,
  type FakeWorkOS,
  type Member,
} from "./fake-workos.js";

const ORIGIN = "https://myside.test";
const SESSION = "__Host-myside_session";
const STATE = "__Host-myside_sign_in";
const layla: Member = { id: "user_01LAYLA", firstName: "Layla", role: "baker" };
const ziad: Member = { id: "user_01ZIAD", firstName: "Ziad", role: "owner" };

let workos: FakeWorkOS;
let server: TestServer;
let log: MockInstance<typeof console.error>;

const provider = (cookiePassword = "a-test-password-of-32-characters", offersSignUp = false) =>
  authKit({
    apiKey: API_KEY,
    clientId: CLIENT_ID,
    organizationId: ORGANIZATION_ID,
    cookiePassword,
    offersSignUp,
    redirectUri: `${ORIGIN}/api/session/callback`,
    api: workos.api,
  });

beforeEach(async () => {
  log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  workos = await startFakeWorkOS();
  server = await startServer({ demoSignIn: false, identity: provider(), origin: ORIGIN });
});
afterEach(async () => {
  await server.stop();
  await workos.stop();
  vi.restoreAllMocks();
});

/** A browser: it keeps cookies and does not follow redirects. */
function browser(target = server) {
  const cookies = new Map<string, string>();
  const send = async (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const response = await fetch(target.url + path, {
      method,
      redirect: "manual",
      headers: {
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
        "content-type": "application/json",
        ...headers,
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const set = response.headers.getSetCookie();
    for (const line of set) {
      const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }
    const text = await response.text();
    const isJson = response.headers.get("content-type")?.includes("json");
    return {
      status: response.status,
      location: response.headers.get("location"),
      set,
      body: (isJson ? JSON.parse(text) : text) as unknown,
    };
  };
  return {
    cookies,
    send,
    get: (path: string) => send("GET", path),
    async begin(member: Member) {
      const { location } = await send("GET", "/api/session/sign-in");
      const { code, state } = workos.approve(location ?? "", member);
      return `/api/session/callback?code=${code}&state=${state}`;
    },
    async signIn(member: Member) {
      return send("GET", await this.begin(member));
    },
  };
}
/**
 * What a text reveals of the secrets that WorkOS handed out: a whole value, a part of a token, or any token by its form. Looking
 * only for "eyJ", with which tokens begin, also finds those letters by chance in what is encrypted.
 */
function revealed(text: string): string[] {
  const parts = workos.issued.flatMap((secret) => [secret, ...secret.split(/[./]/)]);
  const tokens = text.match(/eyJ[\w-]+\.eyJ[\w-]+/g) ?? [];
  return [...new Set(parts)].filter((part) => text.includes(part)).concat(tokens);
}
/**
 * Signs in with an access token that has expired when this returns. Its life is counted in whole seconds, so with one second
 * it could end a moment after it was issued, before signing in is complete.
 */
async function signInAndExpire(person: ReturnType<typeof browser>, member: Member) {
  workos.state.tokenLife = 2;
  expect(await person.signIn(member)).toMatchObject({ status: 302, location: "/data" });
  workos.state.tokenLife = 300;
  await new Promise((resolve) => setTimeout(resolve, 2100));
}
/** Every failure leads back to the app, in the same way and without any detail. */
const FAILED = { status: 302, location: "/data?signin=failed" };
const DENIED = { status: 302, location: "/data?signin=denied" };
const code = ({ body }: { body: unknown }) => (body as { error: { code: string } }).error.code;
const count = (table: string) =>
  server.db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number };

describe("signing in", () => {
  test("uses PKCE and a state, and gives the browser only an opaque, protected cookie", async () => {
    const person = browser();
    const started = await person.get("/api/session/sign-in");
    const url = new URL(started.location ?? "");
    expect([started.status, url.pathname]).toEqual([302, "/user_management/authorize"]);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: CLIENT_ID,
      code_challenge_method: "S256",
      organization_id: ORGANIZATION_ID,
      provider: "authkit",
      redirect_uri: `${ORIGIN}/api/session/callback`,
      state: person.cookies.get(STATE),
    });

    const { code, state } = workos.approve(url.href, layla);
    const done = await person.get(`/api/session/callback?code=${code}&state=${state}`);
    expect([done.status, done.location]).toEqual([302, "/data"]);
    const cookie = done.set.find((line) => line.startsWith(SESSION)) ?? "";
    for (const part of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/"]) {
      expect(cookie).toContain(part);
    }
    expect([...person.cookies.keys()]).toEqual([SESSION]);

    expect((await person.get("/api/me")).body).toEqual({
      user: { id: layla.id, name: "Layla" },
      role: "baker",
      permissions: ["orders.read", "trays.complete"],
    });
    // Neither the cookie's value nor a readable token is stored.
    const stored = JSON.stringify([
      server.db.prepare("SELECT * FROM sessions").all(),
      server.db.prepare("SELECT * FROM provider_sessions").all(),
    ]);
    expect(stored).not.toContain(person.cookies.get(SESSION));
    expect(workos.issued).toHaveLength(3);
    expect(revealed(stored)).toEqual([]);
    expect(stored).not.toContain("session_");
    // It is encrypted, and not only written in another way.
    const { session } = server.db.prepare("SELECT session FROM provider_sessions").get() as {
      session: string;
    };
    expect(session).toMatch(/^Fe26\.2\*/);
    for (const part of session.split(/[*~]/)) {
      expect(revealed(Buffer.from(part, "base64url").toString("latin1"))).toEqual([]);
    }
  });

  test("the search for stored tokens finds each kind, and nothing in random text", async () => {
    await browser().signIn(layla);
    const [sessionId = "", accessToken = "", refreshToken = ""] = workos.issued;
    const [, claims = "", signature = ""] = accessToken.split(".");
    for (const secret of [sessionId, accessToken, refreshToken, claims, signature]) {
      expect(revealed(`{"session":"${secret}"}`)).toContain(secret);
    }
    expect(revealed("eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.")).toHaveLength(1);
    expect(revealed("Fe26.2*1*9f*kQeyJx7_session*tR-eyJ0*")).toEqual([]);
  });

  test("a callback works once, and only in the browser that began it", async () => {
    const victim = browser();
    const callback = await victim.begin(layla);
    const attacker = browser();
    expect(await attacker.get(callback)).toMatchObject(FAILED);
    // An attacker who has begun their own sign-in cannot use it for this one either.
    await attacker.begin(ziad);
    expect(await attacker.get(callback)).toMatchObject(FAILED);
    expect(count("sessions").n).toBe(0);

    const stateCookie = victim.cookies.get(STATE) ?? "";
    expect((await victim.get(callback)).location).toBe("/data");
    victim.cookies.set(STATE, stateCookie);
    expect(await victim.get(callback)).toMatchObject(FAILED);
    expect(count("sessions").n).toBe(1);
  });

  test.each(["", "?code=x", "?state=x", "?code=x&state=x", "?state=a&state=b&code=x"])(
    "a callback of '%s' is refused before WorkOS is asked",
    async (query) => {
      const person = browser();
      await person.begin(layla);
      const res = await person.get(`/api/session/callback${query}`);
      expect(res).toMatchObject(FAILED);
      expect(workos.state.tokenRequests).toBe(0);
      expect(count("sessions").n).toBe(0);
    },
  );

  test("a sign-in that took too long has to start again", async () => {
    const person = browser();
    const callback = await person.begin(layla);
    server.db.prepare("UPDATE sign_ins SET expires_at = ?").run(Date.now() - 1);
    expect(await person.get(callback)).toMatchObject(FAILED);
  });

  test("the browser always goes to the workspace, whatever address it asks for", async () => {
    const person = browser();
    const callback = await person.begin(layla);
    const res = await person.get(`${callback}&returnTo=https://evil.test&redirect=//evil.test`);
    expect(res.location).toBe("/data");
  });

  test("never adopts a session that was already in the browser", async () => {
    const person = browser();
    await person.signIn(ziad);
    const before = person.cookies.get(SESSION);
    await person.signIn(layla);
    const after = person.cookies.get(SESSION);
    expect(after).not.toBe(before);
    person.cookies.set(SESSION, before ?? "");
    expect((await person.get("/api/me")).status).toBe(401);
  });

  test("cancelling at WorkOS creates no session and repeats nothing it said", async () => {
    const person = browser();
    const callback = (await person.begin(layla)).replace(/code=[^&]+/, "error=access_denied");
    const res = await person.get(`${callback}&error_description=<script>`);
    expect(res).toMatchObject(FAILED);
    expect(JSON.stringify(res)).not.toMatch(/script|access_denied/);
    expect(count("sessions").n).toBe(0);
  });
});

describe("who may sign in", () => {
  test.each<[string, Partial<Member>]>([
    ["a role MySide does not have", { role: "member" }],
    ["a role that only looks like one", { role: "Owner" }],
    ["another organization", { role: "owner", organizationId: "org_other" }],
  ])("not someone with %s", async (_name, change) => {
    const person = browser();
    expect(await person.signIn({ ...layla, ...change })).toMatchObject(DENIED);
    expect(person.cookies.size).toBe(0);
    expect([count("sessions").n, count("users").n]).toEqual([0, 2]);
    expect(workos.state.revoked).toHaveLength(1);
  });

  test("a personal account gets in with its own role, and is stored with it", async () => {
    const person = browser();
    expect(await person.signIn({ ...layla, role: "personal" })).toMatchObject({
      ...{ status: 302, location: "/data" },
    });
    expect((await person.get("/api/me")).body).toMatchObject({
      ...{ user: { id: layla.id }, role: "personal", permissions: ["datasets.import"] },
    });
    expect((await person.get("/api/orders")).status).toBe(403);
    expect(server.db.prepare("SELECT role FROM users WHERE id = ?").get(layla.id)).toEqual({
      role: "personal",
    });
  });

  test("permissions come from the verified role, never from the request", async () => {
    const [baker, owner] = [browser(), browser()];
    await baker.signIn(layla);
    await owner.signIn(ziad);
    const tray = {
      actionId: crypto.randomUUID(),
      expectedRecordsVersion: 1,
      capacity: 6,
      trayNumber: 1,
    };
    const forbidden = await owner.send("POST", "/api/trays/complete", tray);
    expect([forbidden.status, code(forbidden)]).toEqual([403, "FORBIDDEN"]);
    const spoofed = { ...tray, userId: layla.id, role: "baker" };
    expect((await owner.send("POST", "/api/trays/complete", spoofed)).status).toBe(400);
    const headers = { "x-user-id": layla.id, "x-role": "baker" };
    const claimed = await owner.send("POST", "/api/trays/complete", tray, headers);
    expect(claimed.status).toBe(403);
    expect((await baker.send("POST", "/api/trays/complete", tray)).status).toBe(200);
  });

  test("two people never see each other's preferences or views", async () => {
    await server.stop();
    const { db } = server;
    server = await startServer({
      ...{ db, demoSignIn: false, identity: provider(), origin: ORIGIN },
      preferences: sqlitePreferences(db),
    });
    const [baker, owner] = [browser(), browser()];
    await baker.signIn(layla);
    await owner.signIn(ziad);
    const change = { expectedVersion: 0, changes: { ovenCapacity: 5 } };
    expect((await baker.send("PATCH", "/api/preferences", change)).status).toBe(200);
    expect((await owner.get(`/api/preferences?userId=${layla.id}`)).body).toMatchObject({
      version: 0,
    });

    const ask = { workspace: "orders", request: "Trays of five", locale: "en" };
    const { body } = await baker.send("POST", "/api/agent/preview", ask);
    const apply = {
      ...{ target: "preview", actionId: crypto.randomUUID(), expectedViewVersion: 0 },
      ...{ previewId: (body as { previewId: string }).previewId, option: "requested" },
    };
    expect((await owner.send("POST", "/api/view/apply", apply)).status).toBe(404);
    expect((await baker.send("POST", "/api/view/apply", apply)).status).toBe(200);
    expect((await owner.get("/api/view?workspace=orders")).body).toMatchObject({ viewVersion: 0 });
  });
});

describe("a session", () => {
  test("is renewed when the access token expires, and follows a changed role", async () => {
    workos.state.tokenLife = -60;
    const person = browser();
    // A token that has expired already cannot prove who signed in.
    expect(await person.signIn(layla)).toMatchObject(FAILED);

    await signInAndExpire(person, layla);
    const [sessionId = ""] = [...workos.sessions.keys()].slice(-1);
    workos.sessions.set(sessionId, { ...layla, role: "owner" });
    expect((await person.get("/api/me")).body).toMatchObject({ role: "owner" });
    const { tokenRequests } = workos.state;
    expect((await person.get("/api/me")).status).toBe(200);
    expect(workos.state.tokenRequests).toBe(tokenRequests);
  });

  test("ends when it is renewed with a role that MySide does not have", async () => {
    const person = browser();
    await signInAndExpire(person, { ...ziad, role: "personal" });
    const [sessionId] = [...workos.sessions.keys()];
    if (!sessionId) throw new Error("There is no session");
    workos.sessions.set(sessionId, { ...ziad, role: "member" });
    expect((await person.get("/api/me")).status).toBe(401);
    expect((await person.get("/api/datasets")).status).toBe(401);
    expect(count("sessions").n).toBe(0);
  });

  test("survives a page that sends several requests just after the access token expired", async () => {
    const person = browser();
    await signInAndExpire(person, layla);
    const { tokenRequests } = workos.state;
    const paths = ["/api/me", "/api/orders", "/api/tasks", "/api/memory", "/api/agent/status"];
    const answers = await Promise.all(paths.map((path) => person.get(path)));
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
    // The refresh token works once, so the requests have to share the renewal.
    expect(workos.state.tokenRequests).toBe(tokenRequests + 1);
    expect((await person.get("/api/me")).status).toBe(200);
  });

  test("ends when WorkOS has ended it, but not when WorkOS cannot be reached", async () => {
    const person = browser();
    await signInAndExpire(person, layla);

    workos.state.failure = { status: 500, body: '{"message":"secret detail"}' };
    const outage = await person.get("/api/orders");
    expect([outage.status, code(outage)]).toEqual([503, "PROVIDER_UNAVAILABLE"]);
    expect(inspect([outage.body, log.mock.calls], { depth: 9 })).not.toMatch(/secret|sk_test|eyJ/);
    expect(count("sessions").n).toBe(1);

    workos.state.failure = null;
    expect((await person.get("/api/orders")).status).toBe(200);

    server.db.exec("UPDATE provider_sessions SET session = 'damaged'");
    expect((await person.get("/api/orders")).status).toBe(401);
    expect(count("sessions").n).toBe(0);
  }, 15_000);

  test("ends when WorkOS has revoked it", async () => {
    const person = browser();
    await signInAndExpire(person, layla);
    workos.sessions.clear();
    const res = await person.get("/api/me");
    expect([res.status, code(res)]).toEqual([401, "UNAUTHENTICATED"]);
    expect([count("sessions").n, count("provider_sessions").n]).toEqual([0, 0]);
  });

  test("ends here and at WorkOS when the person signs out", async () => {
    const person = browser();
    await person.signIn(layla);
    const token = person.cookies.get(SESSION) ?? "";
    expect((await person.send("DELETE", "/api/session")).status).toBe(204);
    expect(person.cookies.size).toBe(0);
    expect([workos.sessions.size, workos.state.revoked.length]).toEqual([0, 1]);
    person.cookies.set(SESSION, token);
    expect((await person.get("/api/me")).status).toBe(401);
  });

  test("ends here even when WorkOS cannot be reached", async () => {
    const person = browser();
    await person.signIn(layla);
    const token = person.cookies.get(SESSION) ?? "";
    await workos.stop();
    expect((await person.send("DELETE", "/api/session")).status).toBe(204);
    person.cookies.set(SESSION, token);
    expect((await person.get("/api/me")).status).toBe(401);
  }, 15_000);

  test("missing, invented or expired ones are refused everywhere", async () => {
    const person = browser();
    expect((await person.get("/api/orders")).status).toBe(401);
    person.cookies.set(SESSION, "invented");
    expect((await person.get("/api/orders")).status).toBe(401);
    await person.signIn(layla);
    server.db.prepare("UPDATE sessions SET expires_at = ?").run(Date.now() - 1);
    expect((await person.get("/api/orders")).status).toBe(401);
  });
});

/*
 * WorkOS states the role in an access token, which is valid for minutes. Until it expires, MySide reads it without asking, so
 * these tests also say what the server cannot know yet. The clock is moved instead of waiting for that.
 */
describe("a change at WorkOS while a model is working", () => {
  const view = {
    ...{ kind: "view" as const },
    view: { schemaVersion: 1, source: "tasks", layout: "cards", fields: ["priority"] },
  };
  let model: ReturnType<typeof slowService>;
  let person: ReturnType<typeof browser>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    model = slowService();
    await server.stop();
    const { db } = server;
    server = await startServer({
      ...{ db, demoSignIn: false, identity: provider(), origin: ORIGIN },
      interpret: () => model.ask(),
    });
    person = browser();
    await person.signIn(ziad);
    workos.state.tokenRequests = 0;
  });
  afterEach(() => vi.useRealTimers());

  const later = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);
  /** Asks for a preview, and changes something before the model answers. */
  const askDuring = (meanwhile: () => unknown) =>
    model.during(
      () =>
        person.send("POST", "/api/agent/preview", {
          ...{ workspace: "tasks", request: "Show cards", locale: "en" },
        }),
      meanwhile,
      view,
    );
  const change = (role: string) => {
    for (const [id, member] of workos.sessions) workos.sessions.set(id, { ...member, role });
  };

  test("is noticed if the access token has expired by the end, with one renewal", async () => {
    const res = await askDuring(() => {
      change("personal");
      later(301);
    });
    expect([res.status, code(res)]).toEqual([403, "FORBIDDEN"]);
    expect(count("previews").n).toBe(0);
    expect([workos.state.tokenRequests, model.calls.count]).toEqual([1, 1]);
    // The session goes on with the new role, and without another renewal.
    expect((await person.get("/api/me")).body).toMatchObject({ role: "personal" });
    expect(workos.state.tokenRequests).toBe(1);
  });

  test("a membership that ended is noticed in the same way, and ends the session", async () => {
    const res = await askDuring(() => {
      workos.sessions.clear();
      later(301);
    });
    expect([res.status, code(res)]).toEqual([401, "UNAUTHENTICATED"]);
    expect([count("previews").n, count("sessions").n]).toEqual([0, 0]);
  });

  test("is noticed as soon as another request of this session has renewed it", async () => {
    const res = await askDuring(async () => {
      change("personal");
      later(301);
      expect((await person.get("/api/orders")).status).toBe(403);
    });
    expect(res.status).toBe(403);
    expect([workos.state.tokenRequests, count("previews").n]).toEqual([1, 0]);
  });

  test("if WorkOS cannot be reached then, nothing is shown or stored, and the session stays", async () => {
    const res = await askDuring(() => {
      later(301);
      workos.state.failure = { status: 500, body: "{}" };
    });
    expect([res.status, code(res)]).toEqual([503, "PROVIDER_UNAVAILABLE"]);
    expect([count("previews").n, count("sessions").n]).toEqual([0, 1]);
    workos.state.failure = null;
    expect((await askDuring(() => undefined)).status).toBe(200);
  }, 15_000);

  test("an expired token of somebody whose role is the same is renewed, and they get their answer", async () => {
    expect((await askDuring(() => later(301))).status).toBe(200);
    expect([workos.state.tokenRequests, count("previews").n]).toEqual([1, 1]);
  });

  test("cannot be known before that: the token still holds, and nobody is asked", async () => {
    const res = await askDuring(() => {
      change("personal");
      later(200);
    });
    expect(res.status).toBe(200);
    expect([workos.state.tokenRequests, count("previews").n]).toEqual([0, 1]);
    // From then on it is the same as for every other request.
    later(101);
    expect((await person.get("/api/orders")).status).toBe(403);
  });

  test("each session has a token of its own, so one can know before the other", async () => {
    const other = browser();
    await other.signIn(ziad);
    later(200);
    await person.signIn(ziad);
    workos.state.tokenRequests = 0;
    const res = await askDuring(async () => {
      change("personal");
      later(101);
      expect((await other.get("/api/me")).body).toMatchObject({ role: "personal" });
    });
    // Signed in later, so that this token holds for longer.
    expect(res.status).toBe(200);
    later(200);
    expect((await person.get("/api/me")).body).toMatchObject({ role: "personal" });
  });

  test("signing out counts at once, whatever the token says", async () => {
    const token = person.cookies.get(SESSION) ?? "";
    const res = await askDuring(() =>
      fetch(`${server.url}/api/session`, {
        ...{ method: "DELETE", headers: { cookie: `${SESSION}=${token}`, origin: ORIGIN } },
      }),
    );
    expect([res.status, code(res)]).toEqual([401, "UNAUTHENTICATED"]);
    expect([workos.state.tokenRequests, count("previews").n]).toEqual([0, 0]);
  });
});

describe("answers from WorkOS that cannot be trusted", () => {
  test.each<[string, () => void]>([
    ["not JSON", () => (workos.state.failure = { status: 200, body: "<html>secret" })],
    ["an empty object", () => (workos.state.failure = { status: 200, body: "{}" })],
    ["a wrong API key", () => (workos.state.failure = { status: 401, body: "{}" })],
    ["an access token signed by someone else", () => (workos.state.forge = true)],
    ["an access token for another application", () => (workos.state.clientId = "client_other")],
  ])("%s: no session, and a safe error", async (_name, breakIt) => {
    breakIt();
    const person = browser();
    expect(await person.signIn(layla)).toMatchObject(FAILED);
    expect(count("sessions").n).toBe(0);
    expect(inspect(log.mock.calls, { depth: 9 })).not.toMatch(/sk_test|eyJ|secret/);
  });

  test("a code that WorkOS refuses creates no session", async () => {
    const person = browser();
    const callback = (await person.begin(layla)).replace(/code=[^&]+/, "code=guessed");
    expect(await person.get(callback)).toMatchObject(FAILED);
    expect(count("sessions").n).toBe(0);
  });
});

test("a failure of our own while signing in is logged and leads back to the app too", async () => {
  const person = browser();
  const callback = await person.begin(layla);
  server.db.exec(`CREATE TRIGGER fail BEFORE INSERT ON sessions
    BEGIN SELECT RAISE(ABORT, 'broken storage'); END`);
  const res = await person.get(callback);
  expect(res).toMatchObject(FAILED);
  expect(person.cookies.size).toBe(0);
  expect(JSON.stringify(res)).not.toContain("broken");
  expect(log.mock.calls).toEqual([["Signing in failed: SQLite constraint"]]);
});

describe("requests from other sites", () => {
  test.each<[string, Record<string, string>, number]>([
    ["another site", { "sec-fetch-site": "cross-site" }, 403],
    ["a neighbour on the same domain", { "sec-fetch-site": "same-site" }, 403],
    ["another origin", { origin: "https://evil.test" }, 403],
    ["a hidden origin", { origin: "null" }, 403],
    ["MySide itself", { "sec-fetch-site": "same-origin", origin: ORIGIN }, 204],
    ["MySide in an older browser", { origin: ORIGIN }, 204],
  ])("changes asked for by %s", async (_name, headers, status) => {
    const person = browser();
    await person.signIn(layla);
    const res = await person.send("DELETE", "/api/session", undefined, headers);
    expect(res.status).toBe(status);
    expect(count("sessions").n).toBe(status === 204 ? 0 : 1);
  });
});

describe("demo accounts", () => {
  test("cannot be used beside real sign-in, even with a session from before", async () => {
    const demo = await startServer({ db: server.db });
    const { cookie } = await demo.signIn("owner");
    await demo.stop();
    const person = browser();
    expect((await person.get("/api/session/options")).body).toEqual({
      workos: true,
      visitorDemo: false,
      demoUsers: [],
    });
    const attempt = await person.send("POST", "/api/session", { userId: "user-owner" });
    expect(attempt.status).toBe(404);
    person.cookies.set(SESSION, cookie.split("=")[1] ?? "");
    expect((await person.get("/api/me")).status).toBe(401);
  });

  test("do not include real people, whose sessions need WorkOS", async () => {
    const person = browser();
    await person.signIn(layla);
    const demo = await startServer({ db: server.db });
    const { body } = await demo.anonymous.get("/api/session/options");
    expect(JSON.stringify(body)).not.toContain(layla.id);
    const attempt = await demo.anonymous.post("/api/session", { userId: layla.id });
    expect(attempt.status).toBe(404);
    const res = await fetch(`${demo.url}/api/me`, {
      headers: { cookie: `myside_session=${person.cookies.get(SESSION)}` },
    });
    expect(res.status).toBe(401);
    await demo.stop();
  });

  test("without WorkOS there is no page to sign in with", async () => {
    const demo = await startServer();
    for (const path of ["/api/session/sign-in", "/api/session/callback?code=x&state=y"]) {
      expect((await demo.anonymous.get(path)).status).toBe(404);
    }
    await demo.stop();
  });
});

describe("hosted registration", () => {
  test("is unavailable unless explicitly enabled", async () => {
    const person = browser();
    expect((await person.get("/api/session/options")).body).not.toHaveProperty("signUp");
    expect((await person.get("/api/session/sign-up")).status).toBe(404);
    expect(person.cookies.has(STATE)).toBe(false);
  });

  async function register(member: Member) {
    const db = openDatabase(":memory:", undefined, "accounts");
    const accounts = await startServer({
      db,
      demoSignIn: false,
      identity: provider(undefined, true),
      origin: ORIGIN,
    });
    try {
      const person = browser(accounts);
      expect((await person.get("/api/session/options")).body).toEqual({
        workos: true,
        signUp: true,
        demoUsers: [],
        visitorDemo: false,
      });
      const started = await person.get("/api/session/sign-up?role=owner");
      const url = new URL(started.location ?? "");
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        screen_hint: "sign-up",
        organization_id: ORGANIZATION_ID,
        code_challenge_method: "S256",
        provider: "authkit",
        redirect_uri: ORIGIN + "/api/session/callback",
        state: person.cookies.get(STATE),
      });
      const { code, state } = workos.approve(url.href, member);
      const callback = "/api/session/callback?code=" + code + "&state=" + state;
      const done = await person.get(callback);
      const me = await person.get("/api/me");
      const listing = await person.get("/api/datasets");
      const repeat = await person.get(callback);
      expect(repeat.location).toBe("/data?signin=failed");
      return { done, me, listing };
    } finally {
      await accounts.stop();
      db.close();
    }
  }

  test("a personal member sees a blank workspace and the import action", async () => {
    const { done, me, listing } = await register({ ...layla, role: "personal" });
    expect(done.location).toBe("/data");
    expect(me.body).toMatchObject({ role: "personal", permissions: ["datasets.import"] });
    expect(listing.body).toMatchObject({ canImport: true, datasets: [] });
  });
  test("an owner starts without a reset permission or example tables", async () => {
    const { me, listing } = await register(ziad);
    expect(me.body).toMatchObject({
      role: "owner",
      permissions: ["orders.read", "finance.read", "datasets.import", "datasets.share"],
    });
    expect(listing.body).toMatchObject({ canImport: true, datasets: [] });
  });
  test.each([
    { ...layla, role: "member" },
    { ...layla, organizationId: "org_other", role: "personal" },
  ])("does not grant access to %o", async (member) => {
    const { done, me, listing } = await register(member);
    expect(done.location).toBe("/data?signin=denied");
    expect(me.status).toBe(401);
    expect(listing.status).toBe(401);
  });
});
