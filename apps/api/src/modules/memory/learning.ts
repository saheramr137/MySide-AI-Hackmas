import {
  ViewSpecSchema,
  WORKSPACE_SOURCES,
  WorkspaceIdSchema,
  type MemorySuggestion,
  type WorkspaceId,
} from "@myside/contracts";
import { z } from "zod";
import type { Database } from "../../infrastructure/database.js";
import { suggestPreference, type Decision } from "./feedback.js";
import { preferencesOf, readMemories, type Owner } from "./memory.js";
import { sqliteMemories } from "./memory.store.js";
import { suggest } from "./suggestions.js";

/** Enough to notice a repeated choice between others. Older ones are deleted. */
const KEPT_DECISIONS = 20;

/** What a person's words can be about. */
export const AskedSchema = z.array(z.enum(["layout", "sort"])).max(2);

const DecisionSchema: z.ZodType<Decision> = z.object({
  workspace: WorkspaceIdSchema,
  before: ViewSpecSchema.nullable(),
  requested: ViewSpecSchema,
  asked: AskedSchema,
  applied: ViewSpecSchema.nullable(),
});

/**
 * Keeps an approved view and, if the person keeps making the same choice, suggests remembering it. Call it in
 * the transaction that applies the view, so that a repeated request does not count twice.
 */
export function learnFrom(db: Database, owner: Owner, decision: Decision): MemorySuggestion | null {
  const { workspace } = decision;
  const { userId } = owner;
  db.prepare("INSERT INTO view_decisions (user_id, workspace, decision) VALUES (?, ?, ?)").run(
    userId,
    workspace,
    JSON.stringify(decision),
  );
  db.prepare(
    `DELETE FROM view_decisions WHERE user_id = ? AND workspace = ? AND position NOT IN (
       SELECT position FROM view_decisions WHERE user_id = ? AND workspace = ?
       ORDER BY position DESC LIMIT ${KEPT_DECISIONS})`,
  ).run(userId, workspace, userId, workspace);

  const change = suggestPreference(
    db
      .prepare(
        "SELECT decision FROM view_decisions WHERE user_id = ? AND workspace = ? ORDER BY position",
      )
      .all(userId, workspace)
      // One from an older version of the views is no evidence any more.
      .flatMap((row) => DecisionSchema.safeParse(JSON.parse(String(row.decision))).data ?? []),
    workspace,
    readMemories(sqliteMemories(db), owner),
    declinedBy(db, owner, workspace),
  );
  return change && suggest(db, owner, { changes: [change], settings: null });
}

function declinedBy(db: Database, { userId }: Owner, workspace: WorkspaceId) {
  const schema = preferencesOf(WORKSPACE_SOURCES[workspace]);
  return db
    .prepare("SELECT preference FROM declined_suggestions WHERE user_id = ? AND workspace = ?")
    .all(userId, workspace)
    .flatMap((row) => schema.safeParse(JSON.parse(String(row.preference))).data ?? []);
}

/** After something is forgotten, the choices that led to it are no reason to suggest it again at once. */
export function forgetDecisions(db: Database, { userId }: Owner, workspace: WorkspaceId | null) {
  db.prepare(
    "DELETE FROM view_decisions WHERE user_id = ? AND workspace = ifnull(?, workspace)",
  ).run(userId, workspace);
}
