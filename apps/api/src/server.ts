import { existsSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "./app.js";
import { allowsDemoSignIn, loadEnv } from "./config/env.js";
import { openDatabase } from "./infrastructure/database.js";
import { openOperations } from "./infrastructure/operations.js";
import { stopServer } from "./infrastructure/stop.js";
import { DEEPGRAM_URL, deepgram } from "./integrations/deepgram/transcribe.js";
import { createGeminiModel } from "./integrations/gemini/gemini-model.js";
import { authKit } from "./integrations/workos/authkit.js";
import { modelAssistant } from "./modules/agent/model-assistant.js";
import { DEFAULT_BUDGET, providerBudget, withinBudget } from "./modules/agent/provider-budget.js";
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

const { DEEPGRAM_CONNECTOR_URL, DEEPGRAM_API_KEY, DEEPGRAM_KEYTERMS } = env;
const transcribe =
  DEEPGRAM_CONNECTOR_URL || DEEPGRAM_API_KEY
    ? deepgram({
        baseUrl: DEEPGRAM_CONNECTOR_URL ?? DEEPGRAM_URL,
        apiKey: DEEPGRAM_API_KEY,
        keyterms: DEEPGRAM_KEYTERMS,
      })
    : undefined;

const { GEMINI_API_KEY, GEMINI_MODEL } = env;
const operations = openOperations(DATABASE_PATH);
const budget = providerBudget(operations, {
  ...DEFAULT_BUDGET,
  callsPerDay: env.MODEL_CALLS_PER_DAY ?? DEFAULT_BUDGET.callsPerDay,
  callsPerMinute: env.MODEL_CALLS_PER_MINUTE ?? DEFAULT_BUDGET.callsPerMinute,
});
const interpret = GEMINI_API_KEY
  ? modelAssistant(
      withinBudget(
        createGeminiModel({ apiKey: GEMINI_API_KEY, model: GEMINI_MODEL }),
        budget,
        "accounts",
      ),
    )
  : undefined;
if (!interpret) console.warn("Only set phrases are understood: GEMINI_API_KEY is not set");

const app = createApp({
  db,
  demoSignIn,
  tenantId: signIn?.WORKOS_ORGANIZATION_ID,
  identity: identity ?? undefined,
  origin: signIn?.APP_URL,
  interpret,
  transcribe,
  dailyLimit: env.DAILY_REQUEST_LIMIT,
  preferences: sqlitePreferences(db),
  webDistDir,
});
const server = app.listen(PORT, HOST, (error) => {
  if (error) throw error;
  console.log(
    `MySide API listening on http://${HOST}:${PORT} (${webDistDir ? "with built web app" : "API only"})`,
  );
});

let stopping = false;
function shutdown(): void {
  if (stopping) return;
  stopping = true;
  void stopServer(server, db).then(() => {
    operations.close();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
