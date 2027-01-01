import { Router } from "express";
import type { Database } from "./infrastructure/database.js";
import { hasDemoAccounts } from "./infrastructure/schema.js";
import { notFound } from "./middleware/errors.js";
import { tenantIn } from "./middleware/session.js";
import { agentRoutes, type AgentServices } from "./modules/agent/agent.routes.js";
import type { DatasetAnalysis } from "./modules/dataset-api/analysis.js";
import { datasetsRoutes } from "./modules/dataset-api/datasets.routes.js";
import { addExamples } from "./modules/dataset-api/examples.js";
import {
  countOverview,
  countTry,
  countRequest,
  DEFAULT_DAILY_LIMIT,
} from "./modules/agent/request-limits.js";
import { demoRoutes } from "./modules/demo/demo.routes.js";
import { memoryRoutes } from "./modules/memory/memory.routes.js";
import { ordersRoutes } from "./modules/orders/orders.routes.js";
import { preferencesRoutes } from "./modules/preferences/preferences.routes.js";
import type { PreferenceStore } from "./modules/preferences/preferences.service.js";
import type { MemoryIndex } from "./modules/memory/recall.js";
import { tasksRoutes } from "./modules/tasks/tasks.routes.js";
import type { SpeechServices } from "./modules/speech/speech.routes.js";
import { speechRoutes } from "./modules/speech/speech.routes.js";
import { traysRoutes } from "./modules/trays/trays.routes.js";
import { viewsRoutes } from "./modules/views/views.routes.js";

export interface WorkspaceOptions {
  db: Database;
  /** The workspace of everyone who does not have one of their own. */
  tenantId: string;
  agent: AgentServices;
  preferences?: PreferenceStore | undefined;
  /** Answers questions about datasets. Without it they can only be listed and imported. */
  analysis?: DatasetAnalysis | undefined;
  /** Those that may read made-up records aloud. Without any, only the person's own device can. */
  voices?: SpeechServices["providers"] | undefined;
  /** Whether MySide itself wrote every order and task here. Nothing about real ones is ever read aloud. */
  hasMadeUpRecords?: boolean | undefined;
  /** A search copy of conditions, for those who have allowed one. None until it is found. The demonstrations of visitors never get it. */
  memoryIndex?: (() => MemoryIndex | undefined) | undefined;
}

/**
 * Everything that people can do with one set of records. The request must already belong to someone: see `personOf`.
 * It answers every request, so that none can go on to another set of records.
 */
export function workspaceApi({
  db,
  tenantId,
  agent,
  preferences,
  analysis,
  voices = {},
  hasMadeUpRecords = false,
  memoryIndex,
}: WorkspaceOptions): Router {
  // Only here, and only for the shared workspace of a demonstration: one that belongs to a person starts empty.
  if (hasDemoAccounts(db)) addExamples(db, tenantId);
  const tenantOf = tenantIn(tenantId);
  const api = Router();
  api.use(ordersRoutes(db), tasksRoutes(db), viewsRoutes(db, tenantOf), traysRoutes(db));
  api.use(
    memoryRoutes(db, tenantOf, () => memoryIndex?.() !== undefined),
    demoRoutes(db),
  );
  api.use(
    datasetsRoutes(db, tenantOf, {
      ...{ analysis, memoryIndex },
      count: ({ user }) =>
        countRequest(db, user.id, "model", agent.dailyLimit ?? DEFAULT_DAILY_LIMIT),
      countOverview: (userId) => countOverview(db, userId),
      countTry: (userId) => countTry(db, userId),
    }),
  );
  api.use(
    speechRoutes(
      { db, tenantOf, analysis, hasMadeUpRecords },
      {
        providers: voices,
        count: ({ user }) =>
          countRequest(db, user.id, "speech", agent.dailyLimit ?? DEFAULT_DAILY_LIMIT),
      },
    ),
  );
  if (preferences) api.use(preferencesRoutes(preferences));
  api.use(agentRoutes(db, tenantOf, { ...agent, memoryIndex }), notFound);
  return api;
}
