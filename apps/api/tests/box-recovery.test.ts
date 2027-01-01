import { randomUUID } from "node:crypto";
import type { OrderImportPreview, OrderReport } from "@myside/contracts";
import { exampleOrders } from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";
import { box } from "../src/integrations/box/box.js";
import { readOrders, readRecordsVersion } from "../src/modules/orders/orders.service.js";
import { ORDERS_FOLDER, REPORTS_FOLDER, startFakeBox, type FakeBox } from "./fake-box.js";
import { fakeIdentity, realOwner, realPerson } from "./fake-identity.js";
import { startServer, type TestServer } from "./server.js";

/*
 * Files as people really save them, a connector that fails in every way that is known, and what is left afterwards: each goes the
 * whole way, from a request to the records. Box is a stand-in, so nothing here says what the real one does.
 */

const HEADER = "order_id,customer,quantity,pickup_time";
const TWO = `${HEADER}\n42,Mona,6,18:00\n43,عمر,2,18:30\n`;
const SECRETS = /Mona|عمر|secret|today|127\.0\.0\.1/;

let fake: FakeBox;
let server: TestServer;
let log: MockInstance<typeof console.error>;
let identity: ReturnType<typeof fakeIdentity>;

beforeEach(async () => {
  log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  fake = await startFakeBox();
  identity = fakeIdentity();
  const files = box({
    ...{ baseUrl: fake.baseUrl, ordersFolder: ORDERS_FOLDER, timeoutMs: 400 },
    ...{ uploadUrl: fake.uploadUrl, reportsFolder: REPORTS_FOLDER },
    isDownloadAddress: (url) => url.origin === fake.baseUrl,
  });
  server = await startServer({ identity, files, tenantId: "org_of_the_team" });
});
afterEach(async () => {
  await server.stop();
  fake.stop();
  vi.restoreAllMocks();
});

const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => !pair?.endsWith("="))
    .join("; ");

async function signIn(person = realOwner) {
  identity.next = person;
  const begun = await fetch(`${server.url}/api/session/sign-in`, { redirect: "manual" });
  const back = await fetch(server.url + (begun.headers.get("location") ?? ""), {
    ...{ redirect: "manual", headers: { cookie: cookieOf(begun) } },
  });
  const cookie = cookieOf(back);
  return async (method: "GET" | "POST", path: string, body?: object) => {
    const response = await fetch(`${server.url}/api${path}`, {
      method,
      headers: { cookie, "content-type": "application/json" },
      ...(body && { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    const isJson = response.headers.get("content-type")?.includes("json");
    return { status: response.status, text, body: (isJson ? JSON.parse(text) : null) as unknown };
  };
}
type Send = Awaited<ReturnType<typeof signIn>>;
const codeOf = ({ body }: { body: unknown }) =>
  (body as { error?: { code: string } }).error?.code ?? "no error";
const preview = async (owner: Send, fileId: string) =>
  (await owner("POST", "/imports/orders/preview", { fileId })).body as OrderImportPreview;
const requestFor = ({ file }: OrderImportPreview) => ({
  ...{ actionId: randomUUID(), fileId: file.id, version: file.version, checksum: file.checksum },
});
const records = () => [readOrders(server.db), readRecordsVersion(server.db)];
const actions = () => server.db.prepare("SELECT count(*) AS n FROM actions").get()?.["n"];

describe("a file as somebody saved it", () => {
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(TWO, "utf16le")]);
  const many = Array.from({ length: 201 }, (_, i) => `${i + 1},A,1,10:00`).join("\n");

  test.each<[string, string | Buffer, string]>([
    ["nothing at all", "", "no_records"],
    ["only the names of the columns", `${HEADER}\n`, "no_records"],
    ["a workbook with another ending", Buffer.from("PK\u0003\u0004 and the rest"), "not_csv"],
    ["a picture", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]), "not_utf8"],
    ['"Unicode text" from a spreadsheet', utf16, "not_utf8"],
    [
      "Arabic in the encoding of old Windows",
      Buffer.concat([
        Buffer.from(`${HEADER}\n1,`),
        Buffer.from([0xda, 0xe3, 0xd1]),
        Buffer.from(",1,10:00\n"),
      ]),
      "not_utf8",
    ],
    ["a column less", "order_id,customer,quantity\n42,Mona,6\n", "missing_column"],
    ["the same column twice", `${HEADER},Customer\n42,Mona,6,18:00,Ali\n`, "repeated_column"],
    ["a line with a cell too many", `${HEADER}\n42,Mona, Cairo,6,18:00\n`, "uneven_row"],
    ["a quote that never ends", `${HEADER}\n42,"Mona,6,18:00\n`, "open_quote"],
    ["more lines than are allowed", `${HEADER}\n${many}\n`, "too_many_rows"],
    ["a formula in the place of a number", `${HEADER}\n42,Mona,=1+1,18:00\n`, "not_a_whole_number"],
    ["less than nothing", `${HEADER}\n42,Mona,-6,18:00\n`, "not_a_whole_number"],
    [
      "tomorrow beside today",
      `${HEADER},pickup_date\n1,A,1,10:00,2027-01-02\n2,B,1,10:00,2027-01-03\n`,
      "different_day",
    ],
  ])("%s is refused with the reason, and nothing is stored", async (_what, content, reason) => {
    const owner = await signIn();
    const before = records();
    const seen = await preview(owner, fake.put("today.csv", content));
    expect(seen.status).toBe("invalid");
    if (seen.status !== "invalid") return;
    expect(seen.problems.map((problem) => problem.reason)).toContain(reason);
    // Whoever confirms it nevertheless, without the page, gets no further.
    const confirmed = await owner("POST", "/imports/orders/confirm", requestFor(seen));
    expect([confirmed.status, codeOf(confirmed)]).toEqual([409, "STALE_VERSION"]);
    expect(records()).toEqual(before);
    expect(actions()).toBe(0);

    // The corrected file has the same name, and is taken at once.
    const again = await preview(owner, fake.put("today.csv", TWO));
    const stored = await owner("POST", "/imports/orders/confirm", requestFor(again));
    expect(stored.body).toMatchObject({ added: 2, known: 0 });
  });

  test.each([
    [
      "semicolons, and the marks of a spreadsheet",
      `\ufeff${TWO.replaceAll(",", ";").replaceAll("\n", "\r\n")}`,
    ],
    [
      "tabs, and other names for the same columns",
      TWO.replace(HEADER, "Order ID,Customer,QUANTITY,pickup-time").replaceAll(",", "\t"),
    ],
    [
      "columns in another order, and some that are not needed",
      "note,pickup_time,quantity,customer,order_id,completed\nx,18:00,6,Mona,42,5\n,18:30,2,عمر,43,2\n",
    ],
  ])("%s are understood", async (_what, content) => {
    const owner = await signIn();
    const seen = await preview(owner, fake.put("today.csv", content));
    await owner("POST", "/imports/orders/confirm", requestFor(seen));
    // What is completed is counted here alone: a file cannot say that work is done.
    expect(readOrders(server.db).slice(exampleOrders.length)).toMatchObject([
      { customer: "Mona", quantity: 6, completed: 0, pickupTime: "18:00" },
      { customer: "عمر", quantity: 2, completed: 0, pickupTime: "18:30" },
    ]);
  });
});

describe("the connector fails", () => {
  type Failure = [string, () => void, string, string?];
  const answers =
    (status: number): (() => void) =>
    () =>
      void (fake.state.failure = { status });
  const FAILURES: Failure[] = [
    ["the connection was taken away", answers(401), "PROVIDER_FORBIDDEN"],
    ["the folder is not shared any more", answers(403), "PROVIDER_FORBIDDEN"],
    // For a file, that means that it has gone.
    ["nothing is there", answers(404), "PROVIDER_FORBIDDEN", "NOT_FOUND"],
    ["too many requests", answers(429), "RATE_LIMITED"],
    ["Box has an error", answers(500), "PROVIDER_UNAVAILABLE"],
    ["the gateway finds nobody", answers(502), "PROVIDER_UNAVAILABLE"],
    ["the gateway has waited too long", answers(504), "PROVIDER_UNAVAILABLE"],
    ["nobody answers", () => void (fake.state.hangs = true), "PROVIDER_UNAVAILABLE"],
    ["a web page comes back", () => void (fake.state.breaks = "page"), "PROVIDER_UNAVAILABLE"],
    [
      "the answer ends in the middle",
      () => void (fake.state.breaks = "cut"),
      "PROVIDER_UNAVAILABLE",
    ],
  ];
  const recover = () => Object.assign(fake.state, { failure: null, hangs: false, breaks: null });

  test.each(FAILURES)(
    "%s: nothing is stored or said, and the same requests work afterwards",
    async (_what, fail, expected, ofFile = expected) => {
      const owner = await signIn();
      const id = fake.put("today.csv", TWO);
      const request = requestFor(await preview(owner, id));
      const report = { actionId: randomUUID(), expectedRecordsVersion: 1 };
      const before = records();

      fail();
      const answersOfAll = [
        [await owner("GET", "/imports/orders/files"), expected],
        [await owner("POST", "/imports/orders/preview", { fileId: id }), ofFile],
        [await owner("POST", "/imports/orders/confirm", request), ofFile],
        [await owner("POST", "/reports/orders/send", report), expected],
      ] as const;
      for (const [answer, code] of answersOfAll) {
        expect(codeOf(answer)).toBe(code);
        expect(answer.status).toBeGreaterThanOrEqual(400);
        expect(answer.text).not.toMatch(SECRETS);
      }
      expect(log.mock.calls.flat().join("\n")).not.toMatch(SECRETS);
      expect(records()).toEqual(before);
      expect(actions()).toBe(0);
      // What needs no Box goes on.
      expect((await owner("GET", "/orders")).status).toBe(200);
      expect((await owner("GET", "/reports/orders.csv")).status).toBe(200);

      recover();
      const stored = await owner("POST", "/imports/orders/confirm", request);
      expect(stored.body).toMatchObject({ added: 2 });
      const sent = { ...report, expectedRecordsVersion: 2 };
      expect((await owner("POST", "/reports/orders/send", sent)).status).toBe(200);
    },
  );
});

describe("a report", () => {
  test("has neutral names, and what came from Box adds nothing when it comes back", async () => {
    const owner = await signIn();
    const seen = await preview(owner, fake.put("today.csv", TWO));
    await owner("POST", "/imports/orders/confirm", requestFor(seen));
    server.db.exec("UPDATE orders SET completed = 4 WHERE customer = 'Mona'");
    const { text } = await owner("GET", "/reports/orders.csv");
    const [header, ...lines] = text.replace("\ufeff", "").trim().split("\r\n");
    expect(header).toBe("order_id,customer,quantity,completed,left,pickup_time");

    const imported = lines.filter((line) => /^4[23],/.test(line));
    const back = await preview(owner, fake.put("report.csv", [header, ...imported].join("\n")));
    expect(back).toMatchObject({
      ...{ status: "ready", orders: [], known: 2, ignoredColumns: ["completed", "left"] },
    });
    const before = records();
    await owner("POST", "/imports/orders/confirm", requestFor(back));
    expect(records()).toEqual(before);
  });
});

describe("a personal account", () => {
  const PLACES: ["GET" | "POST", string, object?][] = [
    ["GET", "/imports/orders/files"],
    ["POST", "/imports/orders/preview", { fileId: "100" }],
    [
      ...(["POST", "/imports/orders/confirm"] as const),
      { ...{ actionId: randomUUID(), fileId: "100", version: "1" }, checksum: "0".repeat(40) },
    ],
    ["GET", "/reports/orders"],
    ["GET", "/reports/orders.csv"],
    ["POST", "/reports/orders/send", { actionId: randomUUID(), expectedRecordsVersion: 2 }],
  ];

  test("reaches neither Box nor what came from there, also beside an owner who uses it", async () => {
    const owner = await signIn();
    const seen = await preview(owner, fake.put("today.csv", TWO));
    await owner("POST", "/imports/orders/confirm", requestFor(seen));
    const { rows } = (await owner("GET", "/reports/orders")).body as OrderReport;
    expect(rows).toHaveLength(exampleOrders.length + 2);

    const person = await signIn(realPerson);
    const asked = fake.requests.length;
    const before = [records(), actions()];
    for (const [method, path, body] of PLACES) {
      const answer = await person(method, path, body);
      expect([path, answer.status, codeOf(answer)]).toEqual([path, 403, "FORBIDDEN"]);
      expect(answer.text).not.toMatch(SECRETS);
    }
    for (const path of ["/orders", "/tasks"]) {
      expect((await person("GET", path)).status, path).toBe(403);
    }
    expect((await person("GET", "/datasets")).text).not.toMatch(SECRETS);
    expect(
      ((await person("GET", "/me")).body as { permissions: string[] }).permissions,
    ).not.toContain("orders.exchange");
    expect(fake.requests).toHaveLength(asked);
    expect([records(), actions()]).toEqual(before);
  });
});
