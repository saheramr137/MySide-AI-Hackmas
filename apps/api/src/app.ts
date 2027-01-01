import express, { Router, type Express } from "express";
import type { Database } from "./infrastructure/database.js";
import { webApp } from "./infrastructure/web-app.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { sameOrigin } from "./middleware/same-origin.js";
import { requireSession } from "./middleware/session.js";
import type { Assistant } from "./modules/agent/assistant.js";
import { interpretPhrases } from "./modules/agent/phrases.js";
import type { Transcriber } from "./modules/agent/transcriber.js";
import type { FileStore } from "./modules/files/file-store.js";
import { healthRoutes } from "./modules/health/health.routes.js";
import type { DatasetAnalysis } from "./modules/dataset-api/analysis.js";
import type { MemoryIndex } from "./modules/memory/recall.js";
import { orderExchangeRoutes } from "./modules/orders/exchange.routes.js";
import type { PreferenceStore } from "./modules/preferences/preferences.service.js";
import type { IdentityProvider } from "./modules/session/identity-provider.js";
import type { SpeechServices } from "./modules/speech/speech.routes.js";
import { sessionRoutes } from "./modules/session/session.routes.js";
import { visitorRoutes } from "./modules/visitors/visitors.routes.js";
import type { VisitorDemos } from "./modules/visitors/visitors.service.js";
import { workspaceApi } from "./workspace-api.js";

export interface AppOptions {
  db: Database;
  /** The organization that this server belongs to. Its members work with its records, and people without one with their own. */
  tenantId?: string | undefined;
  /** Allows signing in as a demo account without a password. See `session.routes.ts`. */
  demoSignIn: boolean;
  /** Signs real people in. Without it, only demo accounts can be used, if they are allowed. */
  identity?: IdentityProvider | undefined;
  /** How many personal accounts there can be, if anyone can register. */
  personalAccounts?: number | undefined;
  /** The public address of the app, such as "https://myside.example". Cookies are Secure if it is HTTPS. */
  origin?: string | undefined;
  /** Turns requests into views. Without it, only set phrases are understood. */
  interpret?: Assistant | undefined;
  /** Turns speech into text. Without it, /api/agent/transcribe does not exist and people type. */
  transcribe?: Transcriber | undefined;
  /** How often everyone together may use each AI provider in a day. */
  dailyLimit?: number | undefined;
  /** Where confirmed preferences are kept. Without it, /api/preferences does not exist. */
  preferences?: PreferenceStore;
  /** Answers questions about datasets. Without it they can only be listed and imported. */
  analysis?: DatasetAnalysis | undefined;
  /** Those that may read made-up records aloud. Without any, only the person's own device can. */
  voices?: SpeechServices["providers"] | undefined;
  /** Gives each visitor a workspace of their own. Without it, there are no such demonstrations. */
  visitors?: VisitorDemos | undefined;
  /** Where real owners get orders from and send reports to. Without it, or without `identity`, neither exists. */
  files?: FileStore | undefined;
  /** A search copy of conditions, for those who have allowed one. Without it, everything works from the database alone. */
  memoryIndex?: (() => MemoryIndex | undefined) | undefined;
  /** Directory of the built web app. Omit to serve the API only. */
  webDistDir?: string | undefined;
}

export function createApp(options: AppOptions): Express {
  const { db, demoSignIn, identity, personalAccounts, origin } = options;
  const { preferences, visitors, webDistDir } = options;
  const { tenantId = "demo", interpret, transcribe, dailyLimit, analysis, files, voices } = options;
  const { memoryIndex } = options;
  const exchangesOrders = files !== undefined;
  const access = { demoSignIn, identity, exchangesOrders, personalAccounts };
  const secureCookies = origin?.startsWith("https:") ?? false;
  const app = express();
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      // Another site must not be able to show the app and trick a person into approving something.
      "Content-Security-Policy": "frame-ancestors 'none'",
      "Referrer-Policy": "same-origin",
      // On a public address, browsers must not even try without encryption.
      ...(secureCookies && { "Strict-Transport-Security": "max-age=31536000" }),
    });
    next();
  });
  app.use(express.json({ limit: "100kb" }));

  const api = Router();
  api.use((_req, res, next) => {
    // Answers belong to one person, so nothing between them and the server may keep a copy.
    res.set("Cache-Control", "no-store");
    next();
  });
  api.use(sameOrigin(origin));
  // Demonstrations first: a request that says it belongs to one must never reach a real account.
  api.use(healthRoutes, visitorRoutes(visitors, secureCookies));
  api.use(sessionRoutes(db, access, secureCookies, visitors !== undefined));
  api.use(requireSession(db, access, secureCookies));
  const agent = {
    interpret: interpret ?? interpretPhrases,
    hasModel: interpret !== undefined,
    transcribe,
    dailyLimit,
  };
  // Not part of `workspaceApi`, which also serves the demonstrations of visitors.
  if (files) api.use(orderExchangeRoutes(db, tenantId, files));
  // Real people can bring in real orders. The demo accounts have only those that MySide made up.
  const hasMadeUpRecords = identity === undefined;
  api.use(
    workspaceApi({
      ...{ db, tenantId, agent, preferences, analysis, voices, hasMadeUpRecords, memoryIndex },
    }),
  );
  app.use("/api", api);

  if (webDistDir) app.use(webApp(webDistDir));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
