import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, test } from "vitest";
import { makeBackup } from "../../deploy/backup.js";
import { openDatabase } from "../../src/infrastructure/database.js";

let dir: string;
let live: string;
let copy: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "myside-backup-"));
  live = join(dir, "myside.db");
  copy = join(dir, "backups/before.db");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("work saved a moment ago by a running server is in the copy, which returns after a bad upgrade", async () => {
  const running = openDatabase(live);
  running.exec("UPDATE orders SET completed = 4 WHERE position = 0");
  expect(existsSync(`${live}-wal`)).toBe(true);
  const { version, rows } = await makeBackup(live, copy);
  expect(version).toBe(10);
  expect(rows).toMatchObject({ users: 2, preferences: 0 });
  expect(existsSync(`${copy}-wal`)).toBe(false);

  // Something newer writes the file, which this server then refuses.
  running.exec("DELETE FROM orders; PRAGMA user_version = 99");
  running.close();
  expect(() => openDatabase(live)).toThrow(/newer version/);
  // The steps in docs/api/deployment.md.
  for (const end of ["", "-wal", "-shm"]) rmSync(live + end, { force: true });
  cpSync(copy, live);
  const restored = openDatabase(live);
  expect(restored.prepare("SELECT completed FROM orders WHERE position = 0").get()).toEqual({
    completed: 4,
  });
  restored.close();
});

test("a missing, damaged or empty database gives no copy, and an earlier copy is never replaced", async () => {
  await expect(makeBackup(live, copy)).rejects.toThrow(/no database/);
  writeFileSync(live, "This is not a database, but it is long enough to look at.".repeat(20));
  await expect(makeBackup(live, copy)).rejects.toThrow();
  rmSync(live);
  new DatabaseSync(live).close();
  await expect(makeBackup(live, copy)).rejects.toThrow(/empty/);
  expect(existsSync(copy)).toBe(false);

  rmSync(live);
  openDatabase(live).close();
  await makeBackup(live, copy);
  await expect(makeBackup(live, copy)).rejects.toThrow(/already/);
});
