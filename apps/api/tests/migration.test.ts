import { fork } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { inspect } from "node:util";
import type {
  DatasetListResponse,
  DatasetQueryResponse,
  DiscoveryResponse,
  MeResponse,
} from "@myside/contracts";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { makeBackup } from "../deploy/backup.js";
import { openDatabase, transaction, type Database } from "../src/infrastructure/database.js";
import { prepareSchema, SCHEMA_VERSION } from "../src/infrastructure/schema.js";
import { engineAnalysis } from "../src/modules/dataset-api/engine-analysis.js";
import { fakeIdentity, realBaker, realOwner, realPerson } from "./fake-identity.js";
import {
  CONFIRMED,
  cookieOf,
  createOldDatabase,
  createTables,
  numberOf,
  OLD_VERSIONS,
  PEOPLE,
  statementsOf,
  TENANT,
  type OldVersion,
} from "./old-databases.js";
import { startServer, type Client, type TestServer } from "./server.js";

/*
 * Every file that an earlier version could have left becomes the same database, with everything that was in it. A file that is
 * something else, or an upgrade that fails, stays exactly as it was. All files are made here, with made-up records.
 */

let dir: string;
let path: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "myside-migration-"));
  path = join(dir, "test.db");
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

type Row = Record<string, unknown>;
const rows = (db: Database, sql: string) => db.prepare(sql).all() as Row[];
const value = (db: Database, sql: string) => Object.values(db.prepare(sql).get() ?? {})[0];
const tablesOf = (db: Database) =>
  rows(db, "SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").map(({ name }) =>
    String(name),
  );
/** Everything that is stored, table by table, in the order in which it is stored. */
const contentsOf = (db: Database) =>
  Object.fromEntries(
    tablesOf(db).map((table) => [table, rows(db, `SELECT * FROM ${table} ORDER BY rowid`)]),
  );
/** Looks at a file without the application. */
function look<T>(work: (db: Database) => T, file = path): T {
  const db = new DatabaseSync(file, { enableForeignKeyConstraints: false });
  try {
    return work(db);
  } finally {
    db.close();
  }
}
const versionOf = (db: Database) => value(db, "PRAGMA user_version");
const bytes = () => createHash("sha256").update(readFileSync(path)).digest("hex");

/**
 * What a database consists of, asked from SQLite in every way that it can be asked, and not only compared as text: columns with
 * defaults, keys, references, indexes, triggers and the wording of each check.
 */
function structureOf(db: Database) {
  const about = (pragma: string, name: string) => rows(db, `PRAGMA ${pragma}("${name}")`);
  return rows(db, "SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY type, name").map(
    ({ type, name, tbl_name, sql }) => ({
      ...{ type, name, tbl_name },
      // An upgraded table has its name in quotes, and nobody promised where the spaces are.
      sql: String(sql).replaceAll('"', "").replace(/\s+/g, ""),
      ...(type === "table" && {
        columns: about("table_xinfo", String(name)),
        references: about("foreign_key_list", String(name)),
        indexes: about("index_list", String(name))
          .map(({ name, unique, origin, partial }) => ({
            ...{ name, unique, origin, partial },
            columns: about("index_xinfo", String(name)),
          }))
          .sort((a, b) => String(a.name).localeCompare(String(b.name))),
        options: rows(
          db,
          `SELECT wr, strict FROM pragma_table_list WHERE name = '${String(name)}'`,
        ),
      }),
    }),
  );
}
const newDatabase = () => {
  const db = openDatabase(":memory:");
  try {
    return structureOf(db);
  } finally {
    db.close();
  }
};

/** Is told each statement that is about to run in a transaction on the file. It can throw, or have the statement left out. */
function beforeEachStatement(look: (statement: string) => unknown): void {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- It is called with the database that it belongs to.
  const exec = DatabaseSync.prototype.exec;
  vi.spyOn(DatabaseSync.prototype, "exec").mockImplementation(function (this: DatabaseSync, sql) {
    if (this.location() === null || !this.isTransaction || sql === "ROLLBACK") {
      return exec.call(this, sql);
    }
    for (const statement of statementsOf(sql)) {
      if (look(statement) !== "leave out") exec.call(this, statement);
    }
  });
}

describe("a file of #48, whose version 7 had no kept views", () => {
  let server: TestServer;
  let identity: ReturnType<typeof fakeIdentity>;
  let owner: Client;
  beforeEach(async () => {
    createOldDatabase(path, "7 of #48");
    identity = fakeIdentity();
    identity.sessions.set(`sealed-${realOwner.id}`, realOwner);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    server = await startServer({
      ...{ db: openDatabase(path), identity, tenantId: TENANT, analysis: engineAnalysis() },
    });
    owner = server.withCookie(cookieOf(realOwner.id));
  });
  afterEach(async () => {
    await server.stop();
    server.db.close();
  });
  const first = async (datasetId: string, conversationId?: string) => {
    const { questions } = (await owner.get(`/api/datasets/${datasetId}/discovery`))
      .body as DiscoveryResponse;
    const suggestionId = questions[0]?.id;
    return owner.post("/api/datasets/query", { datasetId, suggestionId, conversationId });
  };

  test("lets an answer be kept, opened and listed", async () => {
    expect((await owner.get("/api/saved-views")).body).toEqual({ views: [] });
    const { conversationId, answerId } = (await first("lessons")).body as Extract<
      DatasetQueryResponse,
      { kind: "answer" }
    >;
    const kept = await owner.post("/api/saved-views", {
      ...{ actionId: randomUUID(), conversationId, answerId, title: "Kept", display: "auto" },
    });
    expect(kept.status).toBe(200);
    expect((await owner.get("/api/saved-views")).body).toMatchObject({
      views: [{ title: "Kept" }],
    });
  });

  test("lets a conversation go on that was begun before", async () => {
    const conversationId = `chat-${realOwner.id}`;
    const { status, body } = await first("lessons", conversationId);
    expect([status, body]).toMatchObject([200, { kind: "answer", conversationId }]);
  });

  describe("and an import that was confirmed before", () => {
    const { importId, request } = CONFIRMED;
    const again = (body: object = request) =>
      owner.post(`/api/datasets/imports/${importId}/confirm`, body);
    const signedInAs = (role: "owner" | "baker" | "personal") =>
      identity.sessions.set(`sealed-${realOwner.id}`, { ...realOwner, role });
    /** What a repeated request must never add to. */
    const stored = () =>
      ["datasets", "dataset_versions", "dataset_imports", "actions"].map((table) =>
        rows(server.db, `SELECT * FROM ${table}`),
      );

    test("gives a repeated request the first answer, with what the list says about whose it is", async () => {
      const before = stored();
      const { datasets } = (await owner.get("/api/datasets")).body as DatasetListResponse;
      const listed = datasets.find(({ id }) => id === "lessons");
      // #48 gave it to all owners, and did not say who had brought it in. So nobody is told that it is theirs.
      expect(listed).toMatchObject({ version: 2, mine: false, shared: true });
      for (let time = 0; time < 2; time++) {
        expect(await again()).toMatchObject({ status: 200, body: { ...listed, version: 1 } });
      }
      expect(stored()).toEqual(before);
    });

    test("tells nothing to a person who cannot open it any more", async () => {
      const before = stored();
      signedInAs("personal");
      const missing = await owner.get("/api/datasets/nothing");
      expect(await again()).toMatchObject({ status: 404, body: missing.body as object });
      signedInAs("baker");
      expect((await again()).status).toBe(403);
      expect(stored()).toEqual(before);
    });

    test("is not found if the dataset is gone, and is not made again", async () => {
      server.db.exec("DELETE FROM datasets WHERE id = 'lessons'");
      const before = stored();
      expect((await again()).status).toBe(404);
      expect(stored()).toEqual(before);
    });

    test("is still the only thing that its action can be used for", async () => {
      expect(await again({ ...request, title: "Something else" })).toMatchObject({
        ...{ status: 409, body: { error: { code: "ACTION_ID_REUSED" } } },
      });
    });
  });
});

describe("an upgrade", () => {
  /** With files that were once version 0, which spell three names in another way. */
  const FILES = OLD_VERSIONS.flatMap((version): [OldVersion, boolean][] =>
    version === 0
      ? [[0, false]]
      : [
          [version, false],
          [version, true],
        ],
  );

  test.each(FILES)(
    "from version %s (once 0: %s) gives the same database as a new one",
    (version, wasOlder) => {
      createOldDatabase(path, version, wasOlder);
      const db = openDatabase(path);
      expect(structureOf(db)).toEqual(newDatabase());
      expect(versionOf(db)).toBe(SCHEMA_VERSION);
      expect(rows(db, "PRAGMA foreign_key_check")).toEqual([]);
      expect(rows(db, "PRAGMA integrity_check")).toEqual([{ integrity_check: "ok" }]);
      expect(value(db, "PRAGMA foreign_keys")).toBe(1);
      db.close();
    },
  );

  test.each(FILES)("from version %s (once 0: %s) keeps every record", (version, wasOlder) => {
    createOldDatabase(path, version, wasOlder);
    const before = look(contentsOf);
    // So that nothing is compared with nothing.
    for (const [table, stored] of Object.entries(before)) {
      expect(stored.length, table).toBeGreaterThan(0);
    }
    const db = openDatabase(path);
    const after = contentsOf(db);
    const expected = structuredClone(before);
    if (version === "7 of #48") {
      expected.dataset_conversations = (before.dataset_conversations ?? []).map((row) => ({
        ...row,
        state: JSON.stringify({ ...(JSON.parse(String(row.state)) as Row), answers: [] }),
      }));
    }
    expect(Object.fromEntries(Object.keys(before).map((table) => [table, after[table]]))).toEqual(
      expected,
    );
    // What is new is empty.
    const added = Object.keys(after).filter((table) => !(table in before));
    expect(added.filter((table) => after[table]?.length)).toEqual([]);
    // The next position is the one after the last, also if that one has been deleted.
    if (numberOf(version) >= 5) {
      db.exec("DELETE FROM view_decisions WHERE position = 45");
      db.exec(`INSERT INTO view_decisions VALUES (NULL, 'user-owner', 'tasks', '{}')`);
      expect(value(db, "SELECT max(position) FROM view_decisions")).toBe(46);
    }
    // Deleting a person still takes everything of theirs along, so all references lead to the new table.
    db.prepare("DELETE FROM users WHERE id = ?").run(PEOPLE.owner.id);
    const left = Object.entries(contentsOf(db)).filter(([, stored]) =>
      stored.some((row) => row.user_id === PEOPLE.owner.id),
    );
    expect(left).toEqual([]);
    expect(() => db.exec("INSERT INTO sessions VALUES ('x', 'nobody', 1)")).toThrow(/FOREIGN KEY/);
    db.close();
  });

  test("happens once: starting again writes nothing", () => {
    createOldDatabase(path, "7 joined");
    openDatabase(path).close();
    const before = [bytes(), look((db) => value(db, "PRAGMA schema_version"))];
    for (let start = 0; start < 3; start++) openDatabase(path).close();
    expect([bytes(), look((db) => value(db, "PRAGMA schema_version"))]).toEqual(before);
  });

  test("reads the whole file only when it changes it, and not at every start", () => {
    createOldDatabase(path, 6);
    const prepare = vi.spyOn(DatabaseSync.prototype, "prepare");
    const checks = () =>
      prepare.mock.calls.filter(([sql]) => /integrity_check|foreign_key_check/.test(sql));
    openDatabase(path).close();
    expect(checks()).toHaveLength(4);
    prepare.mockClear();
    openDatabase(path).close();
    expect(checks()).toEqual([]);
  });

  test.each(["7 of #48", 6] as const)(
    "of version %s by servers that start together: all succeed, and nothing is done twice",
    async (version) => {
      createOldDatabase(path, version);
      const before = look(contentsOf);
      const helper = join(import.meta.dirname, "open-database.ts");
      const servers = Array.from({ length: 6 }, () =>
        fork(helper, { execArgv: ["--disable-warning=ExperimentalWarning", "--import", "tsx"] }),
      );
      await Promise.all(servers.map((server) => once(server, "message")));
      const results = servers.map((server) => once(server, "message"));
      for (const server of servers) server.send({ path, at: Date.now() + 100 });
      expect((await Promise.all(results)).map(([result]) => result as string)).toEqual(
        servers.map(() => "opened"),
      );
      const db = openDatabase(path);
      expect(structureOf(db)).toEqual(newDatabase());
      expect(contentsOf(db)).toMatchObject({ users: before.users, views: before.views });
      db.close();
    },
    20_000,
  );

  test("needs references to be off, because replacing a table would delete what refers to it", () => {
    createOldDatabase(path, 6);
    const before = look(contentsOf);
    look((db) => {
      db.exec("PRAGMA foreign_keys = ON");
      expect(() => transaction(db, () => prepareSchema(db))).toThrow(/foreign keys/i);
    });
    expect(look(contentsOf)).toEqual(before);
  });
});

describe("the role of a person", () => {
  const roleOf = (db: Database, id: string) =>
    value(db, `SELECT role FROM users WHERE id = '${id}'`);
  let server: TestServer | undefined;
  let identity: ReturnType<typeof fakeIdentity>;
  afterEach(async () => {
    await server?.stop();
    server?.db.close();
    server = undefined;
  });
  async function start() {
    identity = fakeIdentity();
    server = await startServer({ db: openDatabase(path), identity, tenantId: TENANT });
    return server;
  }
  /** To the stand-in for WorkOS and back, as a browser would. */
  async function signIn({ url, withCookie }: TestServer, person = realPerson): Promise<Client> {
    const cookiesOf = (response: Response) =>
      response.headers
        .getSetCookie()
        .map((line) => line.split(";")[0])
        .filter((pair) => !pair?.endsWith("="))
        .join("; ");
    identity.next = person;
    const begun = await fetch(`${url}/api/session/sign-in`, { redirect: "manual" });
    const back = await fetch(url + (begun.headers.get("location") ?? ""), {
      ...{ redirect: "manual", headers: { cookie: cookiesOf(begun) } },
    });
    return withCookie(cookiesOf(back));
  }

  test("can be any of the three, and nothing else", () => {
    createOldDatabase(path, 6);
    const db = openDatabase(path);
    for (const role of ["owner", "baker", "personal"]) {
      db.prepare("INSERT INTO users VALUES (?, 'Somebody', ?)").run(`new-${role}`, role);
    }
    for (const role of ["admin", "Personal", "", "member"]) {
      const add = () => db.prepare("INSERT INTO users VALUES ('x', 'Somebody', ?)").run(role);
      expect(add, role).toThrow(/CHECK/);
    }
    expect(() => db.exec("INSERT INTO users VALUES (' ', 'Somebody', 'baker')")).toThrow(/CHECK/);
    db.close();
  });

  test("is not guessed for anybody who was stored as a baker", () => {
    createOldDatabase(path, "7 joined");
    const db = openDatabase(path);
    expect(rows(db, "SELECT id, role FROM users WHERE id LIKE 'user_real%' ORDER BY id")).toEqual([
      { id: PEOPLE.baker.id, role: "baker" },
      { id: PEOPLE.owner.id, role: "owner" },
      { id: PEOPLE.personal.id, role: "baker" },
    ]);
    db.close();
  });

  test("is corrected when the person signs in, and a baker stays a baker", async () => {
    createOldDatabase(path, "7 joined");
    const running = await start();
    const { db } = running;
    const person = await signIn(running);
    expect(roleOf(db, realPerson.id)).toBe("personal");
    expect((await person.get("/api/me")).body).toMatchObject({ role: "personal" });
    // It is the same person, with what they had before.
    const { datasets } = (await person.get("/api/datasets")).body as DatasetListResponse;
    expect(datasets).toContainEqual(expect.objectContaining({ id: "own", mine: true }));
    expect(roleOf(db, realBaker.id)).toBe("baker");
    await signIn(running, realBaker);
    expect(roleOf(db, realBaker.id)).toBe("baker");
  });

  test("comes from the provider in a session from before the upgrade, whatever is stored", async () => {
    createOldDatabase(path, "7 joined");
    const running = await start();
    const { db } = running;
    identity.sessions.set(`sealed-${realPerson.id}`, realPerson);
    const person = running.withCookie(cookieOf(realPerson.id));
    for (const stored of ["baker", "personal", "owner"]) {
      db.prepare("UPDATE users SET role = ? WHERE id = ?").run(stored, realPerson.id);
      const me = (await person.get("/api/me")).body as MeResponse;
      expect([me.role, me.permissions], stored).toEqual(["personal", ["datasets.import"]]);
      expect((await person.get("/api/orders")).status, stored).toBe(403);
    }
    // And with nobody to ask, there is no access at all.
    identity.sessions.clear();
    expect((await person.get("/api/me")).status).toBe(401);
  });
});

describe("a file that is not what its version looks like", () => {
  const CASES: [string, OldVersion, string, RegExp][] = [
    ["a table is missing", 6, "DROP TABLE memories", /memories/],
    ["a table that nobody knows", 6, "CREATE TABLE Private_Things (a)", /not known/],
    ["an index is missing", 6, "DROP INDEX memory_places", /memory_places/],
    ["a rule is missing", "7 of #48", "DROP TRIGGER dataset_versions_never_change", /never_change/],
    ["a column more", 6, "ALTER TABLE orders ADD COLUMN price TEXT", /orders/],
    [
      "kept views without their references",
      "7 of #48",
      `CREATE TABLE saved_views (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, user_id TEXT NOT NULL,
        dataset_id TEXT NOT NULL, version INTEGER NOT NULL, title TEXT NOT NULL, display TEXT NOT NULL,
        view TEXT NOT NULL, created_at INTEGER NOT NULL) STRICT`,
      /saved_views/,
    ],
    [
      "the same columns with a weaker check",
      6,
      `DROP TABLE preferences; CREATE TABLE preferences (
        user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
        version INTEGER NOT NULL CHECK (version > 0), oven_capacity INTEGER, locale TEXT) STRICT`,
      /preferences/,
    ],
    ["6 that says 7", 6, "PRAGMA user_version = 7", /datasets/],
    ["7 that says 6", "7 of #48", "PRAGMA user_version = 6", /not known|datasets/],
    ["7 that says 8", "7 joined", "PRAGMA user_version = 8", /users/],
    ["7 that says nothing", "7 joined", "PRAGMA user_version = 0", /version 0/],
    [
      "what an interrupted upgrade by hand would leave",
      6,
      "ALTER TABLE users RENAME TO new_users",
      /users/,
    ],
    ["an unknown number", 6, "PRAGMA user_version = -1", /version -1/],
    ["a newer version", 6, "PRAGMA user_version = 99", /newer version/],
  ];

  test.each(CASES)("%s: refused, and not one byte is changed", (_what, version, change, reason) => {
    look((db) => {
      createTables(db, version);
      db.exec(change);
    });
    const before = bytes();
    expect(() => openDatabase(path)).toThrow(reason);
    expect(() => openDatabase(path)).toThrow(/Nothing was changed|newer version/);
    expect(bytes()).toBe(before);
  });

  test("nothing of a file that nobody knows is repeated, because its names could be private", () => {
    look((db) =>
      db.exec("CREATE TABLE Private_Things (a); CREATE INDEX Private_Index ON Private_Things (a)"),
    );
    const before = bytes();
    let said = "";
    try {
      openDatabase(path).close();
    } catch (error) {
      said = String(error);
    }
    expect(said).toMatch(/Nothing was changed/);
    expect(said).not.toMatch(/Private/);
    expect(bytes()).toBe(before);
  });

  test("a number without any table, and a current file with a part missing", () => {
    look((db) => db.exec("PRAGMA user_version = 5"));
    expect(() => openDatabase(path)).toThrow(/version 5/);
    rmSync(path);
    openDatabase(path).close();
    look((db) => db.exec("PRAGMA journal_mode = DELETE; DROP TABLE saved_views"));
    const before = bytes();
    expect(() => openDatabase(path)).toThrow(/saved_views/);
    expect(bytes()).toBe(before);
  });

  test("what SQLite keeps for itself is no difference", () => {
    createOldDatabase(path, 6);
    look((db) => db.exec("ANALYZE"));
    const db = openDatabase(path);
    expect(versionOf(db)).toBe(SCHEMA_VERSION);
    db.close();
    openDatabase(path).close();
  });
});

describe("an upgrade that fails", () => {
  const everything = () => look((db) => [versionOf(db), structureOf(db), contentsOf(db)]);

  test.each<[string, OldVersion, string, RegExp]>([
    ["a role that nobody has", 6, "UPDATE users SET role = 'admin'", /not allowed/],
    [
      "a record of somebody who is not there",
      6,
      "INSERT INTO views VALUES ('nobody', 'tasks', 1, NULL)",
      /views/,
    ],
    [
      "a value that was never allowed, in a table that stays",
      "7 of #48",
      "UPDATE preferences SET oven_capacity = 99",
      /damaged/,
    ],
    ["a blank name from version 0", 0, "UPDATE tasks SET title = ' '", /check the stored tasks/],
  ])("%s: everything stays as it was", (_what, version, change, reason) => {
    createOldDatabase(path, version);
    look((db) => db.exec(`PRAGMA ignore_check_constraints = ON; ${change}`));
    const [before, itsBytes] = [everything(), bytes()];
    expect(() => openDatabase(path)).toThrow(reason);
    expect(everything()).toEqual(before);
    expect(bytes()).toBe(itsBytes);
  });

  test.each<OldVersion>([0, 6, "7 of #48", "7 joined"])(
    "at any statement, from version %s: everything stays, and the next start succeeds",
    (version) => {
      createOldDatabase(path, version);
      const original = join(dir, "original.db");
      cpSync(path, original);
      const before = everything();
      const reached: string[] = [];
      for (let failing = 0; ; failing++) {
        for (const end of ["", "-wal", "-shm"]) rmSync(path + end, { force: true });
        cpSync(original, path);
        let count = 0;
        beforeEachStatement((statement) => {
          if (count++ !== failing) return;
          reached.push(statement);
          throw new Error("stopped by the test");
        });
        let opened: Database | undefined;
        try {
          opened = openDatabase(path);
        } catch (error) {
          expect(String(error)).toMatch(/stopped by the test|check the stored/);
        }
        vi.restoreAllMocks();
        opened?.close();
        // It has got to the end, because there are no more statements.
        if (opened) break;
        expect(everything(), reached.at(-1)).toEqual(before);
        const next = openDatabase(path);
        expect(versionOf(next)).toBe(SCHEMA_VERSION);
        expect(rows(next, "SELECT * FROM sessions")).toEqual(
          look((db) => rows(db, "SELECT * FROM sessions"), original),
        );
        next.close();
      }
      // Each part of replacing a table was one of them, and so was the end.
      for (const part of [
        /^CREATE TABLE new_users/,
        /^INSERT INTO new_users/,
        /^DROP TABLE users/,
        /^ALTER TABLE new_users/,
        /^PRAGMA user_version/,
        /^COMMIT/,
      ]) {
        expect(
          reached.filter((statement) => part.test(statement)),
          String(part),
        ).not.toEqual([]);
      }
    },
    60_000,
  );

  test.each<OldVersion>([0, 6, "7 of #48", "7 joined"])(
    "because of a role that version %s did not have: it does not become valid, and nothing is tried",
    (version) => {
      createOldDatabase(path, version);
      look((db) =>
        db.exec(
          "PRAGMA ignore_check_constraints = ON; UPDATE users SET role = 'personal' WHERE role = 'baker'",
        ),
      );
      const [before, itsBytes] = [everything(), bytes()];
      const tried: string[] = [];
      beforeEachStatement((statement) => statement !== "COMMIT" && tried.push(statement));
      expect(() => openDatabase(path)).toThrow(/a value that is not allowed/);
      vi.restoreAllMocks();
      expect(tried).toEqual([]);
      expect([everything(), bytes()]).toEqual([before, itsBytes]);
    },
  );

  describe("because of a conversation that no version can have written", () => {
    const begun = { turns: [], previousPlan: null, chosen: [], open: null };
    const answer = { id: "Private", plan: {}, canKeep: true };
    const STATES: [string, string][] = [
      ["no JSON", 'Private {"turns":[]}'],
      ["nothing", ""],
      ["a list", '["Private"]'],
      ["a text", '"Private"'],
      ["null", "null"],
      ["answers that are null", JSON.stringify({ ...begun, answers: null })],
      ["answers that are no list", JSON.stringify({ ...begun, answers: { Private: answer } })],
      ["an answer that is null", JSON.stringify({ ...begun, answers: [answer, null] })],
      [
        "an answer without an ID",
        JSON.stringify({ ...begun, answers: [{ plan: "Private", canKeep: true }] }),
      ],
      [
        "an answer that does not say whether it can be kept",
        JSON.stringify({ ...begun, answers: [{ id: "Private", plan: {} }] }),
      ],
      ["no turns", JSON.stringify({ ...begun, turns: undefined })],
      ["turns that are no list", JSON.stringify({ ...begun, turns: "Private" })],
      ["no chosen values", JSON.stringify({ ...begun, chosen: undefined })],
      ["an open question that is a list", JSON.stringify({ ...begun, open: ["Private"] })],
      [
        "two sets of answers",
        `{"answers":[],${JSON.stringify({ ...begun, answers: null }).slice(1)}`,
      ],
    ];
    const VERSIONS: OldVersion[] = ["7 of #48", "7 joined"];

    test.each(VERSIONS.flatMap((version) => STATES.map((state) => [version, ...state] as const)))(
      "version %s with %s: refused, unchanged, and never repeated",
      (version, _what, state) => {
        createOldDatabase(path, version);
        look((db) =>
          db
            .prepare("UPDATE dataset_conversations SET state = ? WHERE id LIKE '%owner'")
            .run(state),
        );
        const [before, itsBytes] = [everything(), bytes()];
        let error: unknown;
        try {
          openDatabase(path).close();
        } catch (thrown) {
          error = thrown;
        }
        // Everything that is printed when it ends the server.
        expect(inspect(error)).toMatch(/check the stored dataset_conversations/);
        expect(inspect(error)).not.toMatch(/Private/);
        expect([everything(), bytes()]).toEqual([before, itsBytes]);
      },
    );
  });

  test.each([
    ["makes no table", "CREATE TABLE saved_views", /saved_views is missing/],
    ["copies nobody", "INSERT INTO new_users", /something that .*sessions.* refers to is missing/],
  ])("because a step %s: the result is checked before it counts", (_what, leftOut, reason) => {
    createOldDatabase(path, 6);
    const before = everything();
    beforeEachStatement((statement) => (statement.startsWith(leftOut) ? "leave out" : undefined));
    expect(() => openDatabase(path)).toThrow(reason);
    vi.restoreAllMocks();
    expect(everything()).toEqual(before);
  });

  test.each(["ALTER TABLE new_users", "COMMIT"])(
    "because the process ends before %s: everything stays, and the next start succeeds",
    async (last) => {
      createOldDatabase(path, "7 of #48");
      const before = everything();
      const helper = join(import.meta.dirname, "killed-upgrade.ts");
      const server = fork(helper, [path, last], {
        execArgv: ["--disable-warning=ExperimentalWarning", "--import", "tsx"],
      });
      await once(server, "exit");
      expect(existsSync(`${path}.reached`)).toBe(true);
      // What it had done so far was on the disk already.
      expect(statSync(`${path}-wal`).size).toBeGreaterThan(0);
      expect(everything()).toEqual(before);
      const db = openDatabase(path);
      expect(structureOf(db)).toEqual(newDatabase());
      db.close();
    },
    20_000,
  );
});

test("conversations of both kinds in one file: only those without answers get a list, and no other text changes", () => {
  // Such a file exists if the servers of both kinds have used it.
  createOldDatabase(path, "7 joined");
  const begun =
    '{"turns":[{"from":"person","text":"كم؟ \\u0000 1e400"}],"previousPlan":{"n":1.50,"big":12345678901234567890}';
  const given = '[{"id":"a","plan":null,"canKeep":false},{"id":"b","plan":[1.0],"canKeep":true}]';
  const open = '{"questionId":"q","choices":[{"id":"c","value":"answers"}]}';
  const states: [string, string, string][] = [
    [
      "without",
      `${begun},"chosen":[],"open":null}`,
      `${begun},"chosen":[],"open":null,"answers":[]}`,
    ],
    [
      "without-and-open",
      `${begun},"chosen":[{"value":1.0}],"open":${open}}`,
      `${begun},"chosen":[{"value":1.0}],"open":${open},"answers":[]}`,
    ],
    ["empty", `${begun},"answers":[], "chosen":[],"open":null}`, ""],
    ["given", `{ "answers":${given},"chosen":[],"open":${open},${begun.slice(1)}}`, ""],
  ];
  look((db) => {
    const add = db.prepare(
      "INSERT INTO dataset_conversations VALUES (?, 'org', ?, 'own', 1, ?, 1)",
    );
    for (const [id, before] of states) add.run(id, realPerson.id, before);
  });
  const db = openDatabase(path);
  for (const [id, before, after] of states) {
    const sql = `SELECT state FROM dataset_conversations WHERE id = '${id}'`;
    expect(value(db, sql), id).toBe(after || before);
  }
  db.close();
});

describe("a file that does not use a write-ahead log, such as a copy that was put back", () => {
  const modeOf = (db: Database) => value(db, "PRAGMA journal_mode");
  beforeEach(() => {
    createOldDatabase(path, 6);
    look((db) => db.exec("PRAGMA journal_mode = DELETE"));
    expect(look(modeOf)).toBe("delete");
  });
  const contents = () => look((db) => [versionOf(db), structureOf(db), contentsOf(db)]);

  test("stays as it is, to the last byte, if it is refused for its structure", () => {
    look((db) => db.exec("DROP TABLE memories"));
    const before = bytes();
    expect(() => openDatabase(path)).toThrow(/memories/);
    expect(bytes()).toBe(before);
    expect(look(modeOf)).toBe("delete");
  });

  test("keeps its version, structure and records if the upgrade fails, but uses the log from then on", () => {
    look((db) => db.exec("PRAGMA ignore_check_constraints = ON; UPDATE users SET role = 'admin'"));
    const before = contents();
    expect(() => openDatabase(path)).toThrow(/not allowed/);
    expect(contents()).toEqual(before);
    expect(look(modeOf)).toBe("wal");
    // Nothing that belongs to it is left beside it, so it can still be copied as one file.
    for (const end of ["-wal", "-shm", "-journal"]) expect(existsSync(path + end), end).toBe(false);
  });
});

test.each<OldVersion>([6, "7 of #48", "7 joined"])(
  "a copy of version %s from before the upgrade leads back to it, as the deployment describes",
  async (version) => {
    createOldDatabase(path, version);
    const before = look(contentsOf);
    const copy = join(dir, "backups/before.db");
    expect((await makeBackup(path, copy)).version).toBe(numberOf(version));
    const upgraded = openDatabase(path);
    const after = contentsOf(upgraded);
    upgraded.exec("DELETE FROM orders");
    upgraded.close();

    // What the version before would find. It could not use the upgraded file.
    for (const end of ["", "-wal", "-shm"]) rmSync(path + end, { force: true });
    cpSync(copy, path);
    expect(look((db) => [versionOf(db), contentsOf(db)])).toEqual([numberOf(version), before]);
    const again = openDatabase(path);
    expect(contentsOf(again)).toEqual(after);
    again.close();
  },
);
