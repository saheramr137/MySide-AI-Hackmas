/**
 * Copies a database, also while the server runs, and proves that the copy can be used:
 *
 *   node apps/api/deploy/backup.ts <database> <copy>
 *
 * Node.js runs this file directly, so it may import only built-in modules. It prints counts, never records.
 */
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

export interface Summary {
  version: number;
  /** How many rows each table has. */
  rows: Record<string, number>;
}

export async function makeBackup(from: string, to: string): Promise<Summary> {
  if (!existsSync(from)) throw new Error("There is no database at the first path");
  if (existsSync(to)) throw new Error("Something is already at the second path. Choose another");
  mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
  try {
    const source = new DatabaseSync(from, { readOnly: true });
    try {
      await backup(source, to);
    } finally {
      source.close();
    }
    return check(to);
  } catch (error) {
    // A copy that cannot be trusted must not look like one that can.
    rmSync(to, { force: true });
    throw error;
  }
}

function check(path: string): Summary {
  const db = new DatabaseSync(path);
  try {
    // One file that needs nothing beside it, so that it can be moved and put back as it is.
    db.exec("PRAGMA journal_mode = DELETE");
    const problems = [
      ...db
        .prepare("PRAGMA integrity_check")
        .all()
        .filter((row) => row.integrity_check !== "ok"),
      ...db.prepare("PRAGMA foreign_key_check").all(),
    ];
    if (problems.length > 0) throw new Error("The copy is damaged");
    const tables = db
      .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all()
      .map(({ name }) => String(name));
    if (tables.length === 0) throw new Error("The copy is empty");
    const rows = tables.map((name) => {
      const row = db.prepare(`SELECT count(*) AS n FROM "${name}"`).get();
      return [name, Number(row?.n)] as const;
    });
    const version = Number(db.prepare("PRAGMA user_version").get()?.user_version);
    return { version, rows: Object.fromEntries(rows) };
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [from, to] = process.argv.slice(2);
  try {
    if (!from || !to)
      throw new Error("Expected two paths: the database, and where to put the copy");
    const { version, rows } = await makeBackup(from, to);
    console.log(`Usable copy at ${to}, version ${version}`);
    console.table(rows);
  } catch (error) {
    console.error(`FAILED: ${error instanceof Error ? error.message : "unknown error"}`);
    process.exitCode = 1;
  }
}
