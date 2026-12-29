import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect } from "node:util";
import type { DiscoveryResponse } from "@myside/contracts";
import express, { type RequestHandler } from "express";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";
import { openDatabase, transaction, type Database } from "../src/infrastructure/database.js";
import { openOperations } from "../src/infrastructure/operations.js";
import { errorHandler, HttpError } from "../src/middleware/errors.js";
import type { DatasetAnalysis } from "../src/modules/dataset-api/analysis.js";
import { engineAnalysis } from "../src/modules/dataset-api/engine-analysis.js";
import { visitorDemos } from "../src/modules/visitors/visitors.service.js";
import { fakeIdentity } from "./fake-identity.js";
import { startServer } from "./server.js";

/*
 * What went wrong is logged, and never what the error says: a parser quotes what it was reading, and a library attaches the
 * request. Everything that must stay out of the log is called "Private" here.
 */

const SAFE_500 = { error: { code: "INTERNAL_ERROR", message: "Something went wrong" } };

const logged = vi.fn<(level: string, ...what: unknown[]) => void>();
let cleanUps: (() => unknown)[] = [];
beforeEach(() => {
  logged.mockClear();
  for (const level of ["debug", "log", "info", "warn", "error", "trace"] as const) {
    vi.spyOn(console, level).mockImplementation((...what) => logged(level, ...what));
  }
});
afterEach(async () => {
  vi.useRealTimers();
  for (const cleanUp of cleanUps.reverse()) await cleanUp();
  cleanUps = [];
  vi.restoreAllMocks();
});

/** Exactly these lines and nothing else, whatever else an error would have added. */
function expectLogged(...lines: string[]) {
  const all = inspect(logged.mock.calls, { depth: null, maxStringLength: null });
  expect(all).not.toMatch(/Private/i);
  // No stack either.
  expect(all).not.toMatch(/\n\s*at |\.ts:\d/);
  expect(logged.mock.calls).toEqual(lines.map((line) => ["error", line]));
}

/** Holds something private wherever an error can. */
function leaky<T extends Error>(error: T): T {
  error.stack += "\n    at Private-Stack (file:///Private-Stack.ts:1:1)";
  return Object.assign(error, {
    cause: new AggregateError([new Error("Private-Nested")], "Private-Cause"),
    rows: [["Private-Row"]],
    request: { headers: { cookie: "Private-Cookie" }, body: "Private-Body" },
  });
}
const failure = () => leaky(new TypeError("Private-Message"));
const thrownBy = (work: () => unknown): unknown => {
  try {
    return work();
  } catch (error) {
    return error;
  }
};

const again = () => {
  throw leaky(new Error("Private-Second"));
};
/** Cannot be turned into a number or a text. */
const stubborn = { valueOf: again, toString: again, [Symbol.toPrimitive]: again };
/** Fails again when somebody reads one of its properties. */
const failingAt = (property: string, more: object = {}) =>
  Object.defineProperty(Object.assign(failure(), more), property, { get: again });
const fromSqlite = (errcode: unknown) =>
  Object.assign(failure(), { code: "ERR_SQLITE_ERROR", errcode });

/** Looking at any of these can fail as well, and then the second error must not be the one that is logged. */
const HOSTILE: [string, () => unknown, string][] = [
  ["a name that cannot be read", () => failingAt("name"), "Error"],
  ["a code that cannot be read", () => failingAt("code"), "Error"],
  [
    "a number of SQLite that cannot be read",
    () => failingAt("errcode", { code: "ERR_SQLITE_ERROR" }),
    "Error",
  ],
  ["such a number without SQLite", () => failingAt("errcode"), "TypeError"],
  ["a status that cannot be read", () => failingAt("status"), "TypeError"],
  [
    "a status that is no whole number",
    () => Object.assign(failure(), { status: 400.5 }),
    "TypeError",
  ],
  [
    "a name and a code that cannot be converted",
    () => Object.assign(failure(), { name: stubborn, code: stubborn, status: stubborn }),
    "Error",
  ],
  [
    "a number of SQLite that is a symbol",
    () => fromSqlite(Symbol("Private-Symbol")),
    "SQLite error",
  ],
  ["one that cannot be converted", () => fromSqlite(stubborn), "SQLite error"],
  ["one that is a text", () => fromSqlite("13"), "SQLite error"],
  ["one that is a list", () => fromSqlite([13]), "SQLite error"],
  ["one that is a large integer", () => fromSqlite(13n), "SQLite error"],
  ["one that is negative", () => fromSqlite(19 - 256), "SQLite error"],
  ["one with a fraction", () => fromSqlite(13.5), "SQLite error"],
  ["one that is out of range", () => fromSqlite(2 ** 32 + 13), "SQLite error"],
  ["one that is not a number", () => fromSqlite(NaN), "SQLite error"],
  [
    "a proxy that fails for everything",
    () => new Proxy(failure(), { get: again, has: again, getPrototypeOf: again }),
    "Error",
  ],
  [
    "a proxy that has ended",
    () => {
      const { proxy, revoke } = Proxy.revocable(failure(), {});
      revoke();
      return proxy;
    },
    "Error",
  ],
];

describe("the shared error handler", () => {
  /** With Express as it is on a Sprite: in a test it would log nothing itself. */
  async function serve(handler: RequestHandler) {
    const app = express().set("env", "production");
    app.use(express.json());
    app.all("/things/:id", handler);
    app.use(errorHandler);
    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    cleanUps.push(() => new Promise((resolve) => server.close(resolve)));
    const { port } = server.address() as AddressInfo;
    return (body = "{}") =>
      fetch(`http://127.0.0.1:${port}/things/Private-Id?token=Private-Query`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: "myside_session=Private-Cookie",
          authorization: "Bearer Private-Token",
        },
        body,
      });
  }
  const fromDatabase = (sql: string) =>
    thrownBy(() => {
      const db = openDatabase(":memory:");
      cleanUps.push(() => db.close());
      db.exec(sql);
    });

  test.each<[string, () => unknown, string]>([
    ["an error that holds the request", failure, "TypeError"],
    [
      "a parser that quotes a record",
      () => thrownBy(() => JSON.parse("Private-Row,1")),
      "SyntaxError",
    ],
    [
      "a contract that names a key",
      () => thrownBy(() => z.strictObject({}).parse({ "Private-Key": 1 })),
      "ZodError",
    ],
    [
      "a file with its path",
      () => thrownBy(() => readFileSync(join(tmpdir(), "Private-Directory", "Private-File"))),
      "ENOENT",
    ],
    [
      "a refusal of the database",
      () =>
        fromDatabase(`CREATE TRIGGER fail BEFORE UPDATE ON orders
          BEGIN SELECT RAISE(ABORT, 'Private-Storage'); END; UPDATE orders SET completed = 1`),
      "SQLite constraint",
    ],
    [
      "a database without room",
      () => fromDatabase("PRAGMA max_page_count = 1; CREATE TABLE Private_Table (a)"),
      "SQLite full",
    ],
    [
      "any other failure of the database",
      () => fromDatabase("SELECT * FROM Private_Table"),
      "SQLite error",
    ],
    [
      "a name and a code that say something",
      () => Object.assign(failure(), { name: "Private-Name", code: "Private-Code" }),
      "Error",
    ],
    [
      "a code that is something else",
      () => Object.assign(failure(), { name: "Error", code: { toString: () => "Private-Code" } }),
      "Error",
    ],
    [
      "a number that only looks like one of SQLite",
      () => Object.assign(failure(), { code: "ERR_SQLITE_ERROR", errcode: "Private-Number" }),
      "SQLite error",
    ],
    ["a text", () => "Private-Text", "not an error"],
    ["an object", () => ({ secret: "Private-Object" }), "not an error"],
    ...HOSTILE,
  ])("logs the kind and the place of %s", async (_name, make, kind) => {
    const error = make();
    const send = await serve(() => {
      throw error;
    });
    const response = await send();
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual(SAFE_500);
    expectLogged(`Unexpected error: ${kind} in POST /things/:id`);
  });

  test.each<[string, () => unknown, string]>([["an error", failure, "TypeError"], ...HOSTILE])(
    "cuts an answer that had begun, and Express does not log it instead: %s",
    async (_name, make, kind) => {
      const error = make();
      const send = await serve((_req, res) => {
        res.status(200).write("a part");
        throw error;
      });
      const response = await send();
      expect(response.status).toBe(200);
      await expect(response.text()).rejects.toThrow();
      expectLogged(`Unexpected error after the answer had begun: ${kind} in POST /things/:id`);
    },
  );

  test("logs nothing for what is expected, and answers as before", async () => {
    const refusal = new HttpError("RATE_LIMITED", "Too many", { retryAfterSeconds: 7 });
    const send = await serve(() => {
      throw leaky(refusal);
    });
    const refused = await send();
    expect([refused.status, refused.headers.get("retry-after")]).toEqual([429, "7"]);
    expect(await refused.json()).toEqual({ error: { code: "RATE_LIMITED", message: "Too many" } });

    const malformed = await send('{"Private-Body');
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toEqual({
      error: { code: "BAD_REQUEST", message: "The request could not be processed" },
    });
    expectLogged();
  });
});

describe("datasets", () => {
  const ID = "example-expenses";
  async function start(discover?: DatasetAnalysis["discover"]) {
    const real = engineAnalysis();
    const server = await startServer({ analysis: { ...real, ...(discover && { discover }) } });
    cleanUps.push(() => server.stop());
    return { server, owner: await server.signIn("owner") };
  }
  const LINES = {
    details: "Dataset overview failed",
    overview: "Unexpected error: KIND in GET /datasets/:id/discovery",
    suggestion: "Unexpected error: KIND in POST /datasets/query",
  };

  test.each<[string, string, () => ReturnType<typeof start>]>([
    [
      "an engine that fails",
      "TypeError",
      () =>
        start(() => {
          throw failure();
        }),
    ],
    [
      "records that cannot be read",
      "SyntaxError",
      async () => {
        const started = await start();
        // A version never changes, so only damage does this.
        started.server.db.exec(`DROP TRIGGER dataset_versions_never_change;
          UPDATE dataset_versions SET rows = 'Private-Row,1'`);
        return started;
      },
    ],
  ])(
    "%s: the page stays, and the overview and a suggestion fail safely",
    async (_n, kind, make) => {
      const usual = await start();
      const { questions } = (await usual.owner.get(`/api/datasets/${ID}/discovery`))
        .body as DiscoveryResponse;
      const { owner } = await make();
      expect((await owner.get(`/api/datasets/${ID}`)).status).toBe(200);
      expectLogged(LINES.details);

      const suggestion = { datasetId: ID, suggestionId: questions[0]?.id };
      for (const [line, ask] of [
        [LINES.overview, () => owner.get(`/api/datasets/${ID}/discovery`)],
        [LINES.suggestion, () => owner.post("/api/datasets/query", suggestion)],
      ] as const) {
        logged.mockClear();
        expect(await ask()).toMatchObject({ status: 500, body: SAFE_500 });
        expectLogged(line.replace("KIND", kind));
      }
    },
  );
});

describe("signing in", () => {
  async function start(change: Partial<ReturnType<typeof fakeIdentity>> = {}) {
    const identity = Object.assign(fakeIdentity(), change);
    const server = await startServer({ demoSignIn: false, identity });
    cleanUps.push(() => server.stop());
    const get = (path: string, cookie = "") =>
      fetch(server.url + path, { headers: { cookie }, redirect: "manual" });
    const cookieOf = (response: Response, name: string) =>
      response.headers
        .getSetCookie()
        .find((one) => one.startsWith(`${name}=`))
        ?.split(";")[0];
    /** To the provider and back. */
    const signIn = async () => {
      const begun = await get("/api/session/sign-in");
      return get(begun.headers.get("location") ?? "", cookieOf(begun, "myside_sign_in"));
    };
    return { server, identity, get, signIn, cookieOf };
  }
  const FAILED = "/data?signin=failed";

  test.each<[string, string, (started: Awaited<ReturnType<typeof start>>) => void]>([
    [
      "the provider's adapter",
      "TypeError",
      ({ identity }) => (identity.finish = () => Promise.reject(failure())),
    ],
    [
      "the database",
      "SQLite constraint",
      ({ server }) =>
        server.db.exec(`CREATE TRIGGER fail BEFORE INSERT ON sessions
          BEGIN SELECT RAISE(ABORT, 'Private-Storage'); END`),
    ],
  ])("a failure of %s leads back to the app", async (_name, kind, breakIt) => {
    const started = await start();
    breakIt(started);
    const response = await started.signIn();
    expect([response.status, response.headers.get("location")]).toEqual([302, FAILED]);
    expect(started.cookieOf(response, "myside_session")).toBeUndefined();
    expectLogged(`Signing in failed: ${kind}`);
  });

  test.each(HOSTILE)("leads back after %s too", async (_name, make, kind) => {
    const error = make();
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- Anything can be thrown.
    const { signIn, cookieOf } = await start({ finish: () => Promise.reject(error) });
    const response = await signIn();
    expect([response.status, response.headers.get("location")]).toEqual([302, FAILED]);
    expect(cookieOf(response, "myside_session")).toBeUndefined();
    expectLogged(`Signing in failed: ${kind}`);
  });

  test("a refusal is expected, so it is not logged", async () => {
    for (const [code, location] of [
      ["FORBIDDEN", "/data?signin=denied"],
      ["UNAUTHENTICATED", FAILED],
      ["PROVIDER_UNAVAILABLE", FAILED],
    ] as const) {
      const refusal = leaky(new HttpError(code, "Private-Refusal"));
      const { get, signIn } = await start({ finish: () => Promise.reject(refusal) });
      const response = await signIn();
      expect([response.status, response.headers.get("location")]).toEqual([302, location]);
      const forged = await get("/api/session/callback?code=Private-Code&state=Private-State");
      expect(forged.headers.get("location")).toBe(FAILED);
    }
    expectLogged();
  });

  test("a failure before it, or while a session is checked, is a safe 500", async () => {
    const { identity, get, signIn, cookieOf } = await start();
    const signedIn = await signIn();
    expect(signedIn.headers.get("location")).toBe("/data");
    const session = cookieOf(signedIn, "myside_session");
    expect((await get("/api/me", session)).status).toBe(200);
    expectLogged();

    identity.check = () => Promise.reject(failure());
    identity.begin = () => Promise.reject(failure());
    for (const [path, line] of [
      ["/api/me", "Unexpected error: TypeError in GET /me"],
      // Nobody is known yet, so there is no route either.
      ["/api/orders", "Unexpected error: TypeError"],
      ["/api/session/sign-in", "Unexpected error: TypeError in GET /session/sign-in"],
    ] as const) {
      logged.mockClear();
      const response = await get(path, session);
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual(SAFE_500);
      expectLogged(line);
    }
  });
});

describe("what fails while cleaning up", () => {
  test("a transaction that cannot be rolled back", () => {
    const original = new Error("original");
    const work = () => {
      throw original;
    };
    const broken = {
      isTransaction: true,
      exec: (sql: string) => {
        if (sql === "ROLLBACK") throw failure();
      },
    } as unknown as Database;
    expect(thrownBy(() => transaction(broken, work))).toBe(original);
    expectLogged("Rolling back failed as well: TypeError");

    logged.mockClear();
    const db = openDatabase(":memory:");
    const closing = () => {
      db.close();
      return work();
    };
    expect(thrownBy(() => transaction(db, closing))).toBe(original);
    expectLogged("Rolling back failed as well: ERR_INVALID_STATE");
  });

  test("a demonstration that cannot be deleted, or cleared up", () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval"] });
    const directory = mkdtempSync(join(tmpdir(), "Private-Directory-"));
    const registry = openOperations(join(directory, "myside.db"));
    const demos = visitorDemos({ registry, directory, mostAtOnce: 5, open: () => () => undefined });
    cleanUps.push(() => {
      demos.close();
      registry.close();
      rmSync(directory, { recursive: true, force: true });
    });
    const { token } = demos.start(undefined);
    const file = readdirSync(directory).find((name) => /^[0-9a-f-]{36}\.db$/.test(name)) ?? "";
    // A directory in place of a file is refused on every system.
    mkdirSync(join(directory, `${file}-journal`));
    demos.end(token);
    expectLogged("A demonstration could not be deleted yet: Error");
    rmSync(join(directory, `${file}-journal`), { recursive: true });

    logged.mockClear();
    demos.start(undefined);
    registry.exec(`CREATE TRIGGER fail BEFORE DELETE ON visitor_demos
      BEGIN SELECT RAISE(ABORT, 'Private-Storage'); END`);
    // Four hours, and then the next time that it is cleared up.
    vi.advanceTimersByTime(4 * 60 * 60 * 1000);
    expectLogged("Ended demonstrations could not be cleared up: SQLite constraint");
  });
});
