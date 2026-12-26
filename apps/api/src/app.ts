import express, { type Express } from "express";
import { webApp } from "./infrastructure/web-app.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { healthRoutes } from "./modules/health/health.routes.js";
import { ordersRoutes } from "./modules/orders/orders.routes.js";

export interface AppOptions {
  /** Directory of the built web app. Omit to serve the API only. */
  webDistDir?: string | undefined;
}

export function createApp({ webDistDir }: AppOptions = {}): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "100kb" }));

  app.use("/api", healthRoutes, ordersRoutes, notFound);

  if (webDistDir) app.use(webApp(webDistDir));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
