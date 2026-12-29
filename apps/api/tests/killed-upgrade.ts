// Started by migration.test.ts. It ends without any warning in the middle of an upgrade, as after a power cut.
import { writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../src/infrastructure/database.js";
import { statementsOf } from "./old-databases.js";

const [path = "", last = ""] = process.argv.slice(2);
// eslint-disable-next-line @typescript-eslint/unbound-method -- It is called with the database that it belongs to.
const exec = DatabaseSync.prototype.exec;
let isUpgrading = false;
DatabaseSync.prototype.exec = function (sql) {
  if (this.location() === null) return exec.call(this, sql);
  for (const statement of statementsOf(sql)) {
    // Looking at the file comes first, in a transaction that only reads.
    isUpgrading ||= statement === "BEGIN IMMEDIATE";
    if (isUpgrading && statement.startsWith(last)) {
      // Shows that it was this, and not an error before it.
      writeFileSync(`${path}.reached`, "");
      process.kill(process.pid, "SIGKILL");
    }
    exec.call(this, statement);
    // Without a cache, what is not committed yet is already on the disk.
    exec.call(this, "PRAGMA cache_size = 1");
  }
};
openDatabase(path).close();
