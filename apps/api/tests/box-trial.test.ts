import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { openDatabase, type Database } from "../src/infrastructure/database.js";
import { box } from "../src/integrations/box/box.js";
import { ORDERS_FOLDER, REPORTS_FOLDER, startFakeBox, type FakeBox } from "./fake-box.js";
import { EXAMPLE_FILES, readExample, tryOrderExchange } from "./live/box-trial.js";

/*
 * The trial that is meant for the real Box, with the stand-in. This shows that the example files do what the instructions say, and
 * that the trial notices when something is wrong. It does not show that the real Box works.
 */
let fake: FakeBox;
let db: Database;
let said: string[];
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  fake = await startFakeBox();
  for (const name of EXAMPLE_FILES) fake.put(name, await readExample(name));
  db = openDatabase(":memory:");
  said = [];
});
afterEach(() => {
  db.close();
  fake.stop();
  vi.restoreAllMocks();
});

const store = (ordersFolder: string, sends: boolean) =>
  box({
    ...{ baseUrl: fake.baseUrl, ordersFolder },
    ...(sends && { uploadUrl: fake.uploadUrl, reportsFolder: REPORTS_FOLDER }),
    isDownloadAddress: (url) => url.origin === fake.baseUrl,
  });
const run = (sends = true) =>
  tryOrderExchange({
    ...{ db, tenantId: "org_bakery", files: store(ORDERS_FOLDER, sends) },
    reports: sends ? store(REPORTS_FOLDER, false) : undefined,
    say: (line) => said.push(line),
  });

test("the example files go the whole way, and nothing that is said names a customer", async () => {
  expect(await run(), said.join("\n")).toBe(true);
  expect(said).toHaveLength(13);
  expect(said.every((line) => line.startsWith("Works: "))).toBe(true);
  expect(said.join()).not.toMatch(/Mona|عمر|Lina|Dina|Salma|127\.0\.0\.1/);
});

test("without a way to send reports, it says that this was not tried", async () => {
  expect(await run(false), said.join("\n")).toBe(true);
  expect(said.at(-1)).toMatch(/^Not tried: sending the report/);
});

test.each<[string, () => void, RegExp]>([
  ["a missing file", () => removeFile("orders-next.csv"), /orders-next\.csv is missing/],
  [
    "a file that a spreadsheet has saved again",
    () => void fake.put("orders.csv", "order_id;customer\n1;Mona\n"),
    /orders\.csv in Box is another file/,
  ],
  ["a damaged download", () => (fake.state.corrupts = true), /PROVIDER_UNAVAILABLE/],
  ["no access", () => (fake.state.failure = { status: 403 }), /503 PROVIDER_FORBIDDEN/],
])("it fails with %s", async (_, spoil, reason) => {
  spoil();
  expect(await run()).toBe(false);
  expect(said.at(-1)).toMatch(/^FAILS: /);
  expect(said.at(-1)).toMatch(reason);
});

test("it fails if a new import could change an order that is there", async () => {
  // As a mistake in the import would.
  db.exec(`CREATE TRIGGER mistake AFTER INSERT ON orders WHEN NEW.customer = 'Salma'
    BEGIN UPDATE orders SET completed = 0 WHERE customer = 'عمر'; END`);
  expect(await run()).toBe(false);
  expect(said.at(-1)).toBe("FAILS: An order that was there has changed");
});

function removeFile(name: string) {
  for (const [id, file] of fake.files) if (file.name === name) fake.files.delete(id);
}
