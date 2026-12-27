import { PreferencesResponseSchema } from "@myside/contracts";
import type { Database } from "../../infrastructure/database.js";
import type { PreferenceStore } from "./preferences.service.js";

/** The authoritative preferences. Written only when a person confirms a change, never by a suggestion. */
export function sqlitePreferences(db: Database): PreferenceStore {
  return {
    read(userId) {
      const row = db
        .prepare(
          `SELECT version, oven_capacity AS ovenCapacity, locale FROM preferences WHERE user_id = ?`,
        )
        .get(userId);
      if (!row) return null;
      const { version, ...preferences } = row;
      return PreferencesResponseSchema.parse({ version, preferences });
    },

    // One statement each, so that no other server can write between comparing and saving.
    replace(userId, expectedVersion, { ovenCapacity, locale }) {
      const { changes } =
        expectedVersion === 0
          ? db
              .prepare("INSERT INTO preferences VALUES (?, 1, ?, ?) ON CONFLICT DO NOTHING")
              .run(userId, ovenCapacity, locale)
          : db
              .prepare(
                `UPDATE preferences SET version = version + 1, oven_capacity = ?, locale = ?
                 WHERE user_id = ? AND version = ?`,
              )
              .run(ovenCapacity, locale, userId, expectedVersion);
      return changes === 1;
    },
  };
}

/** Null when this person has confirmed no capacity. */
export const confirmedOvenCapacity = (db: Database, userId: string): number | null =>
  sqlitePreferences(db).read(userId)?.preferences.ovenCapacity ?? null;
