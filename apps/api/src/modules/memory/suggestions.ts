import { randomUUID } from "node:crypto";
import {
  MemorySuggestionSchema,
  UpdatePreferencesRequestSchema,
  WorkspaceIdSchema,
  type MemorySuggestion,
} from "@myside/contracts";
import { z } from "zod";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import { ConditionSchema, MemorySchema, type MemoryChange, type Owner } from "./memory.js";

/** As long as a preview, because the two are often shown together. */
const KEEP_MS = 60 * 60 * 1000;

const { workspace, preference, origin } = MemorySchema.shape;

/** What would be done if the person confirms it: everything, or nothing. */
export const PendingChangesSchema = z
  .strictObject({
    changes: z.array(
      z.discriminatedUnion("action", [
        z.strictObject({
          action: z.literal("remember"),
          workspace,
          preference,
          when: ConditionSchema.nullable(),
          origin,
          replaces: MemorySchema.nullable(),
        }),
        z.strictObject({ action: z.literal("forget"), memory: MemorySchema }),
      ]),
    ),
    settings: UpdatePreferencesRequestSchema.nullable(),
  })
  .refine(({ changes, settings }) => changes.length > 0 || settings !== null, "nothing to change");
export type PendingChanges = z.infer<typeof PendingChangesSchema>;

/** Keeps the changes until the person decides, and returns what they are shown. Call it in a transaction. */
export function suggest(db: Database, owner: Owner, pending: PendingChanges): MemorySuggestion {
  const { changes, settings } = pending;
  const suggestionId = randomUUID();
  // Expired ones are kept for a second period, so that they are answered as expired.
  db.prepare("DELETE FROM memory_suggestions WHERE created_at < ?").run(Date.now() - 2 * KEEP_MS);
  db.prepare("INSERT INTO memory_suggestions VALUES (?, ?, ?, ?, ?)").run(
    suggestionId,
    owner.tenantId,
    owner.userId,
    JSON.stringify(PendingChangesSchema.parse({ changes, settings })),
    Date.now(),
  );
  return MemorySuggestionSchema.parse({
    suggestionId,
    changes: [
      ...changes.map(toShown),
      ...(settings ? [{ action: "set", settings: settings.changes }] : []),
    ],
  });
}

/** Without IDs, versions and owners. */
function toShown(change: MemoryChange) {
  if (change.action === "forget") {
    const { workspace, preference, when } = change.memory;
    return { action: "forget", workspace, preference, when };
  }
  const { action, workspace, preference, when, replaces } = change;
  return { action, workspace, preference, when, replaces: replaces?.preference ?? null };
}

/** Returns a suggestion once. Another person's is reported exactly like one that never existed. */
export function takeSuggestion(db: Database, owner: Owner, id: string): PendingChanges {
  const row = db
    .prepare(
      `DELETE FROM memory_suggestions WHERE id = ? AND tenant_id = ? AND user_id = ?
       RETURNING changes, created_at AS createdAt`,
    )
    .get(id, owner.tenantId, owner.userId) as { changes: string; createdAt: number } | undefined;
  if (!row) throw new HttpError("NOT_FOUND", "There is no such suggestion");
  if (row.createdAt < Date.now() - KEEP_MS) {
    throw new HttpError("PREVIEW_EXPIRED", "This suggestion is too old");
  }
  return PendingChangesSchema.parse(JSON.parse(row.changes));
}

/** Remembers that the person did not want a suggestion that was made from what they keep choosing. */
export function declineSuggestions(db: Database, { userId }: Owner, { changes }: PendingChanges) {
  const decline = db.prepare(
    "INSERT INTO declined_suggestions VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
  );
  for (const change of changes) {
    if (change.action === "forget" || change.origin !== "suggested") continue;
    const place = WorkspaceIdSchema.parse(change.workspace);
    decline.run(userId, place, JSON.stringify(change.preference));
  }
}
