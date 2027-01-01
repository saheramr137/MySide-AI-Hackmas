import { randomUUID } from "node:crypto";
import {
  DEMO_ROLE_HEADER,
  type DatasetListResponse,
  type DatasetQueryResponse,
  type DatasetSummary,
  type DiscoveryResponse,
  type ImportPreview,
  type MeResponse,
  type SavedViewSummary,
} from "@myside/contracts";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";
import type { AppOptions } from "../src/app.js";
import { openDatabase } from "../src/infrastructure/database.js";
import { openOperations } from "../src/infrastructure/operations.js";
import { authKit } from "../src/integrations/workos/authkit.js";
import { interpretPhrases } from "../src/modules/agent/phrases.js";
import type { AnalysisContext, DatasetAnalysis } from "../src/modules/dataset-api/analysis.js";
import { engineAnalysis } from "../src/modules/dataset-api/engine-analysis.js";
import { sqlitePreferences } from "../src/modules/preferences/preferences.store.js";
import { visitorDemos } from "../src/modules/visitors/visitors.service.js";
import { workspaceApi } from "../src/workspace-api.js";
import { browserAt, type Browser } from "./browser.js";
import {
  API_KEY,
  CLIENT_ID,
  ORGANIZATION_ID,
  startFakeWorkOS,
  type FakeWorkOS,
  type Member,
} from "./fake-workos.js";
import { startServer, type TestServer } from "./server.js";

/*
 * People who register on their own, without an invitation. The real integration runs with its SDK, and only WorkOS itself is a
 * stand-in. So this proves what MySide does with an answer, and not that WorkOS gives it.
 */

const ORIGIN = "https://myside.test";
const SESSION = "__Host-myside_session";
/** Nobody has invited these two, and no organization knows them. */
const salma: Member = { id: "user_01SALMA", firstName: "Salma", role: "", organizationId: null };
const omar: Member = { id: "user_01OMAR", firstName: "Omar", role: "", organizationId: null };
/** These are in the organization, as before. */
const nadia: Member = { id: "user_01NADIA", firstName: "Nadia", role: "owner" };
const karim: Member = { id: "user_01KARIM", firstName: "Karim", role: "baker" };
const mona: Member = { id: "user_01MONA", firstName: "Mona", role: "personal" };

const LESSONS = [
  "Lesson,Subject,Hours",
  "2026-10-05,Physics,1.5",
  "2026-10-12,Music,2",
  "2026-11-02,Physics,1",
  "2026-12-14,Music,1.5",
].join("\n");
const RENTALS = [
  "Day,Item,Fee",
  "2026-10-03,Camera,$90.00",
  "2026-10-21,Light,$35.50",
  "2026-11-08,Camera,$120.00",
  "2026-12-01,Stand,$15.25",
].join("\n");

const IN = { status: 302, location: "/data" };
const refused = (reason: string) => ({ status: 302, location: `/data?signin=${reason}` });

let workos: FakeWorkOS;
let server: TestServer;
let log: MockInstance<typeof console.error>;
/** What a model would have been given. */
let asked: AnalysisContext[];
let stops: (() => unknown)[];

const provider = (acceptsIndividuals = true) =>
  authKit({
    ...{ apiKey: API_KEY, clientId: CLIENT_ID, organizationId: ORGANIZATION_ID },
    cookiePassword: "a-test-password-of-32-characters",
    redirectUri: `${ORIGIN}/api/session/callback`,
    ...{ offersSignUp: true, acceptsIndividuals, api: workos.api },
  });
async function start(options: Partial<AppOptions> = {}): Promise<TestServer> {
  const db = options.db ?? openDatabase(":memory:", undefined, "accounts");
  const engine = engineAnalysis();
  const analysis: DatasetAnalysis = {
    ...engine,
    ask: (_text, context) => {
      asked.push(context);
      return Promise.resolve({ kind: "declined", reason: "not_supported" });
    },
  };
  const started = await startServer({
    ...{ db, demoSignIn: false, identity: provider(), origin: ORIGIN },
    ...{ tenantId: ORGANIZATION_ID, analysis, preferences: sqlitePreferences(db) },
    ...options,
  });
  stops.push(() => started.stop());
  return started;
}
const browser = (at = server) => browserAt(at.url, workos);
/** Registers, or comes back: there is no difference for the server. */
async function enter(member: Member, at = server): Promise<Browser> {
  const person = browser(at);
  expect(await person.register(member)).toMatchObject(IN);
  return person;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  asked = [];
  stops = [];
  workos = await startFakeWorkOS();
  server = await start();
});
afterEach(async () => {
  for (const stop of stops.reverse()) await stop();
  await workos.stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);
const rows = (table: string, at = server) => at.db.prepare(`SELECT * FROM ${table}`).all();
const counts = (at = server) =>
  ["users", "sessions", "provider_sessions", "sign_ins"].map((table) => rows(table, at).length);
/** What an administrator does at WorkOS while somebody is signed in. */
function changeSessions(id: string, change: Partial<Member> | null): void {
  for (const [session, member] of workos.sessions) {
    if (member.id !== id) continue;
    if (change) workos.sessions.set(session, { ...member, ...change });
    else workos.sessions.delete(session);
  }
}

const me = async (person: Browser) => (await person.get("/api/me")).body as MeResponse;
const listOf = async (person: Browser) =>
  (await person.get("/api/datasets")).body as DatasetListResponse;
const titlesOf = async (person: Browser) =>
  (await listOf(person)).datasets.map(({ title }) => title);
const viewsOf = async (person: Browser) =>
  ((await person.get("/api/saved-views")).body as { views: SavedViewSummary[] }).views.map(
    ({ title }) => title,
  );
async function preview(person: Browser, file: string) {
  const { status, body } = await person.post("/api/datasets/imports", file);
  expect(status).toBe(200);
  const read = body as ImportPreview;
  if (read.status !== "ready") throw new Error("the file was refused");
  return read;
}
type Ready = Awaited<ReturnType<typeof preview>>;
const confirmation = ({ columns }: Ready, title: string, more: object = {}) => ({
  ...{ actionId: randomUUID(), title, replaces: null, shared: false },
  columns: columns.map(({ index, name }) => ({
    ...{ index, name, reading: "auto", fieldClass: "internal" },
  })),
  ...more,
});
async function bring(person: Browser, title: string, file = LESSONS): Promise<DatasetSummary> {
  const read = await preview(person, file);
  const path = `/api/datasets/imports/${read.importId}/confirm`;
  const { status, body } = await person.post(path, confirmation(read, title));
  expect(status).toBe(200);
  return body as DatasetSummary;
}
type Answered = Extract<DatasetQueryResponse, { kind: "answer" }>;
async function runFirst(person: Browser, datasetId: string): Promise<Answered> {
  const { body } = await person.get(`/api/datasets/${datasetId}/discovery`);
  const suggestionId = (body as DiscoveryResponse).questions[0]?.id;
  const answer = await person.post("/api/datasets/query", { datasetId, suggestionId });
  expect(answer.status).toBe(200);
  return answer.body as Answered;
}
async function keep(person: Browser, datasetId: string, title: string) {
  const { conversationId, answerId } = await runFirst(person, datasetId);
  const request = { actionId: randomUUID(), conversationId, answerId, title, display: "auto" };
  const { status, body } = await person.post("/api/saved-views", request);
  expect(status).toBe(200);
  return { ...(body as SavedViewSummary), conversationId, answerId };
}

describe("registering without an invitation", () => {
  test("is offered as such, and the page of WorkOS is not told of any organization", async () => {
    const person = browser();
    expect((await person.get("/api/session/options")).body).toEqual({
      ...{ workos: true, signUp: true, openSignUp: true, visitorDemo: false, demoUsers: [] },
    });
    for (const [screen, hint] of [
      ["sign-up", "sign-up"],
      ["sign-in", null],
    ] as const) {
      const { location } = await person.get(`/api/session/${screen}?role=owner&organization_id=x`);
      const { searchParams } = new URL(location ?? "");
      expect(searchParams.get("organization_id"), screen).toBeNull();
      expect(searchParams.get("screen_hint"), screen).toBe(hint);
      expect(searchParams.get("provider")).toBe("authkit");
      expect(searchParams.get("code_challenge_method")).toBe("S256");
      expect(location).not.toContain("owner");
    }
  });

  test("was not possible before: only for the invited, WorkOS stops everybody else", async () => {
    const invited = await start({ identity: provider(false) });
    const person = browser(invited);
    expect((await person.get("/api/session/options")).body).not.toHaveProperty("openSignUp");
    await expect(person.register(salma)).rejects.toThrow("Stopped on the page of WorkOS");
    // And whoever comes back all the same, without an organization, is refused here.
    const { location } = await person.get("/api/session/sign-up");
    const query = new URLSearchParams(workos.approve(location ?? "", salma)).toString();
    expect(await person.get(`/api/session/callback?${query}`)).toMatchObject(refused("denied"));
    // What is left is the attempt that WorkOS has stopped, until it expires.
    expect(counts(invited)).toEqual([0, 0, 0, 1]);
    // Members get in as always.
    expect(await person.register(karim)).toMatchObject(IN);
  });

  test("a new person gets a personal account and an empty workspace, and nothing else", async () => {
    const person = await enter(salma);
    expect(await me(person)).toEqual({
      ...{ user: { id: salma.id, name: "Salma" }, role: "personal" },
      permissions: ["datasets.import"],
    });
    expect((await person.get("/api/datasets")).body).toMatchObject({
      ...{ datasets: [], canImport: true },
    });
    expect((await person.get("/api/saved-views")).body).toEqual({ views: [] });
    expect((await person.get("/api/memory")).body).toMatchObject({ memories: [] });
    for (const path of ["/api/orders", "/api/tasks", "/api/view?workspace=orders"]) {
      expect((await person.get(path)).status, path).toBe(403);
    }
    // One row, and no example anywhere.
    expect(rows("users")).toEqual([{ id: salma.id, name: "Salma", role: "personal" }]);
    for (const table of ["datasets", "orders", "tasks", "memories", "saved_views"]) {
      expect(rows(table), table).toEqual([]);
    }
    expect(log).not.toHaveBeenCalled();
  });

  test("asks WorkOS once whether the organization knows the person, and changes nothing there", async () => {
    await enter(salma);
    expect(workos.state.lookups).toEqual([salma.id]);
    expect([...workos.memberships]).toEqual([]);
    expect([...workos.sessions.values()]).toEqual([salma]);
    // Members whose session is for the organization are not asked about.
    await enter(nadia);
    expect(workos.state.lookups).toEqual([salma.id]);
  });

  test("somebody without a name is called by their address", async () => {
    const person = await enter({ ...salma, firstName: null });
    expect((await me(person)).user.name).toBe(`${salma.id}@example.com`);
  });
});

describe("who is not let in", () => {
  const nobody = async (member: Member, reason: string) => {
    const person = browser();
    expect(await person.register(member)).toMatchObject(refused(reason));
    expect(person.cookies.size).toBe(0);
    expect((await person.get("/api/me")).status).toBe(401);
    expect(counts()).toEqual([0, 0, 0, 0]);
    // The session at WorkOS is over too, or the next attempt would silently use the same account.
    expect(workos.sessions.size).toBe(0);
  };

  test("somebody who has not proved that the address is theirs", () =>
    nobody({ ...salma, isVerified: false }, "unverified"));

  test("somebody of the host who acts as a person", () =>
    nobody({ ...salma, impersonator: "support@host.test" }, "denied"));

  test("a member without a role of this app: the default role of WorkOS gives nothing", async () => {
    for (const role of ["member", "admin", "Owner", ""]) await nobody({ ...karim, role }, "denied");
    // Also if the session is not for the organization at first.
    workos.memberships.set(salma.id, { status: "active", role: "member" });
    await nobody(salma, "denied");
  });

  test("somebody of another organization, whatever role they have there", async () => {
    for (const role of ["owner", "personal", "member"]) {
      await nobody({ ...karim, role, organizationId: "org_other" }, "denied");
    }
  });

  test("somebody whose access the organization has ended", async () => {
    workos.memberships.set(salma.id, { status: "inactive", role: "owner" });
    await nobody(salma, "denied");
  });

  test("anybody, while it is not known whether the organization has ended their access", async () => {
    for (const failure of [
      { status: 500, body: "{}" },
      { status: 403, body: "{}" },
      { status: 200, body: "{}" },
    ]) {
      workos.state.lookupFailure = failure;
      await nobody(salma, "failed");
    }
    workos.state.lookupFailure = null;
    await enter(salma);
  }, 20_000);

  test("an invitation that was not accepted is no membership, and gives nothing of the organization", async () => {
    workos.memberships.set(salma.id, { status: "pending", role: "owner" });
    const person = await enter(salma);
    expect(await me(person)).toMatchObject({ role: "personal", permissions: ["datasets.import"] });
    expect((await person.get("/api/orders")).status).toBe(403);
  });
});

describe("members of the organization", () => {
  test("have the same role, permissions and records as before", async () => {
    const [invitedOnly, open] = [await start({ identity: provider(false) }), server];
    for (const member of [nadia, karim, mona]) {
      const [before, now] = [await enter(member, invitedOnly), await enter(member, open)];
      expect(await me(now)).toEqual(await me(before));
    }
    const owner = await enter(nadia);
    const read = await preview(owner, LESSONS);
    const path = `/api/datasets/imports/${read.importId}/confirm`;
    await owner.post(path, confirmation(read, "For the team", { shared: true }));
    expect(await titlesOf(await enter(karim))).toEqual(["For the team"]);
    expect(rows("datasets")).toMatchObject([{ tenant_id: ORGANIZATION_ID }]);
  });

  test("find what they had stored before registration was opened", async () => {
    const { db } = server;
    const invitedOnly = await start({ db, identity: provider(false) });
    const before = await enter(mona, invitedOnly);
    const { id } = await bring(before, "From before");
    await keep(before, id, "Kept before");
    const now = await enter(mona);
    expect(await titlesOf(now)).toEqual(["From before"]);
    expect(await viewsOf(now)).toEqual(["Kept before"]);
    // Their session from before goes on as well.
    expect(await titlesOf(browserLike(before))).toEqual(["From before"]);
  });

  test("get a session for it, also if WorkOS signed them in without one or for another", async () => {
    for (const [elsewhere, role, permission] of [
      [null, "owner", "finance.read"],
      ["org_other", "baker", "trays.complete"],
    ] as const) {
      const member = { ...nadia, id: `user_${role}`, role: "ignored", organizationId: elsewhere };
      workos.memberships.set(member.id, { status: "active", role });
      const person = await enter(member);
      expect(await me(person)).toMatchObject({ role });
      expect((await me(person)).permissions).toContain(permission);
      later(6);
      expect((await person.get("/api/orders")).status).toBe(200);
    }
  });

  test("a stranger does not become one, whatever the browser says", async () => {
    const person = await enter(salma);
    const claims = { "x-role": "owner", "x-user-id": nadia.id, "x-tenant-id": ORGANIZATION_ID };
    for (const path of ["/api/orders", "/api/orders?role=owner", "/api/finance"]) {
      expect((await person.send("GET", path, undefined, claims)).status).not.toBe(200);
    }
    const read = await preview(person, LESSONS);
    const path = `/api/datasets/imports/${read.importId}/confirm`;
    const shared = confirmation(read, "Mine", { shared: true });
    expect((await person.post(path, shared)).status).toBe(403);
    const named = confirmation(read, "Mine", { tenantId: ORGANIZATION_ID });
    expect((await person.post(path, named)).status).toBe(400);
    expect(await titlesOf(await enter(nadia))).toEqual([]);
  });

  /** The same cookies at the server where registration is open. */
  function browserLike({ cookies }: Browser): Browser {
    const same = browser();
    for (const [name, value] of cookies) same.cookies.set(name, value);
    return same;
  }
});

describe("one's own workspace", () => {
  /** Two people who registered, each with data and a view, and the owner of the organization. */
  async function three() {
    const [one, two, owner] = [await enter(salma), await enter(omar), await enter(nadia)];
    const lessons = await bring(one, "Lessons");
    const rentals = await bring(two, "Rentals", RENTALS);
    const view = await keep(one, lessons.id, "By subject");
    return { one, two, owner, lessons, rentals, view };
  }

  test("each has only what they brought in", async () => {
    const { one, two, owner, lessons, rentals } = await three();
    expect([await titlesOf(one), await titlesOf(two), await titlesOf(owner)]).toEqual([
      ["Lessons"],
      ["Rentals"],
      [],
    ]);
    expect([await viewsOf(one), await viewsOf(two), await viewsOf(owner)]).toEqual([
      ["By subject"],
      [],
      [],
    ]);
    const tenants = rows("datasets").map(({ tenant_id: tenant, id }) => [id, tenant]);
    expect(new Map(tenants as [string, string][])).toEqual(
      new Map([
        [lessons.id, `personal:${salma.id}`],
        [rentals.id, `personal:${omar.id}`],
      ]),
    );
  });

  test("somebody else's looks like something that never was, in every place", async () => {
    const { one, two, owner, lessons, view } = await three();
    const read = await preview(one, RENTALS);
    const { conversationId, answerId } = view;
    const visit = async (person: Browser, id: string, other: typeof view, importId: string) => {
      const answers = [
        await person.get(`/api/datasets/${id}`),
        await person.get(`/api/datasets/${id}/discovery`),
        await person.post("/api/datasets/query", { datasetId: id, text: "How many hours?" }),
        await person.post("/api/datasets/query", { datasetId: id, viewId: other.id }),
        await person.post("/api/datasets/query", { datasetId: id, suggestionId: "any" }),
        await person.post(`/api/datasets/imports/${importId}/confirm`, confirmation(read, "Taken")),
        await person.get(`/api/saved-views/${other.id}`),
        await person.post("/api/saved-views", {
          ...{ actionId: randomUUID(), conversationId: other.conversationId },
          ...{ answerId: other.answerId, title: "Taken", display: "auto" },
        }),
        await person.post("/api/speech/words", {
          subject: { kind: "view", viewId: other.id, datasetVersion: 1 },
          locale: "en",
        }),
      ];
      return answers.map(({ status, body }) => ({ status, body }));
    };
    const invented = { ...view, id: "none", conversationId: "none", answerId: "none" };
    const questions = asked.length;
    for (const stranger of [two, owner]) {
      const told = await visit(stranger, lessons.id, view, read.importId);
      expect(told).toEqual(await visit(stranger, "no-such-data", invented, randomUUID()));
      expect(told.map(({ status }) => status)).toEqual(Array(9).fill(404));
      await stranger.delete(`/api/datasets/${lessons.id}`);
      await stranger.delete(`/api/datasets/imports/${read.importId}`);
      await stranger.delete(`/api/saved-views/${view.id}`);
    }
    expect(asked.length).toBe(questions);
    // Nothing of it was changed or used up.
    expect(await titlesOf(one)).toEqual(["Lessons"]);
    expect(await viewsOf(one)).toEqual(["By subject"]);
    expect((await one.get(`/api/datasets/${lessons.id}`)).status).toBe(200);
    const path = `/api/datasets/imports/${read.importId}/confirm`;
    expect((await one.post(path, confirmation(read, "Second"))).status).toBe(200);
    expect(answerId).toBeTruthy();
    expect(conversationId).toBeTruthy();
  });

  test("a model is given what belongs to the person who asks, and no trace of anybody else", async () => {
    const { one, two, lessons, rentals } = await three();
    for (const [person, id] of [
      [one, lessons.id],
      [two, rentals.id],
    ] as const) {
      const request = { datasetId: id, text: "What is the total?" };
      expect((await person.post("/api/datasets/query", request)).status).toBe(200);
    }
    const [first, second] = asked.map(({ access }) => access);
    expect(first?.person).toEqual({
      ...{ tenantId: `personal:${salma.id}`, userId: salma.id, roles: ["personal"] },
    });
    expect(second?.person).toMatchObject({ tenantId: `personal:${omar.id}`, userId: omar.id });
    expect(JSON.stringify(first)).not.toMatch(/Camera|OMAR/);
    expect(JSON.stringify(second)).not.toMatch(/Physics|SALMA/);
    expect(JSON.stringify(asked)).not.toContain(ORGANIZATION_ID);
  });

  test("preferences are one's own as well", async () => {
    const { one, two } = await three();
    const change = { expectedVersion: 0, changes: { locale: "ar" } };
    expect((await one.send("PATCH", "/api/preferences", change)).status).toBe(200);
    expect((await one.get("/api/preferences")).body).toMatchObject({
      preferences: { locale: "ar" },
    });
    expect((await two.get("/api/preferences")).body).toMatchObject({
      preferences: { locale: null },
    });
  });

  test("somebody who fills theirs leaves the room of everybody else as it is", async () => {
    const [one, two] = [await enter(salma), await enter(omar)];
    const insert = server.db.prepare("INSERT INTO datasets VALUES (?, ?, ?, 'import', 1, '{}', 1)");
    for (let index = 0; index < 30; index++) {
      insert.run(`personal:${salma.id}`, `full-${index}`, `Table ${index}`);
    }
    const read = await preview(one, LESSONS);
    const path = `/api/datasets/imports/${read.importId}/confirm`;
    expect((await one.post(path, confirmation(read, "One more"))).status).toBeGreaterThan(399);
    await bring(two, "Fits");
  });

  test("the same browser shows nothing of the person before", async () => {
    const person = browser();
    await person.register(salma);
    await bring(person, "Lessons");
    const first = person.cookies.get(SESSION) ?? "";
    // Without signing out first.
    await person.register(omar);
    expect(await titlesOf(person)).toEqual([]);
    person.cookies.set(SESSION, first);
    expect((await person.get("/api/datasets")).status).toBe(401);
  });
});

describe("coming back", () => {
  test("signing out and in again leads to the same workspace, however often", async () => {
    const person = await enter(salma);
    const { id } = await bring(person, "Lessons");
    await keep(person, id, "By subject");
    for (let time = 0; time < 3; time++) {
      const token = person.cookies.get(SESSION) ?? "";
      expect((await person.delete("/api/session")).status).toBe(204);
      expect([workos.sessions.size, person.cookies.size]).toEqual([0, 0]);
      person.cookies.set(SESSION, token);
      expect((await person.get("/api/datasets")).status).toBe(401);
      person.cookies.clear();
      later(60 * 24);
      // By either way: whoever has an account can press the wrong one of the two buttons.
      expect(await (time % 2 ? person.register(salma) : person.signIn(salma))).toMatchObject(IN);
      expect(await titlesOf(person)).toEqual(["Lessons"]);
      expect(await viewsOf(person)).toEqual(["By subject"]);
    }
    expect(rows("users")).toHaveLength(1);
  });

  test("a session is renewed in the background, and stays one of an individual", async () => {
    const person = await enter(salma);
    await bring(person, "Lessons");
    for (let time = 0; time < 3; time++) {
      later(6);
      const { tokenRequests } = workos.state;
      expect(await titlesOf(person)).toEqual(["Lessons"]);
      expect(await me(person)).toMatchObject({ role: "personal" });
      expect(workos.state.tokenRequests).toBe(tokenRequests + 1);
    }
  });

  test("a changed name is taken over, and the workspace stays the same", async () => {
    const person = await enter(salma);
    await bring(person, "Lessons");
    const again = await enter({ ...salma, firstName: "Salma Aly" });
    expect((await me(again)).user.name).toBe("Salma Aly");
    expect(await titlesOf(again)).toEqual(["Lessons"]);
  });

  test("an outage of WorkOS ends nobody's session, and shows nothing meanwhile", async () => {
    const person = await enter(salma);
    await bring(person, "Lessons");
    later(6);
    workos.state.failure = { status: 503, body: "{}" };
    expect((await person.get("/api/datasets")).status).toBe(503);
    workos.state.failure = null;
    expect(await titlesOf(person)).toEqual(["Lessons"]);
  }, 20_000);
});

describe("the same callback or person several times", () => {
  test("two callbacks at once are one sign-in, and both lead to the workspace", async () => {
    const person = browser();
    const callback = await person.begin(salma, "sign-up");
    const cookie = [...person.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    const answers = await Promise.all(
      [1, 2, 3].map(() =>
        fetch(server.url + callback, { redirect: "manual", headers: { cookie } }),
      ),
    );
    expect(answers.map(({ headers }) => headers.get("location"))).toEqual(Array(3).fill("/data"));
    const sessions = answers.map(({ headers }) =>
      headers.getSetCookie().find((line) => line.startsWith(SESSION)),
    );
    expect(new Set(sessions).size).toBe(1);
    expect(workos.state.tokenRequests).toBe(1);
    expect(counts()).toEqual([1, 1, 1, 0]);
  });

  test("a stranger's browser gets nothing from a callback that is being answered", async () => {
    const person = browser();
    const callback = await person.begin(salma, "sign-up");
    const [own, stolen] = await Promise.all([person.get(callback), browser().get(callback)]);
    expect(own).toMatchObject(IN);
    expect(stolen).toMatchObject(refused("failed"));
    expect(stolen.set.join()).not.toContain(SESSION);
  });

  test("repeated afterwards, it changes nothing: the person is still signed in, once", async () => {
    const person = browser();
    const callback = await person.begin(salma, "sign-up");
    expect(await person.get(callback)).toMatchObject(IN);
    await bring(person, "Lessons");
    await person.get(callback);
    expect(await titlesOf(person)).toEqual(["Lessons"]);
    expect(workos.state.tokenRequests).toBe(1);
    expect(counts()).toEqual([1, 1, 1, 0]);
  });

  test("registering in several browsers at once makes one account with one workspace", async () => {
    const people = await Promise.all([1, 2, 3, 4].map(() => enter(salma)));
    expect(rows("users")).toHaveLength(1);
    expect(rows("sessions")).toHaveLength(4);
    const [first, ...others] = people;
    if (!first) throw new Error("nobody came in");
    await bring(first, "Lessons");
    for (const other of others) expect(await titlesOf(other)).toEqual(["Lessons"]);
    // Signing out in one of them ends that one.
    await first.delete("/api/session");
    expect(await titlesOf(others[0] ?? first)).toEqual(["Lessons"]);
  });

  test("somebody whose account could not be stored has none, and can simply begin again", async () => {
    server.db.exec(`CREATE TRIGGER fail BEFORE INSERT ON provider_sessions
      BEGIN SELECT RAISE(ABORT, 'broken storage'); END`);
    const person = browser();
    expect(await person.register(salma)).toMatchObject(refused("failed"));
    expect(person.cookies.size).toBe(0);
    // The person and the session were written before that, and are gone as well. So is the session at WorkOS.
    expect(counts()).toEqual([0, 0, 0, 0]);
    expect(workos.sessions.size).toBe(0);
    expect(log.mock.calls).toEqual([["Signing in failed: SQLite constraint"]]);
    server.db.exec("DROP TRIGGER fail");
    expect(await person.register(salma)).toMatchObject(IN);
    expect(counts()).toEqual([1, 1, 1, 0]);
  });

  test("there is time to register: an email with a code can take a while", async () => {
    const person = browser();
    const callback = await person.begin(salma, "sign-up");
    later(25);
    expect(await person.get(callback)).toMatchObject(IN);
    const late = await person.begin(salma, "sign-up");
    later(31);
    expect(await person.get(late)).toMatchObject(refused("failed"));
  });
});

describe("a change at WorkOS", () => {
  test("a session never turns from one's own into the organization's, or into an owner's", async () => {
    const person = await enter(salma);
    await bring(person, "Lessons");
    // As if WorkOS chose an organization by itself when the session is renewed.
    changeSessions(salma.id, { role: "owner", organizationId: ORGANIZATION_ID });
    expect((await person.get("/api/orders")).status).toBe(403);
    later(6);
    for (const path of ["/api/me", "/api/orders", "/api/datasets"]) {
      expect((await person.get(path)).status, path).toBe(401);
    }
    expect(rows("sessions")).toEqual([]);
  });

  test("nor from the organization's into one's own", async () => {
    const owner = await enter(nadia);
    await bring(owner, "Of the organization");
    changeSessions(nadia.id, { organizationId: null });
    later(6);
    expect((await owner.get("/api/datasets")).status).toBe(401);
  });

  test("somebody who joins the organization, and leaves it, finds each of the two as it was", async () => {
    const person = await enter(salma);
    await bring(person, "My own");
    workos.memberships.set(salma.id, { status: "active", role: "owner" });
    const member = await enter(salma);
    expect(await me(member)).toMatchObject({ role: "owner" });
    expect(await titlesOf(member)).toEqual([]);
    const { id } = await bring(member, "Of the organization");
    const view = await keep(member, id, "Seen as owner");

    workos.memberships.delete(salma.id);
    changeSessions(salma.id, null);
    later(6);
    expect((await member.get("/api/me")).status).toBe(401);
    const alone = await enter(salma);
    expect(await me(alone)).toMatchObject({ role: "personal", permissions: ["datasets.import"] });
    expect(await titlesOf(alone)).toEqual(["My own"]);
    expect(await viewsOf(alone)).toEqual([]);
    for (const path of [
      `/api/datasets/${id}`,
      `/api/saved-views/${view.id}`,
      ...["/api/orders", "/api/tasks", "/api/view?workspace=orders"],
    ]) {
      expect((await alone.get(path)).status, path).not.toBe(200);
    }
  });

  test("what somebody has confirmed about their work stays in the workspace where they did", async () => {
    const remember = server.db.prepare(
      "INSERT INTO memories VALUES (?, ?, ?, 1, 'tasks', 'layout', ?, NULL, 'stated', '2026-12-31T12:00:00.000Z')",
    );
    const known = async (person: Browser) =>
      ((await person.get("/api/memory")).body as { memories: { id: string }[] }).memories.map(
        ({ id }) => id,
      );
    const person = await enter(salma);
    const layout = (name: string) => JSON.stringify({ key: "layout", layout: name });
    remember.run("alone", `personal:${salma.id}`, salma.id, layout("cards"));
    remember.run("as a member", ORGANIZATION_ID, salma.id, layout("table"));
    expect(await known(person)).toEqual(["alone"]);
    const forgetting = { actionId: randomUUID(), id: "as a member", expectedVersion: 1 };
    expect((await person.post("/api/memory/forget", forgetting)).status).toBe(404);
    workos.memberships.set(salma.id, { status: "active", role: "owner" });
    expect(await known(await enter(salma))).toEqual(["as a member"]);
  });

  test("an address that is not confirmed any more ends the access until it is", async () => {
    const person = await enter(salma);
    await bring(person, "Lessons");
    changeSessions(salma.id, { isVerified: false });
    later(6);
    expect((await person.get("/api/datasets")).status).toBe(401);
    expect(await person.signIn({ ...salma, isVerified: false })).toMatchObject(
      refused("unverified"),
    );
    expect(await titlesOf(await enter(salma))).toEqual(["Lessons"]);
  });

  test("a member whose access is ended is signed out, and not told that WorkOS is unavailable", async () => {
    workos.memberships.set(nadia.id, { status: "active", role: "owner" });
    const [first, second] = [await enter(nadia), await enter(nadia)];
    workos.memberships.set(nadia.id, { status: "inactive", role: "owner" });
    later(6);
    expect((await first.get("/api/orders")).status).toBe(401);
    // The page of the other browser asks for several things at once.
    const answers = await Promise.all(["/api/me", "/api/datasets"].map((path) => second.get(path)));
    expect(answers.map(({ status }) => status)).toEqual([401, 401]);
    expect(rows("sessions")).toEqual([]);
    expect(log).not.toHaveBeenCalled();
    // Nor is there another way in, by registering.
    expect(await first.register(nadia)).toMatchObject(refused("denied"));
  });

  test("an account that was deleted has no access, and a new one with the same name starts empty", async () => {
    const person = await enter(salma);
    await bring(person, "Lessons");
    changeSessions(salma.id, null);
    later(6);
    expect((await person.get("/api/datasets")).status).toBe(401);
    expect(rows("sessions")).toEqual([]);
    const again = await enter({ ...salma, id: "user_02SALMA" });
    expect(await titlesOf(again)).toEqual([]);
  });

  test("closing registration ends personal accounts at once, and opening it brings them back", async () => {
    const person = await enter(salma);
    await bring(person, "Lessons");
    const { db } = server;
    const closed = await start({ db, identity: provider(false) });
    const cookie = `${SESSION}=${person.cookies.get(SESSION)}`;
    expect((await fetch(`${closed.url}/api/datasets`, { headers: { cookie } })).status).toBe(401);
    const open = await start({ db });
    expect(await titlesOf(await enter(salma, open))).toEqual(["Lessons"]);
  });
});

test("whoever fills their own workspace takes no room from anybody else", async () => {
  const [person, other, owner] = [await enter(salma), await enter(omar), await enter(nadia)];
  const { id } = await bring(person, "Lessons");
  const copy = server.db.prepare(`INSERT INTO datasets
    SELECT tenant_id, ?, title, source, latest_version, policy, policy_version FROM datasets WHERE id = ?`);
  for (let number = 1; number < 30; number++) copy.run(`copy-${number}`, id);
  await expect(bring(person, "One more")).rejects.toThrow();
  expect(rows("datasets")).toHaveLength(30);
  await bring(other, "Rentals");
  await bring(owner, "Of the organization");
  expect(await titlesOf(other)).toEqual(["Rentals"]);
  expect(await titlesOf(owner)).toEqual(["Of the organization"]);
});

describe("the number of personal accounts", () => {
  test("has a limit, and people are told before they register at WorkOS for nothing", async () => {
    const small = await start({ personalAccounts: 1 });
    const first = await enter(salma, small);
    await bring(first, "Lessons");
    const second = browser(small);
    expect(await second.get("/api/session/sign-up")).toMatchObject(refused("full"));
    expect(second.cookies.size).toBe(0);
    // Whoever takes the other button is told as well, and is not left signed in at WorkOS.
    const sessions = workos.sessions.size;
    expect(await second.signIn(omar)).toMatchObject(refused("full"));
    expect(workos.sessions.size).toBe(sessions);
    expect(rows("users", small)).toHaveLength(1);
    // Whoever has an account comes back, and members of the organization are not concerned.
    expect(await second.signIn(salma)).toMatchObject(IN);
    expect(await titlesOf(second)).toEqual(["Lessons"]);
    expect(await second.signIn(nadia)).toMatchObject(IN);
  });

  test("holds when several people register in the same moment", async () => {
    const small = await start({ personalAccounts: 2 });
    const people = Array.from({ length: 6 }, (_, index) => ({ ...salma, id: `user_${index}` }));
    const begun = await Promise.all(
      people.map(async (member) => {
        const person = browser(small);
        return { person, callback: await person.begin(member, "sign-up") };
      }),
    );
    const answers = await Promise.all(begun.map(({ person, callback }) => person.get(callback)));
    const places = answers.map(({ location }) => location).sort();
    const full = "/data?signin=full";
    expect(places).toEqual(["/data", "/data", full, full, full, full]);
    expect(rows("users", small)).toHaveLength(2);
  });
});

test("a demonstration beside it stays apart from both kinds of account", async () => {
  const registry = openOperations(":memory:");
  const visitors = visitorDemos({
    ...{ registry, directory: null, mostAtOnce: 2 },
    open: (db, tenantId) =>
      workspaceApi({
        ...{ db, tenantId, analysis: engineAnalysis() },
        agent: { interpret: interpretPhrases, hasModel: false, dailyLimit: 5 },
      }),
  });
  stops.push(
    () => registry.close(),
    () => visitors.close(),
  );
  const both = await start({ visitors });
  const person = await enter(salma, both);
  const { id } = await bring(person, "Lessons");
  const asVisitor = { [DEMO_ROLE_HEADER]: "owner" };
  // The person's account is no way into a demonstration.
  expect((await person.send("GET", "/api/datasets", undefined, asVisitor)).status).toBe(401);
  expect((await person.post("/api/demo/start", {})).status).toBe(200);
  const shown = await person.send("GET", "/api/datasets", undefined, asVisitor);
  const { datasets } = shown.body as DatasetListResponse;
  expect(datasets.length).toBeGreaterThan(0);
  expect(datasets.every(({ source }) => source === "example")).toBe(true);
  const own = await person.send("GET", `/api/datasets/${id}`, undefined, asVisitor);
  expect(own.status).toBe(404);
  // And nothing of the demonstration is in the account, although both are in the same browser.
  expect(await titlesOf(person)).toEqual(["Lessons"]);
  expect(await titlesOf(await enter(nadia, both))).toEqual([]);
  expect(rows("orders", both)).toEqual([]);
});
