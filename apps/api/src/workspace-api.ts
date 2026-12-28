import { Router } from "express";
import type { Database } from "./infrastructure/database.js";
import { notFound } from "./middleware/errors.js";
import { agentRoutes, type AgentServices } from "./modules/agent/agent.routes.js";
import { demoRoutes } from "./modules/demo/demo.routes.js";
import { memoryRoutes } from "./modules/memory/memory.routes.js";
import { ordersRoutes } from "./modules/orders/orders.routes.js";
import { preferencesRoutes } from "./modules/preferences/preferences.routes.js";
import type { PreferenceStore } from "./modules/preferences/preferences.service.js";
import { tasksRoutes } from "./modules/tasks/tasks.routes.js";
import { traysRoutes } from "./modules/trays/trays.routes.js";
import { viewsRoutes } from "./modules/views/views.routes.js";

export interface WorkspaceOptions {
  db: Database;
  tenantId: string;
  agent: AgentServices;
  preferences?: PreferenceStore | undefined;
}

/**
 * Everything that people can do with one set of records. The request must already belong to someone: see `personOf`.
 * It answers every request, so that none can go on to another set of records.
 */
export function workspaceApi({ db, tenantId, agent, preferences }: WorkspaceOptions): Router {
  const api = Router();
  api.use(ordersRoutes(db), tasksRoutes(db), viewsRoutes(db, tenantId), traysRoutes(db));
  api.use(memoryRoutes(db, tenantId), demoRoutes(db));
  if (preferences) api.use(preferencesRoutes(preferences));
  api.use(agentRoutes(db, tenantId, agent), notFound);
  return api;
}
