import { randomUUID } from "node:crypto";
import {
  DEMO_ROLE_HEADER,
  type ConfirmImportRequest,
  type DatasetDetail,
  type DatasetListResponse,
  type DatasetQueryResponse,
  type DatasetSummary,
  type DiscoveryResponse,
  type ImportPreview,
  type MeResponse,
  type OpenedView,
  type PreviewResponse,
  type SavedViewSummary,
} from "@myside/contracts";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openOperations } from "../src/infrastructure/operations.js";
import { interpretPhrases } from "../src/modules/agent/phrases.js";
import { engineAnalysis } from "../src/modules/dataset-api/engine-analysis.js";
import type { FileStore } from "../src/modules/files/file-store.js";
import type { Identity } from "../src/modules/session/identity-provider.js";
import { visitorDemos } from "../src/modules/visitors/visitors.service.js";
import { workspaceApi } from "../src/workspace-api.js";
import { fakeIdentity, realBaker, realOwner, realPerson } from "./fake-identity.js";
import { startServer, type Client, type TestServer } from "./server.js";

/*
 * What a personal account can do, and what it cannot. The accounts are real ones: a stand-in for WorkOS says who they are and
 * which role they have, with every request. All requests go straight to the API, as if there were no interface.
 */

const TENANT = "org_studio";
const OTHER_TENANT = "org_clinic";
const secondPerson: Identity = { id: "user_real_second", name: "Hana", role: "personal" };
const secondOwner: Identity = { id: "user_second_owner", name: "Tarek", role: "owner" };

/** Three kinds of work that have nothing to do with each other, and nothing with the example records. */
const CLINIC = [
  "Visit,Department,Fee",
  "2026-10-02,Dental,$60.00",
  "2026-10-19,Eyes,$45.50",
  "2026-11-04,Dental,$80.25",
  "2026-11-23,Skin,$52.00",
  "2026-12-06,Dental,$75.00",
  "2026-12-14,Eyes,",
].join("\n");
const LESSONS = [
  "Lesson,Subject,Hours",
  "2026-10-05,Physics,1.5",
  "2026-10-12,Music,2",
  "2026-11-02,Physics,1",
  "2026-11-16,Music,0.75",
  "2026-12-07,History,1.25",
].join("\n");
const RENTALS = [
  "التاريخ,المعدة,المبلغ",
  "2026-10-03,كاميرا,EGP 900.00",
  "2026-10-21,إضاءة,EGP 350.50",
  "2026-11-08,كاميرا,EGP 1200.00",
  "2026-12-01,حامل,EGP 150.25",
].join("\n");

const box: FileStore = {
  source: ["stand-in"],
  list: () => Promise.resolve({ files: [], isPartial: false }),
  read: () => Promise.reject(new Error("nothing is read here")),
  send: () => Promise.reject(new Error("nothing is sent here")),
};

let identity: ReturnType<typeof fakeIdentity>;
let server: TestServer;
let stops: (() => unknown)[] = [];

beforeEach(async () => {
  identity = fakeIdentity();
  server = await start();
});
afterEach(async () => {
  for (const stop of stops.reverse()) await stop();
  stops = [];
  vi.restoreAllMocks();
});

async function start(options: Parameters<typeof startServer>[0] = {}) {
  const started = await startServer({
    ...{ identity, tenantId: TENANT, analysis: engineAnalysis(), files: box },
    ...options,
  });
  stops.push(() => started.stop());
  return started;
}

const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => !pair?.endsWith("="))
    .join("; ");
/** To the stand-in for WorkOS and back, as a browser would. */
async function signIn(person: Identity, at = server): Promise<Client> {
  identity.next = person;
  const begun = await fetch(`${at.url}/api/session/sign-in`, { redirect: "manual" });
  const back = await fetch(at.url + (begun.headers.get("location") ?? ""), {
    ...{ redirect: "manual", headers: { cookie: cookiesOf(begun) } },
  });
  return at.withCookie(cookiesOf(back));
}
/** What an administrator does at WorkOS while somebody is signed in. Null: the person is not a member any more. */
function changeRole(id: string, role: Identity["role"] | null): void {
  for (const [session, person] of identity.sessions) {
    if (person.id !== id) continue;
    if (role) identity.sessions.set(session, { ...person, role });
    else identity.sessions.delete(session);
  }
}

async function upload(client: Client, file: string, at = server) {
  const response = await fetch(`${at.url}/api/datasets/imports`, {
    method: "POST",
    headers: { cookie: client.cookie, "content-type": "text/csv" },
    body: file,
  });
  return { status: response.status, body: (await response.json()) as ImportPreview };
}
async function preview(client: Client, file: string, at = server) {
  const { body } = await upload(client, file, at);
  if (body.status !== "ready") throw new Error("the file was refused");
  return body;
}
type Ready = Extract<ImportPreview, { status: "ready" }>;
const confirmation = ({ columns }: Ready, more: Partial<ConfirmImportRequest> = {}) => ({
  ...{ actionId: randomUUID(), title: "Mine", replaces: null, shared: false },
  columns: columns.map(({ index, name }) => ({
    ...{ index, name, reading: "auto" as const, fieldClass: "internal" as const },
  })),
  ...more,
});
const confirm = async (client: Client, file: string, more?: object, at = server) => {
  const read = await preview(client, file, at);
  return client.post(`/api/datasets/imports/${read.importId}/confirm`, confirmation(read, more));
};
async function bring(client: Client, file = LESSONS, more?: object, at = server) {
  const { status, body } = await confirm(client, file, more, at);
  expect(status).toBe(200);
  return body as DatasetSummary;
}
const discover = async (client: Client, id: string) =>
  (await client.get(`/api/datasets/${id}/discovery`)).body as DiscoveryResponse;
type Answer = Extract<DatasetQueryResponse, { kind: "answer" }>;
async function runFirst(client: Client, datasetId: string): Promise<Answer> {
  const { questions } = await discover(client, datasetId);
  const suggestionId = questions[0]?.id;
  const { status, body } = await client.post("/api/datasets/query", { datasetId, suggestionId });
  expect(status).toBe(200);
  return body as Answer;
}
async function keep(client: Client, datasetId: string, title = "Mine to keep") {
  const { conversationId, answerId } = await runFirst(client, datasetId);
  const request = { actionId: randomUUID(), conversationId, answerId, title, display: "auto" };
  const { status, body } = await client.post("/api/saved-views", request);
  expect(status).toBe(200);
  return { ...(body as SavedViewSummary), conversationId, answerId };
}
const listOf = async (client: Client) =>
  (await client.get("/api/datasets")).body as DatasetListResponse;
const idsOf = async (client: Client) => (await listOf(client)).datasets.map(({ id }) => id);
const open = async (client: Client, id: string) =>
  (await client.get(`/api/saved-views/${id}`)).body as OpenedView;
const me = async (client: Client) => (await client.get("/api/me")).body as MeResponse;
/** All that is stored, or only the rows that hold this text somewhere. */
const stored = (text = "") =>
  (
    server.db
      .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name")
      .all() as unknown as { name: string }[]
  ).flatMap(({ name }) =>
    server.db
      .prepare(`SELECT * FROM ${name}`)
      .all()
      .map((row) => `${name} ${JSON.stringify(row)}`)
      .filter((row) => row.includes(text)),
  );

describe("which accounts there are", () => {
  test("a personal account may import, and has nothing of an administrator", async () => {
    const permissions = async (person: Identity) => (await me(await signIn(person))).permissions;
    expect(await me(await signIn(realPerson))).toEqual({
      user: { id: realPerson.id, name: "Salma" },
      role: "personal",
      permissions: ["datasets.import"],
    });
    expect(await permissions(realOwner)).toEqual([
      ...["orders.read", "finance.read", "demo.reset"],
      ...["datasets.import", "datasets.share", "orders.exchange"],
    ]);
    expect(await permissions(realBaker)).toEqual(["orders.read", "trays.complete"]);
  });

  test("the role is asked for with every request, and is never read from the database", async () => {
    const person = await signIn(realPerson);
    // Whatever stands there gives nothing, neither now nor after a restart.
    server.db.exec(`UPDATE users SET role = 'owner' WHERE id = '${realPerson.id}'`);
    expect(await me(person)).toMatchObject({ role: "personal", permissions: ["datasets.import"] });
    const restarted = await start({ db: server.db });
    const again = restarted.withCookie(person.cookie);
    expect((await again.get("/api/orders")).status).toBe(403);
    // And without the service that knows it, nobody is let in as somebody else.
    vi.spyOn(identity, "check").mockRejectedValue(new Error("unreachable"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await person.get("/api/datasets")).status).toBe(500);
  });

  test("a browser cannot say who it is or what it may do", async () => {
    const person = await signIn(realPerson);
    const as = (headers: Record<string, string>, path = "/api/orders") =>
      fetch(server.url + path, { headers: { cookie: person.cookie, ...headers } });
    expect((await as({ "x-role": "owner", "x-user-id": realOwner.id })).status).toBe(403);
    expect((await as({ authorization: `Bearer ${realOwner.id}` })).status).toBe(403);
    // It names a demonstration, and there is none.
    expect((await as({ [DEMO_ROLE_HEADER]: "owner" })).status).toBe(401);
    expect((await as({}, "/api/orders?role=owner")).status).toBe(403);
    const id = await bring(person).then((made) => made.id);
    const sneaky = { datasetId: id, suggestionId: "any", role: "owner", userId: realOwner.id };
    expect((await person.post("/api/datasets/query", sneaky)).status).toBe(400);
    expect(
      (await person.post("/api/session", { userId: "user-owner", role: "owner" })).status,
    ).toBe(400);
  });
});

/** Every place that needs more than an account, and what each of the three gets there. */
const order = { actionId: randomUUID() };
const PLACES: [string, string, unknown, Record<Identity["role"], number>][] = [
  ["GET", "/api/orders", undefined, { owner: 200, baker: 200, personal: 403 }],
  ["GET", "/api/tasks", undefined, { owner: 200, baker: 200, personal: 403 }],
  ["GET", "/api/view?workspace=orders", undefined, { owner: 200, baker: 200, personal: 403 }],
  ["GET", "/api/view?workspace=tasks", undefined, { owner: 200, baker: 200, personal: 403 }],
  [
    ...(["POST", "/api/view/apply"] as const),
    { ...order, target: "original", workspace: "tasks", expectedViewVersion: 9 },
    { owner: 409, baker: 409, personal: 403 },
  ],
  [
    ...(["POST", "/api/agent/preview"] as const),
    { workspace: "tasks", request: "Show cards", locale: "en" },
    { owner: 200, baker: 200, personal: 403 },
  ],
  [
    ...(["POST", "/api/trays/complete"] as const),
    { ...order, expectedRecordsVersion: 9, capacity: 6, trayNumber: 1 },
    { owner: 403, baker: 409, personal: 403 },
  ],
  ["POST", "/api/demo/reset", order, { owner: 200, baker: 403, personal: 403 }],
  ["POST", "/api/demo/order", order, { owner: 404, baker: 404, personal: 404 }],
  ["GET", "/api/imports/orders/files", undefined, { owner: 200, baker: 403, personal: 403 }],
  [
    ...(["POST", "/api/imports/orders/preview"] as const),
    { fileId: "1" },
    { owner: 500, baker: 403, personal: 403 },
  ],
  ["GET", "/api/reports/orders", undefined, { owner: 200, baker: 403, personal: 403 }],
  ["GET", "/api/reports/orders.csv", undefined, { owner: 200, baker: 403, personal: 403 }],
  [
    ...(["POST", "/api/reports/orders/send"] as const),
    { ...order, expectedRecordsVersion: 9 },
    { owner: 409, baker: 403, personal: 403 },
  ],
  ["GET", "/api/datasets/example-invoices", undefined, { owner: 200, baker: 404, personal: 404 }],
  ["GET", "/api/datasets/example-candidates", undefined, { owner: 200, baker: 200, personal: 404 }],
  ["GET", "/api/datasets/example-issues", undefined, { owner: 200, baker: 200, personal: 200 }],
  ["GET", "/api/datasets", undefined, { owner: 200, baker: 200, personal: 200 }],
  ["GET", "/api/saved-views", undefined, { owner: 200, baker: 200, personal: 200 }],
  ["GET", "/api/memory", undefined, { owner: 200, baker: 200, personal: 200 }],
];

describe("requests straight to the API", () => {
  test.each(PLACES)("%s %s", async (method, path, body, expected) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const person of [realPerson, realBaker, realOwner]) {
      const { cookie } = await signIn(person);
      const response = await fetch(server.url + path, {
        method,
        headers: { cookie, "content-type": "application/json" },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
      expect(response.status, person.role).toBe(expected[person.role]);
      const text = await response.text();
      if (person.role !== "personal" || response.status === 200) continue;
      // The refusal says nothing about what is there.
      expect(text).toMatch(/"code":"(FORBIDDEN|NOT_FOUND)"/);
      expect(text).not.toMatch(/Sarah|orders\.|invoice/i);
    }
  });

  test("one that is refused does not use up what everybody shares", async () => {
    await server.stop();
    const interpret = vi.fn(() => Promise.resolve({ kind: "failure" as const, reason: "x" }));
    server = await start({ interpret: interpret as never, dailyLimit: 1 });
    const person = await signIn(realPerson);
    const request = { workspace: "tasks", request: "Show cards", locale: "en" };
    expect((await person.post("/api/agent/preview", request)).status).toBe(403);
    expect(stored().filter((row) => row.startsWith("provider_requests"))).toEqual([]);
    expect(interpret).not.toHaveBeenCalled();
  });
});

describe("one person's own data", () => {
  test.each([
    {
      ...{ name: "a clinic", file: CLINIC, itsField: /"(Visit|Fee|Department)"/ },
      // "$" is the money of several countries, and only this person knows which one.
      columns: [{ name: "Fee", reading: "money", currency: "CAD", decimal: "point" }],
    },
    {
      ...{ name: "a tutor", file: LESSONS, itsField: /"Lesson"/ },
      // Nor do plain numbers say whether they can be added up.
      columns: [{ name: "Hours", reading: "quantity" }],
    },
    {
      ...{ name: "a rental shop, in Arabic", file: RENTALS, itsField: /"التاريخ"/ },
      columns: [],
    },
  ])("from a file to a view and back to nothing: $name", async ({ file, itsField, columns }) => {
    const person = await signIn(realPerson);
    const { id } = await bring(person, file, { title: "Very own title" });
    expect(await listOf(person)).toMatchObject({ canImport: true });
    expect((await listOf(person)).datasets.find((one) => one.id === id)).toMatchObject({
      ...{ mine: true, shared: false, source: "import", version: 1 },
    });

    const { overview, toConfirm } = await discover(person, id);
    expect(overview?.length).toBeGreaterThan(0);
    expect(overview?.some(({ displays }) => displays.length > 1)).toBe(true);
    expect(toConfirm.map(({ field }) => field)).toEqual(columns.map(({ name }) => name));
    if (columns.length > 0) {
      const settled = await person.post(`/api/datasets/${id}/readings`, {
        ...{ actionId: randomUUID(), version: 1, columns },
      });
      expect(settled).toMatchObject({ status: 200, body: { id, version: 2, mine: true } });
      expect((await discover(person, id)).toConfirm).toEqual([]);
    }

    const { id: viewId, conversationId } = await keep(person, id);
    expect(await open(person, viewId)).toMatchObject({ status: "ready" });
    expect(JSON.stringify(await open(person, viewId))).toMatch(itsField);
    expect((await listOf(person)).datasets.map((one) => one.id)).toContain(id);
    // Something that was read and never confirmed goes as well.
    await preview(person, file);

    expect((await person.delete(`/api/datasets/${id}`)).status).toBe(204);
    for (const text of [id, viewId, conversationId, "Very own title", "Mine to keep"]) {
      expect(stored(text), text).toEqual([]);
    }
    expect(stored(realPerson.id).filter((row) => /^(dataset|saved)/.test(row))).toEqual([]);
    expect((await person.get(`/api/datasets/${id}`)).status).toBe(404);
  });

  test("one view can be changed and deleted without the data", async () => {
    const person = await signIn(realPerson);
    const { id } = await bring(person);
    const view = await keep(person, id);
    const path = `/api/saved-views/${view.id}`;
    const change = { version: view.version, title: "Another name", display: "table" };
    expect((await person.patch(path, change)).body).toMatchObject({ title: "Another name" });
    expect((await person.delete(path)).status).toBe(204);
    expect((await person.get(path)).status).toBe(404);
    expect(await idsOf(person)).toContain(id);
  });

  test("the made-up examples can be tried, except those that show what a role may see", async () => {
    const person = await signIn(realPerson);
    const examples = await idsOf(person);
    expect(examples).toHaveLength(6);
    expect(examples).not.toContain("example-invoices");
    expect(examples).not.toContain("example-candidates");
    for (const id of examples) await runFirst(person, id);
    expect((await person.delete("/api/datasets/example-issues")).status).toBe(404);
  });

  test("cannot be given to a whole role, and a refusal keeps the file", async () => {
    const [person, baker] = [await signIn(realPerson), await signIn(realBaker)];
    const read = await preview(person, LESSONS);
    const path = `/api/datasets/imports/${read.importId}/confirm`;
    const refused = await person.post(path, confirmation(read, { shared: true }));
    expect(refused).toMatchObject({ status: 403, body: { error: { code: "FORBIDDEN" } } });
    const { id } = (await person.post(path, confirmation(read))).body as DatasetSummary;
    expect(await idsOf(baker)).not.toContain(id);
    // The next version cannot do it either.
    const next = { replaces: { datasetId: id, version: 1 }, shared: true };
    expect((await confirm(person, LESSONS, next)).status).toBe(403);
    expect((await person.get(`/api/datasets/${id}`)).body).toMatchObject({ version: 1 });
  });
});

/** Everything that can be asked about a dataset and what hangs on it. */
type Target = Awaited<ReturnType<typeof target>>;
async function target(owner: Client) {
  const { id: datasetId } = await bring(owner);
  const view = await keep(owner, datasetId);
  const { questions } = await discover(owner, datasetId);
  const read = await preview(owner, CLINIC);
  return { datasetId, view, suggestionId: questions[0]?.id ?? "", read };
}
const MISSING = randomUUID();
const ATTEMPTS: [string, (one: Client, it: Target, isThere: boolean) => Promise<unknown>][] = [
  ["open it", (one, it, is) => one.get(`/api/datasets/${is ? it.datasetId : MISSING}`)],
  [
    "see what stands out",
    (one, it, is) => one.get(`/api/datasets/${is ? it.datasetId : MISSING}/discovery`),
  ],
  [
    "ask about it",
    (one, it, is) =>
      one.post("/api/datasets/query", {
        ...{ datasetId: is ? it.datasetId : MISSING, suggestionId: it.suggestionId },
      }),
  ],
  [
    "settle a column",
    (one, it, is) =>
      one.post(`/api/datasets/${is ? it.datasetId : MISSING}/readings`, {
        ...{ actionId: randomUUID(), version: 1, columns: [{ name: "Hours", reading: "text" }] },
      }),
  ],
  ["delete it", (one, it, is) => one.delete(`/api/datasets/${is ? it.datasetId : MISSING}`)],
  [
    "add a version",
    async (one, it, is) => {
      const replaces = { datasetId: is ? it.datasetId : MISSING, version: 1 };
      const read = await upload(one, LESSONS);
      return read.status === 200 ? confirm(one, LESSONS, { replaces }) : read;
    },
  ],
  [
    "confirm the file",
    (one, it, is) =>
      one.post(
        `/api/datasets/imports/${is ? it.read.importId : MISSING}/confirm`,
        confirmation(it.read),
      ),
  ],
  [
    "forget the file",
    (one, it, is) => one.delete(`/api/datasets/imports/${is ? it.read.importId : MISSING}`),
  ],
  [
    "go on with the conversation",
    (one, it, is) =>
      one.post("/api/datasets/query", {
        ...{ datasetId: "example-issues", suggestionId: it.suggestionId },
        conversationId: is ? it.view.conversationId : MISSING,
      }),
  ],
  [
    "keep the answer",
    (one, it, is) =>
      one.post("/api/saved-views", {
        ...{ actionId: randomUUID(), title: "Theirs", display: "auto" },
        conversationId: is ? it.view.conversationId : MISSING,
        answerId: it.view.answerId,
      }),
  ],
  ["open the view", (one, it, is) => one.get(`/api/saved-views/${is ? it.view.id : MISSING}`)],
  [
    "change the view",
    (one, it, is) =>
      one.patch(`/api/saved-views/${is ? it.view.id : MISSING}`, {
        ...{ version: 1, title: "Theirs", display: "auto" },
      }),
  ],
  ["delete the view", (one, it, is) => one.delete(`/api/saved-views/${is ? it.view.id : MISSING}`)],
];
const answerOf = (response: unknown) => {
  const { status, body } = response as { status: number; body: unknown };
  return { status, body };
};

describe("somebody else in the same organization", () => {
  test.each<[string, Identity, Identity]>([
    ["two personal accounts", realPerson, secondPerson],
    ["two owners", realOwner, secondOwner],
    ["an owner and somebody's personal data", realPerson, realOwner],
    ["a personal account and an owner's private data", realOwner, realPerson],
    ["a baker and somebody's personal data", realPerson, realBaker],
  ])("%s: each request gets the answer for something that does not exist", async (_n, a, b) => {
    const [first, second] = [await signIn(a), await signIn(b)];
    const it = await target(first);
    expect(await idsOf(second)).not.toContain(it.datasetId);
    expect((await second.get("/api/saved-views")).body).toEqual({ views: [] });
    const before = stored(it.datasetId);
    const file = stored(it.read.importId);
    expect([before.length, file.length]).toEqual([expect.any(Number), 1]);
    for (const [name, attempt] of ATTEMPTS) {
      const refused = answerOf(await attempt(second, it, true));
      expect(refused, name).toEqual(answerOf(await attempt(second, it, false)));
      expect(JSON.stringify(refused), name).not.toMatch(/Physics|Hours|Mine/);
    }
    expect(stored(it.datasetId)).toEqual(before);
    expect(stored(it.read.importId)).toEqual(file);
    expect(await open(first, it.view.id)).toMatchObject({ status: "ready" });
  });

  test("an owner still shares what is not private, and only with bakers", async () => {
    const [owner, person] = [await signIn(realOwner), await signIn(realPerson)];
    const [baker, another] = [await signIn(realBaker), await signIn(secondOwner)];
    const { id } = await bring(owner, CLINIC, { shared: true });
    expect(await idsOf(baker)).toContain(id);
    for (const one of [person, another]) {
      expect(await idsOf(one)).not.toContain(id);
      expect((await one.get(`/api/datasets/${id}`)).status).toBe(404);
    }
  });
});

describe("another organization", () => {
  /** The same person, datasets with the same ID, and one database. Only the organization tells them apart. */
  async function overlapping() {
    const elsewhere = await start({ db: server.db, tenantId: OTHER_TENANT });
    const [here, there] = [await signIn(realPerson), await signIn(realPerson, elsewhere)];
    const { id } = await bring(here, LESSONS, { title: "Here" });
    const { id: other } = await bring(there, CLINIC, { title: "There" }, elsewhere);
    // A new one with the ID from here, because the ID of a dataset never changes.
    server.db.exec(`
      INSERT INTO datasets SELECT tenant_id, '${id}', title, source, latest_version,
        replace(policy, '${other}', '${id}'), policy_version FROM datasets WHERE id = '${other}';
      INSERT INTO dataset_versions SELECT tenant_id, '${id}', version, columns, rows, interpretations,
        created_at FROM dataset_versions WHERE dataset_id = '${other}';
      DELETE FROM datasets WHERE id = '${other}';`);
    return { elsewhere, here, there, id };
  }

  test("nothing of one is in the other, although person and dataset have the same IDs", async () => {
    const { here, there, id } = await overlapping();
    const titles = async (one: Client) =>
      (await listOf(one)).datasets.filter(({ mine }) => mine).map(({ title }) => title);
    expect([await titles(here), await titles(there)]).toEqual([["Here"], ["There"]]);
    // In both orders, so that what is kept of an overview cannot be mixed up either.
    expect(JSON.stringify(await discover(here, id))).toMatch(/Hours/);
    expect(JSON.stringify(await discover(there, id))).toMatch(/Fee/);
    expect(JSON.stringify(await discover(here, id))).not.toMatch(/Fee/);
    const view = await keep(here, id);
    expect((await there.get("/api/saved-views")).body).toEqual({ views: [] });
    expect((await there.get(`/api/saved-views/${view.id}`)).status).toBe(404);
  });

  test("deleting in one leaves the other as it was", async () => {
    const { elsewhere, here, there, id } = await overlapping();
    const view = await keep(there, id);
    await preview(there, LESSONS, elsewhere);
    const kept = () => stored(OTHER_TENANT);
    const before = kept();
    expect((await here.delete(`/api/datasets/${id}`)).status).toBe(204);
    expect(kept()).toEqual(before);
    expect((await there.get(`/api/datasets/${id}`)).body).toMatchObject({ title: "There" });
    expect(await open(there, view.id)).toMatchObject({ status: "ready" });
    expect((await here.get(`/api/datasets/${id}`)).status).toBe(404);
  });
});

describe("a role that changes while somebody is signed in", () => {
  test("from owner to personal: what was the owner's ends at once, and one's own stays", async () => {
    const person = await signIn(realOwner);
    const { id } = await bring(person);
    const examples = async () => (await idsOf(person)).filter((one) => /^example/.test(one));
    // Kept in memory for the owner, and not for anybody with less.
    const invoices = await discover(person, "example-invoices");
    const view = await keep(person, "example-invoices");
    const { conversationId } = await runFirst(person, "example-invoices");
    const reset = { actionId: randomUUID() };
    expect((await person.post("/api/demo/reset", reset)).status).toBe(200);
    const fresh = await runFirst(person, "example-invoices");
    expect(await examples()).toHaveLength(8);

    changeRole(realOwner.id, "personal");
    expect(await examples()).toHaveLength(6);
    expect((await person.get("/api/datasets/example-invoices/discovery")).status).toBe(404);
    const suggestionId = invoices.questions[0]?.id;
    for (const chat of [conversationId, fresh.conversationId]) {
      const request = { datasetId: "example-invoices", suggestionId, conversationId: chat };
      expect((await person.post("/api/datasets/query", request)).status).toBe(404);
    }
    const { answerId } = fresh;
    const late = { actionId: randomUUID(), conversationId: fresh.conversationId, answerId };
    expect(
      (await person.post("/api/saved-views", { ...late, title: "Late", display: "auto" })).status,
    ).toBe(404);
    const closed = await open(person, view.id);
    // What the person called it is still there, and nothing of the data.
    const { id: viewId, version, datasetId, title, display } = view;
    expect(closed).toEqual({
      status: "not_available",
      view: { ...{ id: viewId, version, datasetId, title, display }, datasetTitle: null },
    });
    // Repeating what was allowed before gets no answer from the past.
    expect((await person.post("/api/demo/reset", reset)).status).toBe(403);
    expect((await person.get("/api/orders")).status).toBe(403);
    expect((await person.get("/api/imports/orders/files")).status).toBe(403);

    expect((await discover(person, id)).questions.length).toBeGreaterThan(0);
    expect((await confirm(person, LESSONS)).status).toBe(200);
    expect((await person.delete(`/api/datasets/${id}`)).status).toBe(204);
  });

  test("the first answer to a repeated request is not given to somebody who may no longer have it", async () => {
    const person = await signIn(realOwner);
    const asked = { workspace: "orders", request: "Trays of five", locale: "en" };
    const proposed = (await person.post("/api/agent/preview", asked)).body as PreviewResponse;
    if (proposed.status !== "success") throw new Error("the view was not proposed");
    const apply = {
      ...{ actionId: randomUUID(), target: "preview", option: "requested" },
      ...{ previewId: proposed.previewId, expectedViewVersion: 0 },
    };
    const restore = {
      ...{ actionId: randomUUID(), target: "original" },
      ...{ workspace: "tasks", expectedViewVersion: 0 },
    };
    const baked = await signIn(realBaker);
    const tray = {
      ...{ actionId: randomUUID(), expectedRecordsVersion: 1, capacity: 6, trayNumber: 1 },
    };
    const { conversationId, answerId } = await runFirst(person, "example-invoices");
    const kept = {
      ...{ actionId: randomUUID(), conversationId, answerId, title: "Kept", display: "auto" },
    };
    const first = [
      await person.post("/api/view/apply", apply),
      await person.post("/api/view/apply", restore),
      await person.post("/api/saved-views", kept),
      await baked.post("/api/trays/complete", tray),
    ];
    expect(first.map(({ status }) => status)).toEqual([200, 200, 200, 200]);

    changeRole(realOwner.id, "personal");
    changeRole(realBaker.id, "personal");
    expect((await person.post("/api/view/apply", apply)).status).toBe(403);
    expect((await person.post("/api/view/apply", restore)).status).toBe(403);
    expect((await baked.post("/api/trays/complete", tray)).status).toBe(403);
    // The view is the person's own. What the data is called is not.
    expect(await person.post("/api/saved-views", kept)).toMatchObject({
      ...{ status: 200, body: { title: "Kept", datasetTitle: null } },
    });
    // With the role, a repeat gets its first answer as before.
    changeRole(realOwner.id, "owner");
    expect((await person.post("/api/view/apply", apply)).body).toEqual(first[0]?.body);
    expect((await person.post("/api/saved-views", kept)).body).toEqual(first[2]?.body);
  });

  test("from personal to baker: no more imports, and one's own can still be opened and deleted", async () => {
    const person = await signIn(realPerson);
    const { id } = await bring(person, CLINIC);
    const read = await preview(person, LESSONS);
    changeRole(realPerson.id, "baker");
    expect(await listOf(person)).toMatchObject({ canImport: false });
    expect((await upload(person, LESSONS)).status).toBe(403);
    const path = `/api/datasets/imports/${read.importId}/confirm`;
    expect((await person.post(path, confirmation(read))).status).toBe(403);
    const columns = [{ name: "Fee", reading: "money", currency: "USD", decimal: "point" }];
    const readings = { actionId: randomUUID(), version: 1, columns };
    expect((await person.post(`/api/datasets/${id}/readings`, readings)).status).toBe(403);
    expect((await person.get(`/api/datasets/${id}`)).status).toBe(200);
    expect((await person.delete(`/api/datasets/${id}`)).status).toBe(204);
  });

  test("from baker to personal: what was shared with bakers is gone, also from memory", async () => {
    const [owner, person] = [await signIn(realOwner), await signIn(realBaker)];
    const { id } = await bring(owner, LESSONS, { shared: true });
    const view = await keep(person, id);
    changeRole(realBaker.id, "personal");
    for (const path of [`/api/datasets/${id}`, `/api/datasets/${id}/discovery`]) {
      expect((await person.get(path)).status).toBe(404);
    }
    expect(await open(person, view.id)).toMatchObject({ status: "not_available" });
    // Back again, it is there without having been kept for anybody else in between.
    changeRole(realBaker.id, "baker");
    expect((await person.get(`/api/datasets/${id}`)).status).toBe(200);
  });

  test("from owner to baker and back: the same data, and what was kept of it is never the other role's", async () => {
    const person = await signIn(realOwner);
    const salaries = async () =>
      /Expected salary/.test(JSON.stringify(await discover(person, "example-candidates")));
    expect(await salaries()).toBe(true);
    changeRole(realOwner.id, "baker");
    expect(await salaries()).toBe(false);
    changeRole(realOwner.id, "owner");
    expect(await salaries()).toBe(true);
  });

  test("from owner to baker, with data shared with bakers: refused rather than guessed", async () => {
    const person = await signIn(realOwner);
    const { id } = await bring(person, LESSONS, { shared: true });
    // Two grants would now fit, one for the person and one for the role.
    changeRole(realOwner.id, "baker");
    expect((await person.get(`/api/datasets/${id}`)).status).toBe(404);
    expect((await person.delete(`/api/datasets/${id}`)).status).toBe(404);
    changeRole(realOwner.id, "personal");
    expect((await person.get(`/api/datasets/${id}`)).body).toMatchObject({ mine: true });
    expect((await person.delete(`/api/datasets/${id}`)).status).toBe(204);
  });

  test("somebody who left the organization has no access, and their data stays theirs", async () => {
    const [person, owner] = [await signIn(realPerson), await signIn(realOwner)];
    const { id } = await bring(person);
    changeRole(realPerson.id, null);
    for (const path of ["/api/me", "/api/datasets", `/api/datasets/${id}`]) {
      expect((await person.get(path)).status).toBe(401);
    }
    expect(await idsOf(owner)).not.toContain(id);
    expect(await idsOf(await signIn(realPerson))).toContain(id);
  });
});

test("a visitor has no permission to import or share in either role, beside a real session as well", async () => {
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
  const public_ = await start({ visitors });
  const real = await signIn(realPerson, public_);
  const started = await fetch(`${public_.url}/api/demo/start`, { method: "POST" });
  expect(((await started.json()) as MeResponse).permissions).toEqual([
    ...["orders.read", "finance.read", "demo.reset"],
  ]);
  const cookie = `${cookiesOf(started)}; ${real.cookie}`;
  const send = (role: string, method: string, path: string, type: string, body?: string) =>
    fetch(public_.url + path, {
      ...{ method, headers: { cookie, [DEMO_ROLE_HEADER]: role, "content-type": type } },
      ...(body !== undefined && { body }),
    });
  for (const role of ["owner", "baker"]) {
    const who = (await (await send(role, "GET", "/api/me", "text/plain")).json()) as MeResponse;
    expect(who.permissions.filter((one) => one.startsWith("datasets."))).toEqual([]);
    expect(who.demo).toBeTruthy();
    expect((await send(role, "POST", "/api/datasets/imports", "text/csv", LESSONS)).status).toBe(
      403,
    );
  }
  // A demonstration has two roles, and no way to a third.
  for (const role of ["personal", "admin", ""]) {
    expect((await send(role, "GET", "/api/datasets", "text/plain")).status).toBe(401);
  }
  const { id } = await bring(real, LESSONS, {}, public_);
  expect((await send("owner", "GET", `/api/datasets/${id}`, "text/plain")).status).toBe(404);
});

test("what somebody else does to a dataset never shows in a detail that was kept", async () => {
  const [owner, baker] = [await signIn(realOwner), await signIn(realBaker)];
  const { id } = await bring(owner, LESSONS, { shared: true });
  const recordsOf = async (one: Client) =>
    ((await one.get(`/api/datasets/${id}`)).body as DatasetDetail).recordCount;
  expect([await recordsOf(owner), await recordsOf(baker)]).toEqual([5, 5]);
  // The next version is private again.
  await bring(owner, LESSONS, { replaces: { datasetId: id, version: 1 } });
  expect((await baker.get(`/api/datasets/${id}`)).status).toBe(404);
  expect((await baker.get(`/api/datasets/${id}/discovery`)).status).toBe(404);
  expect(await recordsOf(owner)).toBe(5);
});
