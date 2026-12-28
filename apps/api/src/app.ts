import express, { Router, type Express } from "express";
import type { Database } from "./infrastructure/database.js";
import { webApp } from "./infrastructure/web-app.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { sameOrigin } from "./middleware/same-origin.js";
import { requireSession } from "./middleware/session.js";
import { agentRoutes } from "./modules/agent/agent.routes.js";
import type { Assistant } from "./modules/agent/assistant.js";
import { interpretPhrases } from "./modules/agent/phrases.js";
import type { Transcriber } from "./modules/agent/transcriber.js";
import { demoRoutes } from "./modules/demo/demo.routes.js";
import { healthRoutes } from "./modules/health/health.routes.js";
import { memoryRoutes } from "./modules/memory/memory.routes.js";
import { ordersRoutes } from "./modules/orders/orders.routes.js";
import { preferencesRoutes } from "./modules/preferences/preferences.routes.js";
import type { PreferenceStore } from "./modules/preferences/preferences.service.js";
import type { IdentityProvider } from "./modules/session/identity-provider.js";
import { sessionRoutes } from "./modules/session/session.routes.js";
import { tasksRoutes } from "./modules/tasks/tasks.routes.js";
import { traysRoutes } from "./modules/trays/trays.routes.js";
import { viewsRoutes } from "./modules/views/views.routes.js";

export interface AppOptions {
  db: Database;
  /** The one organization that this server belongs to. Everyone who can sign in is one of its members. */
  tenantId?: string | undefined;
  /** Allows signing in as a demo account without a password. See `session.routes.ts`. */
  demoSignIn: boolean;
  /** Signs real people in. Without it, only demo accounts can be used, if they are allowed. */
  identity?: IdentityProvider | undefined;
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
  /** Directory of the built web app. Omit to serve the API only. */
  webDistDir?: string | undefined;
}

export function createApp(options: AppOptions): Express {
  const { db, demoSignIn, identity, origin, preferences, webDistDir } = options;
  const { tenantId = "demo", interpret, transcribe, dailyLimit } = options;
  const access = { demoSignIn, identity };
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
  api.use(healthRoutes, sessionRoutes(db, access, secureCookies));
  api.use(requireSession(db, access, secureCookies));
  api.use(ordersRoutes(db), tasksRoutes(db), viewsRoutes(db, tenantId), traysRoutes(db));
  api.use(memoryRoutes(db, tenantId), demoRoutes(db));
  if (preferences) api.use(preferencesRoutes(preferences));
  const agent = {
    interpret: interpret ?? interpretPhrases,
    hasModel: interpret !== undefined,
    transcribe,
    dailyLimit,
  };
  api.use(agentRoutes(db, tenantId, agent), notFound);
  app.use("/api", api);

  if (webDistDir) app.use(webApp(webDistDir));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
