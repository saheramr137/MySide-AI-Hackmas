import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type {
  ConfirmOrderImportResponse,
  Order,
  OrderFilesResponse,
  OrderImportPreview,
  OrderReport,
  SendOrderReportResponse,
} from "@myside/contracts";
import { createApp } from "../../src/app.js";
import type { Database } from "../../src/infrastructure/database.js";
import type { FileStore } from "../../src/modules/files/file-store.js";
import { readOrders, readRecordsVersion } from "../../src/modules/orders/orders.service.js";
import { fakeIdentity, realBaker, realOwner } from "../fake-identity.js";

const EXAMPLES = join(import.meta.dirname, "../../../../docs/api/box-example");
export const EXAMPLE_FILES = [
  ...["orders.csv", "orders-next.csv", "orders-conflict.csv", "orders-mistakes.csv"],
] as const;
type Example = (typeof EXAMPLE_FILES)[number];
export const readExample = (name: Example) => readFile(join(EXAMPLES, name));

export interface Trial {
  /** A copy. Orders are added to it and changed. */
  db: Database;
  tenantId: string;
  files: FileStore;
  /** The folder for reports, to read back what was sent. Without it, sending is not tried. */
  reports?: FileStore | undefined;
  say: (line: string) => void;
}
interface Answer {
  status: number;
  body: unknown;
  text: string;
}

/** What went wrong, in words that hold nothing of a file. */
class Different extends Error {}
function must(isRight: boolean, otherwise: string): asserts isRight {
  if (!isRight) throw new Different(otherwise);
}

/**
 * Takes the example files the whole way that an owner takes them: through the endpoints of the app, on a copy of its records.
 * Only the sign-in is a stand-in, because WorkOS sends people to the running app and not to a trial. Each step needs the ones
 * before it, so the first failure ends the trial. Returns whether everything worked. A step that was not tried is said.
 */
export async function tryOrderExchange(trial: Trial): Promise<boolean> {
  const { db, tenantId, files, reports, say } = trial;
  const identity = fakeIdentity();
  const server = createApp({ db, demoSignIn: false, identity, tenantId, files }).listen(
    ...([0, "127.0.0.1"] as const),
  );
  await new Promise((resolve) => server.once("listening", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function signIn(person: typeof realOwner) {
    identity.next = person;
    const begun = await fetch(`${url}/api/session/sign-in`, { redirect: "manual" });
    const back = await fetch(url + (begun.headers.get("location") ?? ""), {
      ...{ redirect: "manual", headers: { cookie: cookieOf(begun) } },
    });
    const cookie = cookieOf(back);
    return async (method: string, path: string, body?: unknown): Promise<Answer> => {
      const response = await fetch(url + path, {
        method,
        headers: { cookie, "content-type": "application/json" },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
      const text = await response.text();
      const isJson = response.headers.get("content-type")?.includes("json");
      return { status: response.status, text, body: isJson ? JSON.parse(text) : null };
    };
  }

  const records = () => [readOrders(db), readRecordsVersion(db)] as const;
  const step = async (what: string, work: () => Promise<string>) => {
    say(`Works: ${what}. ${await work()}`);
  };
  /** Does something that must leave the records exactly as they are. */
  const unchanged = async (work: () => Promise<void>) => {
    const before = records();
    await work();
    must(isDeepStrictEqual(records(), before), "The records have changed");
  };

  try {
    const owner = await signIn(realOwner);
    const good = async <T>(method: string, path: string, body?: unknown) => {
      const answer = await owner(method, path, body);
      must(answer.status === 200, `The app answered ${codeOf(answer)}`);
      return answer.body as T;
    };
    const ids = new Map<string, string>();
    const preview = async (name: Example) =>
      good<OrderImportPreview>("POST", "/api/imports/orders/preview", { fileId: ids.get(name) });
    const confirm = (request: object) => owner("POST", "/api/imports/orders/confirm", request);
    const confirmed = (request: object) =>
      good<ConfirmOrderImportResponse>("POST", "/api/imports/orders/confirm", request);
    const mustRefuse = async (seen: OrderImportPreview) => {
      const answer = await confirm(requestFor(seen));
      must(codeOf(answer) === "409 STALE_VERSION", `Confirming it gave ${codeOf(answer)}`);
    };

    await step("the four example files are in the folder", async () => {
      const list = await good<OrderFilesResponse>("GET", "/api/imports/orders/files");
      for (const name of EXAMPLE_FILES) {
        const id = list.files.find((file) => file.name === name)?.id;
        must(id !== undefined, `${name} is missing`);
        ids.set(name, id);
      }
      return "";
    });

    await step("downloading each one, exactly as it is in the project", async () => {
      for (const name of EXAMPLE_FILES) {
        const { bytes } = await files.read(
          ...([ids.get(name) ?? "", 1_000_000, AbortSignal.timeout(30_000)] as const),
        );
        must(
          bytes !== null && (await readExample(name)).equals(bytes),
          `${name} in Box is another file than the example. Upload it again without opening it`,
        );
      }
      return "";
    });

    const start = readOrders(db);
    const first = await preview("orders.csv");
    await step("the preview, which stores nothing", () =>
      unchanged(async () => {
        const seen = await preview("orders.csv");
        must(seen.status === "ready", `It says "${seen.status}". Use a copy without these orders`);
        must(isDeepStrictEqual(seen.orders, FIRST), "It shows other orders than the file has");
        must(
          isDeepStrictEqual(seen.ignoredColumns, ["notes"]),
          "It does not name the extra column",
        );
        must(seen.day === "2026-12-30", "It shows another day");
      }).then(() => "6 new orders"),
    );

    await step("a file with mistakes is refused, with each line and reason", () =>
      unchanged(async () => {
        const seen = await preview("orders-mistakes.csv");
        must(seen.status === "invalid", `It says "${seen.status}"`);
        must(isDeepStrictEqual(seen.problems, MISTAKES), "It lists other problems");
        await mustRefuse(seen);
      }).then(() => "4 problems, nothing stored"),
    );

    const request = requestFor(first);
    await step("a failure in the middle of storing leaves nothing behind", () =>
      unchanged(async () => {
        // The trouble comes with the last of the orders, when the others have been written.
        db.exec(`CREATE TRIGGER trial_fails BEFORE INSERT ON orders WHEN NEW.customer = 'Dina'
          BEGIN SELECT RAISE(ABORT, 'made up'); END`);
        try {
          const { status } = await confirm(request);
          must(status === 500, `The app answered ${status}`);
        } finally {
          db.exec("DROP TRIGGER trial_fails");
        }
      }).then(() => "0 of 6 stored"),
    );

    await step("the import, all at once", async () => {
      const { added, known } = await confirmed(request);
      must(added === 6 && known === 0, `It added ${added} and knew ${known}`);
      const now = readOrders(db);
      must(isDeepStrictEqual(now.slice(0, start.length), start), "An earlier order has changed");
      const stored = now.slice(start.length).map(withoutId);
      const wanted = FIRST.map(({ customer, quantity, pickupTime }) => ({
        ...{ customer, quantity, completed: 0, pickupTime },
      }));
      must(isDeepStrictEqual(stored, wanted), "Other orders were stored than the file has");
      return "6 orders, and the earlier ones are as they were";
    });

    await step("duplicates add nothing", () =>
      unchanged(async () => {
        must((await confirmed(request)).added === 6, "A repeated request got another answer");
        const again = await confirmed(requestFor(await preview("orders.csv")));
        must(again.added === 0 && again.known === 6, "The same file added orders again");
      }).then(() => "Neither the same request nor the same file"),
    );

    await step(
      "the next file adds what is new, and keeps what is completed and what it leaves out",
      async () => {
        // As if four of Omar's units had been completed since.
        db.exec("UPDATE orders SET completed = 4 WHERE customer = 'عمر' AND quantity = 12");
        const before = readOrders(db);
        const seen = await preview("orders-next.csv");
        must(seen.status === "ready", `It says "${seen.status}"`);
        must(seen.known === 2 && seen.repeated === 1, "It counts the duplicates wrongly");
        must((await confirmed(requestFor(seen))).added === 1, "It did not add exactly one order");
        const now = readOrders(db);
        must(isDeepStrictEqual(now.slice(0, -1), before), "An order that was there has changed");
        must(now.at(-1)?.customer === "Salma", "It added another order");
        return "1 new, 2 known, 1 line twice, 4 completed units kept";
      },
    );

    await step("a conflict refuses the whole file, and shows both values", () =>
      unchanged(async () => {
        const seen = await preview("orders-conflict.csv");
        must(seen.status === "conflict", `It says "${seen.status}"`);
        must(isDeepStrictEqual(seen.conflicts, CONFLICTS), "It lists other conflicts");
        await mustRefuse(seen);
      }).then(() => "2 conflicts, and the new order beside them was not stored"),
    );

    await step("the reset of the examples is refused", () =>
      unchanged(async () => {
        const answer = await owner("POST", "/api/demo/reset", { actionId: randomUUID() });
        must(codeOf(answer) === "409 RECORDS_PROTECTED", `The app answered ${codeOf(answer)}`);
      }).then(() => ""),
    );

    await step("a team operator has no access", async () => {
      const baker = await signIn(realBaker);
      for (const path of ["/api/imports/orders/files", "/api/reports/orders"]) {
        const answer = await baker("GET", path);
        must(codeOf(answer) === "403 FORBIDDEN", `The app answered ${codeOf(answer)}`);
      }
      return "";
    });

    const { recordsVersion, rows } = await good<OrderReport>("GET", "/api/reports/orders");
    const { text: report } = await owner("GET", "/api/reports/orders.csv");
    await step("the report to download", () => {
      must(rows.length === readOrders(db).length, "It does not have every order");
      const omar = rows.find(({ number }) => number === "1043");
      must(omar?.completed === 4 && omar.left === 8, "It counts what is completed wrongly");
      // Every example fits on one line, so there is one for each order and one with the names of the columns.
      must(report.trim().split(/\r?\n/).length >= rows.length + 1, "The file is not complete");
      return Promise.resolve(`${rows.length} orders`);
    });

    if (!files.send || !reports) {
      say(
        "Not tried: sending the report to Box. It is not configured, so it can only be downloaded.",
      );
      return true;
    }
    await step("sending the report, once for each request, and reading it back", async () => {
      const send = { actionId: randomUUID(), expectedRecordsVersion: recordsVersion };
      const { fileName } = await good<SendOrderReportResponse>(
        ...(["POST", "/api/reports/orders/send", send] as const),
      );
      await good("POST", "/api/reports/orders/send", send);
      const signal = AbortSignal.timeout(30_000);
      const sent = (await reports.list(signal)).files.filter(({ name }) => name === fileName);
      must(sent.length === 1, `It is there ${sent.length} times`);
      const { bytes } = await reports.read(sent[0]?.id ?? "", 1_000_000, signal);
      // `text()` leaves out the mark at the start of the file, and so does this.
      must(bytes !== null && new TextDecoder().decode(bytes) === report, "It has other content");
      return "The same content as the download";
    });
    return true;
  } catch (error) {
    // Anything unexpected is only named, because its text could hold a name or an address.
    const why = error instanceof Different ? error.message : codeOfError(error);
    say(`FAILS: ${why}`);
    return false;
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

const FIRST = [
  { number: "1042", customer: "Mona", quantity: 4, pickupTime: "18:00" },
  { number: "1043", customer: "عمر", quantity: 12, pickupTime: "18:30" },
  { number: "1044", customer: "Lina", quantity: 2, pickupTime: "18:45" },
  { number: "1045", customer: "ياسمين", quantity: 7, pickupTime: "19:00" },
  { number: "1046", customer: "Karim, office", quantity: 20, pickupTime: "19:15" },
  { number: "0047", customer: "Dina", quantity: 1, pickupTime: "20:15" },
];
const MISTAKES = [
  { line: 3, column: "order_id", reason: "empty" },
  { line: 4, column: "quantity", reason: "not_a_whole_number" },
  { line: 5, column: "pickup_time", reason: "not_a_time" },
  { line: 6, column: "pickup_date", reason: "different_day" },
];
const CONFLICTS = [
  { number: "1043", line: 4, against: "orders", field: "quantity", current: 12, incoming: 15 },
  {
    ...{ number: "1044", line: 5, against: "orders" },
    ...{ field: "pickupTime", current: "18:45", incoming: "20:00" },
  },
];

const withoutId = ({ customer, quantity, completed, pickupTime }: Order) => ({
  ...{ customer, quantity, completed, pickupTime },
});
const requestFor = ({ file }: OrderImportPreview) => ({
  ...{ actionId: randomUUID(), fileId: file.id, version: file.version, checksum: file.checksum },
});
const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => !pair?.endsWith("="))
    .join("; ");
const codeOf = ({ status, body }: Answer) =>
  [status, (body as { error?: { code: string } } | null)?.error?.code].filter(Boolean).join(" ");
const codeOfError = (error: unknown) =>
  error instanceof Error && "code" in error && typeof error.code === "string"
    ? error.code
    : "Unexpected error";
