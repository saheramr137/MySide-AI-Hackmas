import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * What the server keeps for itself and could lose without harm: how much it has used of its providers. It is a file of
 * its own beside the records, so that it needs no upgrade, no backup and no version in common with them.
 */
export function openOperations(databasePath: string): DatabaseSync {
  const path =
    databasePath === ":memory:" ? databasePath : join(dirname(databasePath), "operations.db");
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { timeout: 1000 });
  db.exec(`
    PRAGMA journal_mode = WAL;
    -- One row for each request that was sent to a provider, with its retries. Never who asked, or what.
    CREATE TABLE IF NOT EXISTS provider_calls (
      service TEXT NOT NULL,
      traffic TEXT NOT NULL,
      sent_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS provider_calls_by_time ON provider_calls (service, sent_at);
  `);
  return db;
}
