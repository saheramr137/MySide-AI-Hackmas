import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ClockTimeSchema } from "@myside/contracts";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openDatabase, transaction, type Database } from "../src/infrastructure/database.js";

let dir: string;
let path: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "myside-db-"));
  path = join(dir, "test.db");
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true });
});

const value = (db: Database, sql: string) => Object.values(db.prepare(sql).get() ?? {})[0];
/** Everything stored, to show that nothing changed. */
const contents = (db: Database) =>
  ["users", "orders", "tasks", "records_version", "sessions", "views", "previews", "actions"].map(
    (table) => db.prepare(`SELECT * FROM ${table}`).all(),
  );
function thrownBy(work: () => unknown): unknown {
  try {
    work();
  } catch (error) {
    return error;
  }
  throw new Error("expected an error");
}

/** A file as the first version of the schema left it, with progress and a session. */
function createVersionZero(change = ""): void {
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL) STRICT;
    CREATE TABLE sessions (token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE, expires_at INTEGER NOT NULL) STRICT;
    CREATE TABLE records_version (only_row INTEGER PRIMARY KEY, version INTEGER NOT NULL) STRICT;
    CREATE TABLE orders (position INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, customer TEXT NOT NULL,
      quantity INTEGER NOT NULL, completed INTEGER NOT NULL, pickup_time TEXT NOT NULL) STRICT;
    CREATE TABLE tasks (position INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
      priority TEXT NOT NULL) STRICT;
    INSERT INTO users VALUES ('user-baker', 'Baker', 'baker');
    INSERT INTO sessions VALUES ('hash', 'user-baker', 1);
    INSERT INTO records_version VALUES (1, 7);
    INSERT INTO orders VALUES (0, 'custom-1', 'Mona', 5, 3, '18:30');
    INSERT INTO tasks VALUES (0, 'task-1', 'Order flour', 'urgent');
    ${change}
  `);
  db.close();
}

describe("starting", () => {
  test("reopening keeps progress and never fills the database twice", () => {
    let db = openDatabase(path);
    expect(value(db, "PRAGMA journal_mode")).toBe("wal");
    expect(value(db, "PRAGMA foreign_keys")).toBe(1);
    db.exec("UPDATE orders SET completed = 4 WHERE id = 'sarah-001'");
    db.exec("UPDATE records_version SET version = 2");
    const before = contents(db);
    for (let start = 0; start < 3; start++) {
      db.close();
      db = openDatabase(path);
    }
    expect(contents(db)).toEqual(before);
    db.close();
  });

  test("servers that start together all succeed, and only one fills the database", async () => {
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
    expect(value(db, "SELECT count(*) FROM orders")).toBe(2);
    expect(value(db, "PRAGMA integrity_check")).toBe("ok");
    db.close();
  }, 20_000);

  test("a lock that never ends fails within the deadline and leaves the file as it was", () => {
    const other = new DatabaseSync(path);
    other.exec("BEGIN EXCLUSIVE");
    const started = performance.now();
    expect(() => openDatabase(path, 400)).toThrow(/locked/);
    const waited = performance.now() - started;
    expect(waited).toBeGreaterThanOrEqual(390);
    expect(waited).toBeLessThan(2000);
    other.exec("ROLLBACK");
    expect(value(other, "SELECT count(*) FROM sqlite_schema")).toBe(0);
    other.close();
    openDatabase(path).close();
  });

  test("a damaged file fails at once, without retries, and its handle is released", () => {
    writeFileSync(path, "this is not a database ".repeat(100));
    const started = performance.now();
    expect(() => openDatabase(path)).toThrow(/not a database/);
    expect(performance.now() - started).toBeLessThan(1000);
    // Windows refuses to delete a file that is still open.
    rmSync(path);
  });
});

describe("upgrading a database from before the checks", () => {
  test("keeps every valid record and session, and adds the checks", () => {
    createVersionZero();
    const db = openDatabase(path);
    expect(db.prepare("SELECT * FROM orders").all()).toEqual([
      {
        position: 0,
        id: "custom-1",
        customer: "Mona",
        quantity: 5,
        completed: 3,
        pickup_time: "18:30",
      },
    ]);
    expect(value(db, "SELECT user_id FROM sessions")).toBe("user-baker");
    expect(value(db, "SELECT version FROM records_version")).toBe(7);
    expect(value(db, "SELECT count(*) FROM preferences")).toBe(0);
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(() => db.exec("UPDATE orders SET pickup_time = '25:61'")).toThrow(/CHECK/);
    expect(() => db.exec("INSERT INTO sessions VALUES ('x', 'nobody', 1)")).toThrow(/FOREIGN KEY/);
    db.close();
  });

  test("version 1 gains the later tables and keeps everything else", () => {
    let db = openDatabase(path);
    db.exec(
      "UPDATE orders SET completed = 1; INSERT INTO sessions VALUES ('hash', 'user-baker', 1)",
    );
    const before = contents(db);
    db.exec(
      "DROP TABLE saved_views; DROP TABLE dataset_versions; DROP TABLE datasets; DROP TABLE dataset_imports; DROP TABLE dataset_conversations; DROP TABLE provider_requests; DROP TABLE preview_subjects; DROP TABLE memories; DROP TABLE memory_suggestions; DROP TABLE declined_suggestions; DROP TABLE view_decisions; DROP TABLE temporary_views; DROP TABLE questions; DROP TABLE preferences; DROP TABLE provider_sessions; DROP TABLE sign_ins; PRAGMA user_version = 1",
    );
    db.close();
    db = openDatabase(path);
    expect(contents(db)).toEqual(before);
    expect(value(db, "SELECT count(*) FROM preferences")).toBe(0);
    expect(value(db, "SELECT count(*) FROM provider_sessions")).toBe(0);
    expect(value(db, "SELECT count(*) FROM sign_ins")).toBe(0);
    expect(value(db, "SELECT count(*) FROM questions")).toBe(0);
    expect(value(db, "PRAGMA user_version")).toBe(7);
    db.close();
  });

  test("version 3 with people's work in it gains the questions and keeps everything", () => {
    const all = (file: Database) => [
      ...contents(file),
      ...["preferences", "provider_sessions", "sign_ins"].map((table) =>
        file.prepare(`SELECT * FROM ${table}`).all(),
      ),
    ];
    let db = openDatabase(path);
    db.exec(`
      UPDATE orders SET completed = 1;
      UPDATE records_version SET version = 5;
      INSERT INTO sessions VALUES ('hash', 'user-baker', 1);
      INSERT INTO provider_sessions VALUES ('hash', 'encrypted');
      INSERT INTO sign_ins VALUES ('state', 'verifier', 1);
      INSERT INTO views VALUES ('user-baker', 'orders', 3, '{"kept":true}');
      INSERT INTO previews VALUES ('asked', 'user-baker', 'orders', '{}', 1);
      INSERT INTO preferences VALUES ('user-baker', 2, 6, 'ar');
      INSERT INTO actions VALUES ('user-baker', 'action', '{}', '{}');
      DROP TABLE saved_views; DROP TABLE dataset_versions; DROP TABLE datasets; DROP TABLE dataset_imports; DROP TABLE dataset_conversations;
      DROP TABLE provider_requests;
      DROP TABLE questions;
      DROP TABLE preview_subjects;
      DROP TABLE memories;
      DROP TABLE memory_suggestions;
      DROP TABLE declined_suggestions;
      DROP TABLE view_decisions;
      DROP TABLE temporary_views;
      PRAGMA user_version = 3;
    `);
    const before = all(db);
    db.close();

    db = openDatabase(path);
    expect(all(db)).toEqual(before);
    expect(value(db, "PRAGMA user_version")).toBe(7);
    expect(value(db, "PRAGMA integrity_check")).toBe("ok");
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    db.exec("INSERT INTO questions VALUES ('asked', 'Only full trays')");
    db.exec("DELETE FROM previews");
    expect(value(db, "SELECT count(*) FROM questions")).toBe(0);
    db.close();
  });

  test("an invalid record stops the upgrade, and nothing is changed or removed", () => {
    createVersionZero("INSERT INTO orders VALUES (1, 'bad', 'Omar', 1, 0, 'soon')");
    expect(() => openDatabase(path)).toThrow(
      "The database cannot be upgraded: check the stored orders",
    );
    const db = new DatabaseSync(path);
    expect(value(db, "PRAGMA user_version")).toBe(0);
    expect(value(db, "SELECT pickup_time FROM orders WHERE id = 'bad'")).toBe("soon");
    expect(value(db, "SELECT count(*) FROM sqlite_schema WHERE name LIKE 'new_%'")).toBe(0);
    db.close();
  });

  test("a file from a newer version is refused", () => {
    const db = openDatabase(path);
    db.exec("PRAGMA user_version = 99");
    db.close();
    expect(() => openDatabase(path)).toThrow(/newer version/);
  });
});

describe("what can be stored", () => {
  let db: Database;
  beforeEach(() => {
    db = openDatabase(":memory:");
  });
  afterEach(() => db.close());

  test("pickup times follow the shared contract exactly", () => {
    const update = db.prepare("UPDATE orders SET pickup_time = ?");
    const accepts = (time: string) => {
      try {
        update.run(time);
        return true;
      } catch {
        return false;
      }
    };
    const pair = (number: number) => String(number).padStart(2, "0");
    const times = [
      "",
      "9:05",
      "16:5",
      "16:555",
      " 16:55",
      "16:55\n",
      "16:55\0",
      "16-55",
      "١٦:٥٥",
      "soon",
    ];
    for (let hour = 0; hour < 30; hour++) {
      for (let minute = 0; minute < 70; minute++) times.push(`${pair(hour)}:${pair(minute)}`);
    }
    expect(times.filter(accepts)).toEqual(
      times.filter((time) => ClockTimeSchema.safeParse(time).success),
    );
  });

  test.each(["users.id", "users.name", "orders.id", "orders.customer", "tasks.id", "tasks.title"])(
    "%s cannot be blank",
    (name) => {
      const [table, column] = name.split(".");
      const update = db.prepare(`UPDATE ${table} SET ${column} = ? WHERE rowid = 1`);
      for (const blank of ["", " ", "\t\r\n", "\u00a0\u2003\u3000\ufeff"]) {
        expect(() => update.run(blank)).toThrow(/CHECK/);
      }
      update.run(" منى ");
    },
  );

  test.each(["quantity = 0", "completed = -1", "completed = quantity + 1"])(
    "an order cannot have %s",
    (change) => {
      expect(() => db.exec(`UPDATE orders SET ${change}`)).toThrow(/CHECK/);
    },
  );
});

describe("a transaction that fails", () => {
  let db: Database;
  beforeEach(() => {
    db = openDatabase(path);
  });
  afterEach(() => {
    if (db.isOpen) db.close();
  });

  test("reports the original error when SQLite has already rolled back", () => {
    db.exec(
      `CREATE TRIGGER fail BEFORE UPDATE ON orders BEGIN SELECT RAISE(ROLLBACK, 'original'); END`,
    );
    const work = () => db.exec("UPDATE orders SET completed = 1");
    expect(() => transaction(db, work)).toThrow("original");
  });

  test("reports the original error when rolling back fails too", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const original = new Error("original");
    const thrown = thrownBy(() =>
      transaction(db, () => {
        db.close();
        throw original;
      }),
    );
    expect(thrown).toBe(original);
    expect(log).toHaveBeenCalledOnce();
  });

  test("a commit that fails throws, keeps nothing, and leaves the connection usable", () => {
    const before = contents(db);
    const work = () => {
      db.exec("PRAGMA defer_foreign_keys = ON");
      db.exec("UPDATE orders SET completed = 1");
      db.exec("INSERT INTO sessions VALUES ('x', 'nobody', 1)");
      return "done";
    };
    expect(() => transaction(db, work)).toThrow(/FOREIGN KEY/);
    expect(contents(db)).toEqual(before);
    expect(transaction(db, () => "next")).toBe("next");
  });
});
