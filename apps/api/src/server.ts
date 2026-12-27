import { existsSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "./app.js";
import { allowsDemoSignIn, loadEnv } from "./config/env.js";
import { openDatabase } from "./infrastructure/database.js";
import { authKit } from "./integrations/workos/authkit.js";
import { sqlitePreferences } from "./modules/preferences/preferences.store.js";
import { CALLBACK_PATH } from "./modules/session/session.routes.js";

const env = loadEnv();
const { HOST, PORT, DATABASE_PATH, signIn } = env;
const db = openDatabase(DATABASE_PATH);

// Resolves to apps/web/dist from both src/ (tsx) and dist/ (node).
const webDist = join(import.meta.dirname, "../../web/dist");
const webDistDir = existsSync(join(webDist, "index.html")) ? webDist : undefined;

const demoSignIn = allowsDemoSignIn(env);
const identity =
  signIn &&
  authKit({
    apiKey: signIn.WORKOS_API_KEY,
    clientId: signIn.WORKOS_CLIENT_ID,
    cookiePassword: signIn.WORKOS_COOKIE_PASSWORD,
    organizationId: signIn.WORKOS_ORGANIZATION_ID,
    redirectUri: signIn.APP_URL + CALLBACK_PATH,
  });
if (!identity && !demoSignIn) console.warn("Nobody can sign in: WorkOS is not configured");

const app = createApp({
  db,
  demoSignIn,
  identity: identity ?? undefined,
  origin: signIn?.APP_URL,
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
