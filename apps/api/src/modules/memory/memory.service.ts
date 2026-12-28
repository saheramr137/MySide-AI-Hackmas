import type { DecideMemoryRequest, ForgetMemoryRequest, MemoriesResponse } from "@myside/contracts";
import { z } from "zod";
import { performOnce } from "../../infrastructure/actions.js";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import { updatePreferences } from "../preferences/preferences.service.js";
import { sqlitePreferences } from "../preferences/preferences.store.js";
import { forgetDecisions } from "./learning.js";
import { confirmChange, readMemories, type Owner } from "./memory.js";
import { sqliteMemories } from "./memory.store.js";
import { declineSuggestions, takeSuggestion } from "./suggestions.js";

/**
 * All that is kept of a finished action. The answer itself is read again each time: stored answers would keep
 * a copy of what the person has asked to forget.
 */
const DoneSchema = z.strictObject({});

export function listMemories(db: Database, owner: Owner): MemoriesResponse {
  const memories = readMemories(sqliteMemories(db), owner);
  return {
    memories: memories.map(({ id, version, workspace, preference, when, confirmedAt }) => ({
      ...{ id, version, workspace, preference, when, confirmedAt },
    })),
  };
}

/** Carries out every change of a suggestion, or none. Rejecting saves no preference. */
export function decideMemory(
  db: Database,
  owner: Owner,
  request: DecideMemoryRequest,
): MemoriesResponse {
  performOnce(db, owner.userId, request, DoneSchema, () => {
    const pending = takeSuggestion(db, owner, request.suggestionId);
    if (request.decision === "reject") {
      declineSuggestions(db, owner, pending);
      return {};
    }
    const store = sqliteMemories(db);
    for (const change of pending.changes) {
      confirmChange(store, owner, change);
      if (change.action === "forget") forgetDecisions(db, owner, change.memory.workspace);
    }
    if (pending.settings) {
      updatePreferences(sqlitePreferences(db), owner.userId, pending.settings);
    }
    return {};
  });
  return listMemories(db, owner);
}

export function forgetMemory(
  db: Database,
  owner: Owner,
  request: ForgetMemoryRequest,
): MemoriesResponse {
  performOnce(db, owner.userId, request, DoneSchema, () => {
    const store = sqliteMemories(db);
    const memory = readMemories(store, owner).find(({ id }) => id === request.id);
    if (!memory) throw new HttpError("NOT_FOUND", "There is no such memory");
    if (memory.version !== request.expectedVersion || !store.replace(owner, memory, null)) {
      throw new HttpError("STALE_VERSION", "This has been corrected since it was read");
    }
    forgetDecisions(db, owner, memory.workspace);
    return {};
  });
  return listMemories(db, owner);
}
