/*
 * Shows the whole exchange of orders with the real Box, on made-up records that exist only in memory:
 *
 *   npm run box:demo -w @myside/api
 *
 * For a recording. It never opens the database of the app, and everything is gone when it stops. Anyone who can reach it is
 * signed in, so it listens only on this machine: docs/api/box-demo.md
 */
import { loadEnv } from "../../src/config/env.js";
import { box } from "../../src/integrations/box/box.js";
import { startBoxDemo } from "./box-demo-app.js";

const { box: settings } = loadEnv();
if (!settings) throw new Error("Box is not configured. See .env.example");
const files = box({
  baseUrl: settings.BOX_CONNECTOR_URL,
  ordersFolder: settings.BOX_ORDERS_FOLDER_ID,
  uploadUrl: settings.BOX_UPLOAD_CONNECTOR_URL,
  reportsFolder: settings.BOX_REPORTS_FOLDER_ID,
});
const demo = await startBoxDemo({ files, ownerPort: 8090, bakerPort: 8091 });
// Two names of this machine, because a browser shares cookies between ports.
console.log(
  `Owner: http://127.0.0.1:${demo.ownerPort}  Team operator: http://localhost:${demo.bakerPort}`,
);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void demo.stop().then(() => process.exit(0)));
}
