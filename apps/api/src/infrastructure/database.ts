import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { errorKind } from "./error-kind.js";
import { needsPreparing, prepareSchema } from "./schema.js";

export type Database = DatabaseSync;

/** How long starting may wait for other servers that are opening the same file. */
const STARTUP_DEADLINE_MS = 5000;
/** One try is short, because SQLite sometimes refuses at once instead of waiting. */
const STARTUP_TRY_MS = 250;
/** A waiting write stops this process from answering anyone, so it does not wait long. */
const WRITE_WAIT_MS = 1000;

/** Opens the database, creating and filling it with the synthetic demo data the first time. */
export function openDatabase(path: string, deadlineMs = STARTUP_DEADLINE_MS): Database {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const deadline = performance.now() + deadlineMs;
  for (;;) {
    try {
      return tryToOpen(path, Math.min(STARTUP_TRY_MS, deadlineMs));
    } catch (error) {
      // Anything else, such as a damaged file, would only fail again.
      if (!isBusy(error) || performance.now() >= deadline) throw error;
    }
    sleep(10 + Math.random() * 40);
  }
}

function tryToOpen(path: string, timeout: number): Database {
  // Foreign keys stay off until the schema is ready: see prepareSchema.
  const db = new DatabaseSync(path, { timeout, enableForeignKeyConstraints: false });
  try {
    // First, because even the journal mode is a change to a file that is not ours.
    const isUnprepared = readTransaction(db, () => needsPreparing(db));
    db.exec("PRAGMA journal_mode = WAL");
    if (isUnprepared) transaction(db, () => prepareSchema(db));
    db.exec(`PRAGMA foreign_keys = ON; PRAGMA busy_timeout = ${WRITE_WAIT_MS};`);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/** SQLITE_BUSY or SQLITE_LOCKED: someone else is using the database, and waiting can help. */
function isBusy(error: unknown): boolean {
  if (!(error instanceof Error) || !("errcode" in error)) return false;
  // The low byte is the kind of error; the rest is detail.
  const kind = Number(error.errcode) & 0xff;
  return kind === 5 || kind === 6;
}

/** Waits without using the processor. Only for startup, when there is nobody to answer yet. */
function sleep(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Runs everything or nothing. Writers wait for each other, so what is read stays true until commit. */
export function transaction<T>(db: Database, work: () => T): T {
  return run(db, "BEGIN IMMEDIATE", work);
}

/** Reads one consistent moment. Never waits for a writer, and must not write. */
export function readTransaction<T>(db: Database, work: () => T): T {
  return run(db, "BEGIN", work);
}

function run<T>(db: Database, begin: string, work: () => T): T {
  db.exec(begin);
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    rollBack(db);
    throw error;
  }
}

/** Never throws, so that the error that made it necessary is the one reported. */
function rollBack(db: Database): void {
  try {
    // After some errors, such as a full disk, SQLite has already done it.
    if (db.isTransaction) db.exec("ROLLBACK");
  } catch (error) {
    console.error(`Rolling back failed as well: ${errorKind(error)}`);
  }
}
