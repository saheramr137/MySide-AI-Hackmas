import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { createApp } from "./app.js";
import { allowsDemoSignIn, loadEnv } from "./config/env.js";
import { openDatabase } from "./infrastructure/database.js";
import { openOperations } from "./infrastructure/operations.js";
import { stopServer } from "./infrastructure/stop.js";
import { box } from "./integrations/box/box.js";
import { deepgramSpeech } from "./integrations/deepgram/speak.js";
import { DEEPGRAM_URL, deepgram } from "./integrations/deepgram/transcribe.js";
import { createGeminiModel } from "./integrations/gemini/gemini-model.js";
import { geminiSpeech } from "./integrations/gemini/speak.js";
import { openMemoryCopy } from "./integrations/pinecone/open-copy.js";
import { authKit } from "./integrations/workos/authkit.js";
import { modelAssistant } from "./modules/agent/model-assistant.js";
import { interpretPhrases } from "./modules/agent/phrases.js";
import {
  DEFAULT_BUDGET,
  providerBudget,
  speechWithinBudget,
  voiceWithinBudget,
  withinBudget,
  type Traffic,
} from "./modules/agent/provider-budget.js";
import { DEFAULT_DAILY_LIMIT } from "./modules/agent/request-limits.js";
import { engineAnalysis } from "./modules/dataset-api/engine-analysis.js";
import { copyWorker, type MemoryCopy } from "./modules/memory/search-copy.js";
import { sqlitePreferences } from "./modules/preferences/preferences.store.js";
import { CALLBACK_PATH } from "./modules/session/session.routes.js";
import { REQUESTS_PER_DEMO, visitorDemos } from "./modules/visitors/visitors.service.js";
import { workspaceApi } from "./workspace-api.js";

const env = loadEnv();
const { HOST, PORT, DATABASE_PATH, signIn } = env;
const offersSignUp = env.WORKOS_SIGN_UP !== "0";
const initial = offersSignUp ? "accounts" : signIn ? "empty" : "demo";
const db = openDatabase(DATABASE_PATH, undefined, initial);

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
    offersSignUp,
    acceptsIndividuals: env.WORKOS_SIGN_UP === "open",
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

const { GEMINI_API_KEY, GEMINI_MODEL, GOOGLE_GEMINI_BASE_URL, GOOGLE_GENAI_API_VERSION } = env;
const operations = openOperations(DATABASE_PATH);
const budget = providerBudget(operations, {
  ...DEFAULT_BUDGET,
  callsPerDay: env.MODEL_CALLS_PER_DAY ?? DEFAULT_BUDGET.callsPerDay,
  demoCallsPerDay: env.DEMO_MODEL_CALLS_PER_DAY ?? DEFAULT_BUDGET.demoCallsPerDay,
  callsPerMinute: env.MODEL_CALLS_PER_MINUTE ?? DEFAULT_BUDGET.callsPerMinute,
});
const model = GEMINI_API_KEY
  ? createGeminiModel({
      ...{ apiKey: GEMINI_API_KEY, model: GEMINI_MODEL },
      ...{ baseUrl: GOOGLE_GEMINI_BASE_URL, apiVersion: GOOGLE_GENAI_API_VERSION },
    })
  : undefined;
const interpret = model && modelAssistant(withinBudget(model, budget, "accounts"));
if (!interpret) console.warn("Only set phrases are understood: GEMINI_API_KEY is not set");

/** Named one by one in SPEECH_OUTPUT. They get words about made-up records only: see `disclosure.ts`. */
const voicesFor = (traffic: Traffic) => ({
  ...(env.SPEECH_OUTPUT.includes("deepgram") && {
    deepgram: voiceWithinBudget(
      deepgramSpeech({ baseUrl: DEEPGRAM_CONNECTOR_URL ?? DEEPGRAM_URL, apiKey: DEEPGRAM_API_KEY }),
      budget,
      traffic,
    ),
  }),
  ...(env.SPEECH_OUTPUT.includes("gemini") &&
    GEMINI_API_KEY && {
      gemini: voiceWithinBudget(
        geminiSpeech({ apiKey: GEMINI_API_KEY, baseUrl: GOOGLE_GEMINI_BASE_URL }),
        budget,
        traffic,
      ),
    }),
});

// The same app as for everyone else, on records of their own and with a smaller share of the providers.
const demoAgent = {
  interpret: model ? modelAssistant(withinBudget(model, budget, "demo")) : interpretPhrases,
  hasModel: model !== undefined,
  transcribe: transcribe && speechWithinBudget(transcribe, budget, "demo"),
  dailyLimit: Math.min(REQUESTS_PER_DEMO, env.DAILY_REQUEST_LIMIT ?? DEFAULT_DAILY_LIMIT),
};
const visitors =
  env.VISITOR_DEMOS > 0
    ? visitorDemos({
        registry: operations,
        directory: DATABASE_PATH === ":memory:" ? null : join(dirname(DATABASE_PATH), "demos"),
        mostAtOnce: env.VISITOR_DEMOS,
        addressHeader: env.CLIENT_ADDRESS_HEADER,
        open: (demoDb, tenantId) =>
          workspaceApi({
            db: demoDb,
            tenantId,
            agent: demoAgent,
            preferences: sqlitePreferences(demoDb),
            analysis: engineAnalysis(model && withinBudget(model, budget, "demo")),
            voices: voicesFor("demo"),
            hasMadeUpRecords: true,
          }),
      })
    : undefined;

const files =
  env.box &&
  box({
    baseUrl: env.box.BOX_CONNECTOR_URL,
    ordersFolder: env.box.BOX_ORDERS_FOLDER_ID,
    uploadUrl: env.box.BOX_UPLOAD_CONNECTOR_URL,
    reportsFolder: env.box.BOX_REPORTS_FOLDER_ID,
  });

/** Only for accounts. The demonstrations of visitors have nothing copied. */
let memoryCopy: MemoryCopy | undefined;
let stopCopying: (() => void) | undefined;
// Also without the service: what has to be removed there is still noted, and waits for it.
const opening =
  env.memoryCopy &&
  openMemoryCopy(env.memoryCopy, (copy) => {
    memoryCopy = copy;
    stopCopying = copyWorker(db, copy).start();
  });
if (env.memoryCopyProblem)
  console.warn(
    `The search copy of memory is off: ${env.memoryCopyProblem}. Everything else works, and the database alone decides`,
  );

const app = createApp({
  db,
  demoSignIn,
  tenantId: signIn?.WORKOS_ORGANIZATION_ID,
  identity: identity ?? undefined,
  personalAccounts: env.PERSONAL_ACCOUNTS,
  origin: signIn?.APP_URL,
  interpret,
  transcribe,
  dailyLimit: env.DAILY_REQUEST_LIMIT,
  preferences: sqlitePreferences(db),
  analysis: engineAnalysis(model && withinBudget(model, budget, "accounts")),
  voices: voicesFor("accounts"),
  visitors,
  files: files ?? undefined,
  memoryIndex: () => memoryCopy?.search,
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
  opening?.stop();
  stopCopying?.();
  void stopServer(server, db).then(() => {
    visitors?.close();
    operations.close();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
