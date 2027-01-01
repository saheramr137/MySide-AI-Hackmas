import { randomUUID } from "node:crypto";
import {
  DEMO_ROLE_HEADER,
  type ConfirmOrderImportResponse,
  type OrderImportPreview,
  type OrderReport,
  type ViewResponse,
} from "@myside/contracts";
import { exampleOrders } from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";
import { openDatabase, type Database } from "../src/infrastructure/database.js";
import { openOperations } from "../src/infrastructure/operations.js";
import { box } from "../src/integrations/box/box.js";
import { interpretPhrases } from "../src/modules/agent/phrases.js";
import { readOrders, readRecordsVersion } from "../src/modules/orders/orders.service.js";
import { visitorDemos } from "../src/modules/visitors/visitors.service.js";
import { workspaceApi } from "../src/workspace-api.js";
import { ORDERS_FOLDER, REPORTS_FOLDER, startFakeBox, type FakeBox } from "./fake-box.js";
import { fakeIdentity, realBaker, realOwner } from "./fake-identity.js";
import { startServer, type TestServer } from "./server.js";

const HEADER = "order_id,customer,quantity,pickup_time";
const TWO = `${HEADER}\n42,Mona,6,18:00\n43,عمر,2,18:30\n`;

let fake: FakeBox;
let server: TestServer;
let log: MockInstance<typeof console.error>;
let identity: ReturnType<typeof fakeIdentity>;

const filesOf = (sends = true) =>
  box({
    ...{ baseUrl: fake.baseUrl, ordersFolder: ORDERS_FOLDER },
    ...(sends && { uploadUrl: fake.uploadUrl, reportsFolder: REPORTS_FOLDER }),
    isDownloadAddress: (url) => url.origin === fake.baseUrl,
  });
beforeEach(async () => {
  log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  fake = await startFakeBox();
  identity = fakeIdentity();
  server = await startServer({ identity, files: filesOf(), tenantId: "org_bakery" });
});
afterEach(async () => {
  await server.stop();
  fake.stop();
  vi.restoreAllMocks();
});

type Send = (
  method: string,
  path: string,
  body?: unknown,
) => Promise<{ status: number; body: unknown }>;
const sender =
  (headers: Record<string, string>, target = server): Send =>
  async (method, path, body) => {
    const response = await fetch(target.url + path, {
      method,
      headers: { ...headers, "content-type": "application/json" },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    const isJson = response.headers.get("content-type")?.includes("json");
    return { status: response.status, body: isJson ? JSON.parse(text) : text };
  };
const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => !pair?.endsWith("="))
    .join("; ");

/** Signs a real person in, as a browser would. */
async function signIn(person = realOwner): Promise<Send> {
  identity.next = person;
  const begun = await fetch(`${server.url}/api/session/sign-in`, { redirect: "manual" });
  const back = await fetch(server.url + (begun.headers.get("location") ?? ""), {
    ...{ redirect: "manual", headers: { cookie: cookieOf(begun) } },
  });
  return sender({ cookie: cookieOf(back) });
}

const code = ({ status, body }: { status: number; body: unknown }) => [
  status,
  (body as { error?: { code: string } }).error?.code,
];
const preview = async (owner: Send, fileId: string) =>
  (await owner("POST", "/api/imports/orders/preview", { fileId })).body as OrderImportPreview;
const requestFor = ({ file }: OrderImportPreview) => ({
  ...{ actionId: randomUUID(), fileId: file.id, version: file.version, checksum: file.checksum },
});
const confirm = (owner: Send, request: object) =>
  owner("POST", "/api/imports/orders/confirm", request);
async function importFile(owner: Send, fileId: string) {
  return confirm(owner, requestFor(await preview(owner, fileId)));
}
const contents = (db: Database) => [readOrders(db), readRecordsVersion(db)];

describe("bringing in orders", () => {
  test("from the list of files to stored orders, which everyone then sees", async () => {
    const owner = await signIn();
    const id = fake.put("today.csv", `${HEADER},price\n42,Mona,6,18:00,99\n43,عمر,2,18:30,5\n`);
    expect((await owner("GET", "/api/imports/orders/files")).body).toMatchObject({
      ...{ files: [{ id, name: "today.csv" }], isPartial: false },
    });
    const before = contents(server.db);
    const seen = await preview(owner, id);
    expect(seen).toMatchObject({
      ...{ status: "ready", known: 0, repeated: 0, day: null, ignoredColumns: ["price"] },
      orders: [
        { number: "42", customer: "Mona", quantity: 6, pickupTime: "18:00" },
        { number: "43", customer: "عمر", quantity: 2, pickupTime: "18:30" },
      ],
    });
    expect(contents(server.db)).toEqual(before);

    const answer = await confirm(owner, requestFor(seen));
    expect(answer).toMatchObject({ status: 200, body: { added: 2, known: 0 } });
    expect(readRecordsVersion(server.db)).toBe(2);
    const baker = await signIn(realBaker);
    const { orders } = (await baker("GET", "/api/orders")).body as { orders: object[] };
    expect(orders).toHaveLength(4);
    expect(orders[3]).toMatchObject({ customer: "عمر", quantity: 2, completed: 0 });
  });

  test("again adds nothing, and one new line adds one order. What is baked and what is missing stay", async () => {
    const owner = await signIn();
    const id = fake.put("today.csv", TWO);
    await importFile(owner, id);
    server.db.exec("UPDATE orders SET completed = 3 WHERE customer = 'Mona'");
    const before = contents(server.db);
    expect((await importFile(owner, id)).body).toMatchObject({ added: 0, known: 2 });
    expect(contents(server.db)).toEqual(before);

    // Omar's line is gone, and Lina's is new.
    fake.put("today.csv", `${HEADER}\n42,Mona,6,18:00\n44,Lina,1,19:00\n`);
    expect((await importFile(owner, id)).body).toMatchObject({ added: 1, known: 1 });
    expect(
      readOrders(server.db)
        .slice(2)
        .map(({ customer, completed }) => [customer, completed]),
    ).toEqual([
      ["Mona", 3],
      ["عمر", 0],
      ["Lina", 0],
    ]);
  });

  test("a conflict refuses the whole file, names what differs, and cannot be confirmed", async () => {
    const owner = await signIn();
    const id = fake.put("today.csv", TWO);
    await importFile(owner, id);
    fake.put("today.csv", `${HEADER}\n44,Lina,1,19:00\n42,Mona,9,18:00\n`);
    const before = contents(server.db);
    const seen = await preview(owner, id);
    expect(seen).toMatchObject({
      status: "conflict",
      conflicts: [
        {
          ...{ number: "42", line: 3, against: "orders" },
          ...{ field: "quantity", current: 6, incoming: 9 },
        },
      ],
    });
    expect(code(await confirm(owner, requestFor(seen)))).toEqual([409, "STALE_VERSION"]);
    expect(contents(server.db)).toEqual(before);
  });

  test("a file with a mistake cannot be confirmed, and nor can one that is too large", async () => {
    const owner = await signIn();
    const wrong = await preview(owner, fake.put("wrong.csv", `${TWO}44,Lina,none,19:00\n`));
    expect(wrong).toMatchObject({
      ...{ status: "invalid", problemCount: 1 },
      problems: [{ line: 4, column: "quantity", reason: "not_a_whole_number" }],
    });
    const large = await preview(owner, fake.put("large.csv", "x".repeat(1_000_001)));
    expect(large).toMatchObject({ problems: [{ line: null, reason: "too_large" }] });
    for (const seen of [wrong, large]) {
      expect(code(await confirm(owner, requestFor(seen)))).toEqual([409, "STALE_VERSION"]);
    }
    expect(contents(server.db)).toEqual([exampleOrders, 1]);
  });

  test("a file that changed after the preview is not imported", async () => {
    const owner = await signIn();
    const id = fake.put("today.csv", TWO);
    const seen = await preview(owner, id);
    fake.put("today.csv", `${TWO}44,Lina,1,19:00\n`);
    expect(code(await confirm(owner, requestFor(seen)))).toEqual([409, "STALE_VERSION"]);
    expect(contents(server.db)).toEqual([exampleOrders, 1]);
  });

  test("an order that changed after the preview is judged again", async () => {
    const owner = await signIn();
    const id = fake.put("today.csv", TWO);
    const seen = await preview(owner, id);
    await importFile(owner, id);
    server.db.exec("UPDATE orders SET quantity = 7 WHERE customer = 'Mona'");
    expect(code(await confirm(owner, requestFor(seen)))).toEqual([409, "STALE_VERSION"]);
  });

  test("a repeated request gets the first answer, without Box, and never another content", async () => {
    const owner = await signIn();
    const request = requestFor(await preview(owner, fake.put("today.csv", TWO)));
    const first = await confirm(owner, request);
    fake.state.failure = { status: 500 };
    expect(await confirm(owner, request)).toEqual(first);
    expect(code(await confirm(owner, { ...request, version: "1" }))).toEqual([
      ...[409, "ACTION_ID_REUSED"],
    ]);
    expect(readOrders(server.db)).toHaveLength(4);
  });

  test("the same file twice at the same moment is stored once", async () => {
    const owner = await signIn();
    const seen = await preview(owner, fake.put("today.csv", TWO));
    const answers = await Promise.all(
      Array.from({ length: 6 }, () => confirm(owner, requestFor(seen))),
    );
    const added = answers.map(({ body }) => (body as ConfirmOrderImportResponse).added);
    expect(added.sort()).toEqual([0, 0, 0, 0, 0, 2]);
    expect([readOrders(server.db).length, readRecordsVersion(server.db)]).toEqual([4, 2]);
  });

  test("a failure in the middle leaves nothing behind, and the same request can be tried again", async () => {
    const owner = await signIn();
    const request = requestFor(await preview(owner, fake.put("today.csv", TWO)));
    server.db.exec(`CREATE TRIGGER fails BEFORE INSERT ON orders WHEN NEW.customer = 'عمر'
      BEGIN SELECT RAISE(ABORT, 'disk'); END`);
    expect((await confirm(owner, request)).status).toBe(500);
    expect(contents(server.db)).toEqual([exampleOrders, 1]);
    server.db.exec("DROP TRIGGER fails");
    expect(await confirm(owner, request)).toMatchObject({ status: 200, body: { added: 2 } });
  });

  test("a kept view that would now hide urgent work is reported, and an import protects from the reset", async () => {
    const owner = await signIn();
    const actionId = randomUUID;
    const keep = async (request: string) => {
      const { body } = await owner("POST", "/api/agent/preview", {
        ...{ workspace: "orders", request, locale: "en" },
      });
      const { previewId, basedOn } = body as {
        previewId: string;
        basedOn: { viewVersion: number };
      };
      await owner("POST", "/api/view/apply", {
        ...{ actionId: actionId(), target: "preview", previewId, option: "requested" },
        expectedViewVersion: basedOn.viewVersion,
      });
    };
    await keep("Show trays of 7");
    await keep("Only show full trays");
    await importFile(owner, fake.put("today.csv", `${HEADER}\n42,Mona,3,17:05\n`));
    const { current, safer } = (await owner("GET", "/api/view?workspace=orders"))
      .body as ViewResponse;
    expect(current?.risks).toMatchObject([{ kind: "hides_urgent_orders" }]);
    expect(safer?.simulation).toMatchObject({ total: 17, hidden: [] });

    const before = contents(server.db);
    const reset = await owner("POST", "/api/demo/reset", { actionId: actionId() });
    expect(code(reset)).toEqual([409, "RECORDS_PROTECTED"]);
    expect(contents(server.db)).toEqual(before);
  });
});

describe("the report", () => {
  test("is seen first, downloaded, and sent once", async () => {
    const owner = await signIn();
    await importFile(owner, fake.put("today.csv", TWO));
    server.db.exec("UPDATE orders SET completed = 4 WHERE customer = 'Mona'");
    const { body } = await owner("GET", "/api/reports/orders");
    const report = body as OrderReport;
    expect(report).toMatchObject({ recordsVersion: 2, canSend: true });
    expect(report.rows[2]).toEqual({
      ...{
        number: "42",
        customer: "Mona",
        quantity: 6,
        completed: 4,
        left: 2,
        pickupTime: "18:00",
      },
    });
    const file = await owner("GET", "/api/reports/orders.csv");
    expect(file.body).toContain("42,Mona,6,4,2,18:00\r\n43,عمر,2,0,2,18:30\r\n");

    const request = { actionId: randomUUID(), expectedRecordsVersion: 2 };
    fake.state.losesAnswer = true;
    expect(code(await owner("POST", "/api/reports/orders/send", request))[0]).toBe(503);
    const sent = await owner("POST", "/api/reports/orders/send", request);
    expect(sent.status).toBe(200);
    expect(await owner("POST", "/api/reports/orders/send", request)).toEqual(sent);
    const reports = [...fake.files.values()].filter(({ folder }) => folder === REPORTS_FOLDER);
    expect(reports).toHaveLength(1);
    // fetch leaves the byte order mark out of its text.
    expect(reports[0]?.versions[0]?.toString()).toBe(
      `\ufeff${String(file.body).replace("\ufeff", "")}`,
    );
  });

  test("that the person has not seen in this form is not sent", async () => {
    const owner = await signIn();
    await importFile(owner, fake.put("today.csv", TWO));
    const old = { actionId: randomUUID(), expectedRecordsVersion: 1 };
    expect(code(await owner("POST", "/api/reports/orders/send", old))).toEqual([
      ...[409, "STALE_VERSION"],
    ]);
    expect(fake.requests.some(({ method }) => method === "POST")).toBe(false);
  });

  test("can only be downloaded while there is nowhere to send it", async () => {
    await server.stop();
    server = await startServer({ identity, files: filesOf(false) });
    const owner = await signIn();
    expect((await owner("GET", "/api/reports/orders")).body).toMatchObject({ canSend: false });
    const request = { actionId: randomUUID(), expectedRecordsVersion: 1 };
    expect((await owner("POST", "/api/reports/orders/send", request)).status).toBe(404);
  });
});

const ENDPOINTS: [string, string, object?][] = [
  ["GET", "/api/imports/orders/files"],
  ["POST", "/api/imports/orders/preview", { fileId: "100" }],
  [
    ...["POST", "/api/imports/orders/confirm"],
    {
      ...{ actionId: randomUUID(), fileId: "100", version: "1" },
      checksum: "0".repeat(40),
    },
  ] as [string, string, object],
  ["GET", "/api/reports/orders"],
  ["GET", "/api/reports/orders.csv"],
  ["POST", "/api/reports/orders/send", { actionId: randomUUID(), expectedRecordsVersion: 1 }],
];

describe("who may do this", () => {
  test.each(ENDPOINTS)("%s %s is only for real owners", async (method, path, body) => {
    const asked = async (send: Send, status: number) => {
      expect((await send(method, path, body)).status).toBe(status);
      expect(fake.requests).toEqual([]);
    };
    await asked(sender({}), 401);
    await asked(await signIn(realBaker), 403);
    // These accounts need no password, so their owner could be anybody.
    await asked(sender({ cookie: (await server.signIn("owner")).cookie }), 403);
    // An owner who has become a baker since signing in.
    const owner = await signIn();
    for (const session of identity.sessions.keys()) {
      identity.sessions.set(session, { ...realOwner, role: "baker" });
    }
    await asked(owner, 403);
  });

  test("the permission is only offered to them", async () => {
    const permissions = async (send: Send) =>
      ((await send("GET", "/api/me")).body as { permissions: string[] }).permissions;
    expect(await permissions(await signIn())).toContain("orders.exchange");
    expect(await permissions(await signIn(realBaker))).not.toContain("orders.exchange");
    const demo = sender({ cookie: (await server.signIn("owner")).cookie });
    expect(await permissions(demo)).not.toContain("orders.exchange");
  });

  test("without a connected service, nothing of it exists", async () => {
    await server.stop();
    server = await startServer({ identity });
    const owner = await signIn();
    for (const [method, path, body] of ENDPOINTS) {
      expect((await owner(method, path, body)).status, path).toBe(404);
    }
    expect(JSON.stringify((await owner("GET", "/api/me")).body)).not.toContain("exchange");
  });

  test("a visitor of the demonstration finds none of it, not even beside a real session", async () => {
    const registry = openOperations(":memory:");
    const visitors = visitorDemos({
      ...{ registry, directory: null, mostAtOnce: 1 },
      open: (db, tenantId) =>
        workspaceApi({
          ...{ db, tenantId },
          agent: { interpret: interpretPhrases, hasModel: false, dailyLimit: 5 },
        }),
    });
    await server.stop();
    server = await startServer({
      identity,
      files: filesOf(),
      visitors,
      db: openDatabase(":memory:"),
    });
    const started = await fetch(`${server.url}/api/demo/start`, { method: "POST" });
    identity.next = realOwner;
    const visitor = sender({ cookie: cookieOf(started), [DEMO_ROLE_HEADER]: "owner" });
    for (const [method, path, body] of ENDPOINTS) {
      expect((await visitor(method, path, body)).status, path).toBe(404);
    }
    expect(JSON.stringify((await visitor("GET", "/api/me")).body)).not.toContain("exchange");
    expect(fake.requests).toEqual([]);
    visitors.close();
    registry.close();
  });
});

test("input that is not valid never reaches Box", async () => {
  const owner = await signIn();
  for (const fileId of ["../users/me", "1/content", "", "a b", 7, null]) {
    expect((await owner("POST", "/api/imports/orders/preview", { fileId })).status).toBe(400);
  }
  expect((await confirm(owner, { fileId: "100" })).status).toBe(400);
  expect(fake.requests).toEqual([]);
});

test("failures of Box reach the person in a safe form, and no name reaches the log", async () => {
  const owner = await signIn();
  const id = fake.put("Mona's orders.csv", `${HEADER}\n42,Mona,x,18:00\n`);
  await preview(owner, id);
  for (const [status, expected] of [
    [403, [503, "PROVIDER_FORBIDDEN"]],
    [429, [429, "RATE_LIMITED"]],
    [500, [503, "PROVIDER_UNAVAILABLE"]],
  ] as const) {
    fake.state.failure = { status };
    const answer = await owner("POST", "/api/imports/orders/preview", { fileId: id });
    expect(code(answer)).toEqual(expected);
    expect(JSON.stringify(answer.body)).not.toContain("secret");
  }
  expect(log.mock.calls.flat()).toEqual(
    [403, 429, 500].map((status) => `Box failed: status ${status}`),
  );
});
