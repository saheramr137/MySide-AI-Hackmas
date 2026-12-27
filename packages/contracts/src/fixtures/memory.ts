// Personal memory, with generic tasks. The contracts are proposed, not agreed: docs/contracts.md
import type {
  DecideMemoryRequest,
  ForgetMemoryRequest,
  MemoriesResponse,
  MemorySuggestion,
} from "../memory.js";
import type { PersonalPreviewResponse, Proposal } from "../preview.js";
import type { ReturnToSavedViewRequest, ViewResponse } from "../saved-view.js";
import { urgentTasksPreview } from "./previews.js";
import { DEMO_CLOCK } from "./records.js";

const cards = { key: "layout", layout: "cards" } as const;
const table = { key: "layout", layout: "table" } as const;
const urgentFirst = {
  key: "sort",
  source: "tasks",
  sort: { field: "priority", direction: "asc" },
} as const;

/** "I always prefer tables." */
export const rememberTables: MemorySuggestion = {
  suggestionId: "suggestion-tables",
  changes: [
    { action: "remember", workspace: "tasks", preference: table, when: null, replaces: null },
  ],
};

/** "Use cards in all my workspaces." */
export const rememberCardsEverywhere: MemorySuggestion = {
  suggestionId: "suggestion-everywhere",
  changes: [{ action: "remember", workspace: null, preference: cards, when: null, replaces: null }],
};

/** "Actually, I prefer cards." */
export const replaceTablesWithCards: MemorySuggestion = {
  suggestionId: "suggestion-replace",
  changes: [
    { action: "remember", workspace: "tasks", preference: cards, when: null, replaces: table },
  ],
};

/** "Forget my layout preference." */
export const forgetLayout: MemorySuggestion = {
  suggestionId: "suggestion-forget",
  changes: [{ action: "forget", workspace: "tasks", preference: cards, when: null }],
};

/** The answer to a request that is only about memory. */
export const memoryOnlyResponse: PersonalPreviewResponse = {
  status: "memory",
  suggestion: replaceTablesWithCards,
};

/** "What do you remember about me?" The interface then reads and shows the list. */
export const showMemoriesResponse: PersonalPreviewResponse = { status: "memory", suggestion: null };

export const storedMemories: MemoriesResponse = {
  memories: [
    {
      id: "memory-layout",
      version: 2,
      workspace: "tasks",
      preference: cards,
      when: null,
      confirmedAt: "2026-12-27T17:00:00Z",
    },
    {
      id: "memory-planning",
      version: 1,
      workspace: "tasks",
      preference: urgentFirst,
      when: "when I plan my week",
      confirmedAt: "2026-12-27T17:05:00Z",
    },
  ],
};

export const confirmReplacement: DecideMemoryRequest = {
  actionId: "7d0f3f0e-3b5c-4c39-9a51-0f6f0c1f2a03",
  suggestionId: replaceTablesWithCards.suggestionId,
  decision: "confirm",
};

export const forgetStoredLayout: ForgetMemoryRequest = {
  actionId: "7d0f3f0e-3b5c-4c39-9a51-0f6f0c1f2a04",
  id: "memory-layout",
  expectedVersion: 2,
};

/** "Show cards, urgent first, just this time." */
export const temporaryTasksPreview: Proposal = {
  ...urgentTasksPreview,
  previewId: "preview-temporary-tasks",
  temporary: true,
};

const tasksView: ViewResponse = {
  workspace: "tasks",
  viewVersion: 1,
  recordsVersion: 1,
  clock: DEMO_CLOCK,
  current: urgentTasksPreview.requested,
};

/** After `temporaryTasksPreview` was applied. The saved view is kept behind it. */
export const temporaryTasksView: ViewResponse = { ...tasksView, temporary: true };

export const returnToSavedView: ReturnToSavedViewRequest = {
  target: "saved",
  actionId: "7d0f3f0e-3b5c-4c39-9a51-0f6f0c1f2a05",
  expectedViewVersion: 1,
  workspace: "tasks",
};

/** The answer to the third time that the person chose cards. */
export const appliedViewWithSuggestion: ViewResponse = {
  ...tasksView,
  viewVersion: 3,
  suggestion: {
    suggestionId: "suggestion-learned",
    changes: [
      { action: "remember", workspace: "tasks", preference: cards, when: null, replaces: null },
    ],
  },
};
