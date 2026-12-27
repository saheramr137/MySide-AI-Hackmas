import { existsSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "./app.js";
import { isLoopback, loadEnv } from "./config/env.js";
import { openDatabase } from "./infrastructure/database.js";
import { sqlitePreferences } from "./modules/preferences/preferences.store.js";

const { HOST, PORT, DATABASE_PATH } = loadEnv();
const db = openDatabase(DATABASE_PATH);

// Resolves to apps/web/dist from both src/ (tsx) and dist/ (node).
const webDist = join(import.meta.dirname, "../../web/dist");
const webDistDir = existsSync(join(webDist, "index.html")) ? webDist : undefined;

const app = createApp({
  db,
  demoSignIn: isLoopback(HOST),
  preferences: sqlitePreferences(db),
  webDistDir,
});
const server = app.listen(PORT, HOST, (error) => {
  if (error) throw error;
  console.log(
    `MySide API listening on http://${HOST}:${PORT} (${webDistDir ? "with built web app" : "API only"})`,
  );
});

function shutdown(): void {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
