import express, { Router, type Express } from "express";
import type { Database } from "./infrastructure/database.js";
import { webApp } from "./infrastructure/web-app.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { requireSession } from "./middleware/session.js";
import { agentRoutes } from "./modules/agent/agent.routes.js";
import type { Interpreter } from "./modules/agent/interpreter.js";
import { interpretPhrases } from "./modules/agent/phrases.js";
import { healthRoutes } from "./modules/health/health.routes.js";
import { ordersRoutes } from "./modules/orders/orders.routes.js";
import { preferencesRoutes } from "./modules/preferences/preferences.routes.js";
import type { PreferenceStore } from "./modules/preferences/preferences.service.js";
import { sessionRoutes } from "./modules/session/session.routes.js";
import { tasksRoutes } from "./modules/tasks/tasks.routes.js";
import { traysRoutes } from "./modules/trays/trays.routes.js";
import { viewsRoutes } from "./modules/views/views.routes.js";

export interface AppOptions {
  db: Database;
  /** Allows signing in as a demo account without a password. See `session.routes.ts`. */
  demoSignIn: boolean;
  /** Turns requests into views. Tests can replace it. */
  interpret?: Interpreter;
  /** Where confirmed preferences are kept. Without it, /api/preferences does not exist. */
  preferences?: PreferenceStore;
  /** Directory of the built web app. Omit to serve the API only. */
  webDistDir?: string | undefined;
}

export function createApp(options: AppOptions): Express {
  const { db, demoSignIn, interpret = interpretPhrases, preferences, webDistDir } = options;
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "100kb" }));

  const api = Router();
  api.use((_req, res, next) => {
    // Answers belong to one person, so nothing between them and the server may keep a copy.
    res.set("Cache-Control", "no-store");
    next();
  });
  api.use(healthRoutes, sessionRoutes(db, { demoSignIn }));
  api.use(requireSession(db));
  api.use(ordersRoutes(db), tasksRoutes(db), viewsRoutes(db), traysRoutes(db));
  if (preferences) api.use(preferencesRoutes(preferences));
  api.use(agentRoutes(db, interpret), notFound);
  app.use("/api", api);

  if (webDistDir) app.use(webApp(webDistDir));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
