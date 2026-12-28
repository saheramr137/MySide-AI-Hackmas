/*
 * Tries the whole exchange of orders with the real Box, through the Sprites connector:
 *
 *   npm run box:live -w @myside/api -- <database>
 *
 * The database is only read. Everything happens in a copy, which is deleted at the end. The folder for orders needs the four
 * files of docs/api/box-example. If reports can be sent, one is added to their folder each time.
 *
 * It is not a test file, so neither Vitest, `npm run check` nor CI runs it. How to prepare it: docs/api/box.md
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeBackup } from "../../deploy/backup.js";
import { loadEnv } from "../../src/config/env.js";
import { openDatabase } from "../../src/infrastructure/database.js";
import { box } from "../../src/integrations/box/box.js";
import { tryOrderExchange } from "./box-trial.js";

const [from] = process.argv.slice(2);
const { box: settings, signIn } = loadEnv();
if (!settings || !signIn) throw new Error("Box is not configured. See .env.example");
if (!from) throw new Error("Expected the path of a database. It is copied and not changed");

const baseUrl = settings.BOX_CONNECTOR_URL;
const { BOX_REPORTS_FOLDER_ID: reportsFolder, BOX_UPLOAD_CONNECTOR_URL: uploadUrl } = settings;
const directory = await mkdtemp(join(tmpdir(), "myside-box-"));
try {
  const copy = join(directory, "copy.db");
  await makeBackup(from, copy);
  const db = openDatabase(copy);
  try {
    const works = await tryOrderExchange({
      ...{ db, tenantId: signIn.WORKOS_ORGANIZATION_ID, say: (line) => console.log(line) },
      files: box({
        baseUrl,
        ordersFolder: settings.BOX_ORDERS_FOLDER_ID,
        uploadUrl,
        reportsFolder,
      }),
      reports: reportsFolder ? box({ baseUrl, ordersFolder: reportsFolder }) : undefined,
    });
    console.log(works ? "Everything that was tried works." : "It stopped at the first failure.");
    process.exitCode = works ? 0 : 1;
  } finally {
    db.close();
  }
} finally {
  await rm(directory, { recursive: true, force: true });
}
