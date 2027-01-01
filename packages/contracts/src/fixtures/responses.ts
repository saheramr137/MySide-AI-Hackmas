// One example of each remaining exchange, so that a consumer can start before its provider exists.
import type { MeResponse, PreferencesResponse, UpdatePreferencesRequest } from "../account.js";
import type { PreviewRequest, PreviewResponse } from "../preview.js";
import type { ApplyViewRequest, ViewResponse } from "../saved-view.js";
import type { CompleteTrayRequest, CompleteTrayResponse } from "../trays.js";
import { firstTrayOfSix, fullTraysPreview, saferTraysView } from "./previews.js";
import { exampleOrders, DEMO_CLOCK } from "./records.js";

export const owner: MeResponse = {
  user: { id: "user-owner", name: "Mona" },
  role: "owner",
  permissions: ["orders.read", "finance.read", "demo.reset", "datasets.import", "datasets.share"],
};

export const baker: MeResponse = {
  user: { id: "user-baker", name: "Omar" },
  role: "baker",
  permissions: ["orders.read", "trays.complete"],
};

/** A real account only. There is no demo account with this role. */
export const personal: MeResponse = {
  user: { id: "user-personal", name: "Salma" },
  role: "personal",
  permissions: ["datasets.import"],
};

export const previewRequest: PreviewRequest = {
  workspace: "orders",
  request: "Only show full batches",
  locale: "en",
};

export const questionResponse: PreviewResponse = {
  status: "question",
  previewId: "preview-question",
  question: "What would help most right now?",
  choices: ["Show the biggest orders first", "Only show full batches"],
};

export const failureResponse: PreviewResponse = { status: "failure", reason: "not_supported" };

export const applyAlternative: ApplyViewRequest = {
  target: "preview",
  actionId: "7d0f3f0e-3b5c-4c39-9a51-0f6f0c1f2a01",
  expectedViewVersion: 0,
  previewId: fullTraysPreview.previewId,
  option: "alternative",
};

export const originalView: ViewResponse = {
  workspace: "orders",
  viewVersion: 0,
  recordsVersion: 1,
  clock: DEMO_CLOCK,
  current: null,
};

/** The answer to `applyAlternative`. */
export const appliedView: ViewResponse = {
  ...originalView,
  viewVersion: 1,
  current: saferTraysView,
};

export const bakerPreferences: PreferencesResponse = {
  version: 1,
  preferences: { ovenCapacity: 6, locale: null },
};

export const updateOvenCapacity: UpdatePreferencesRequest = {
  expectedVersion: 1,
  changes: { ovenCapacity: 5 },
};

/** A2 */
export const completeFirstTray: CompleteTrayRequest = {
  actionId: "7d0f3f0e-3b5c-4c39-9a51-0f6f0c1f2a02",
  expectedRecordsVersion: 1,
  capacity: 6,
  trayNumber: 1,
};

export const firstTrayCompleted: CompleteTrayResponse = {
  actionId: completeFirstTray.actionId,
  completed: firstTrayOfSix,
  orders: {
    demoClock: DEMO_CLOCK,
    recordsVersion: 2,
    orders: exampleOrders.map((order) => ({
      ...order,
      completed: order.id === "sarah-001" ? 4 : 2,
    })),
    totalQuantity: 14,
  },
};
