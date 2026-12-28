import type { Database } from "../../infrastructure/database.js";
import type { Memory, MemoryStore } from "./memory.js";

const about = ({ preference }: Pick<Memory, "preference">) =>
  preference.key === "sort" ? `sort:${preference.source}` : preference.key;

/** The authoritative memories. A search index may hold a copy, and nothing here waits for it. */
export function sqliteMemories(db: Database): MemoryStore {
  return {
    list: ({ tenantId, userId }) =>
      db
        .prepare(
          `SELECT id, version, tenant_id AS tenantId, user_id AS userId, workspace, preference,
             situation AS "when", origin, confirmed_at AS confirmedAt
           FROM memories WHERE tenant_id = ? AND user_id = ? ORDER BY confirmed_at, id`,
        )
        .all(tenantId, userId)
        // `readMemories` checks each one, and leaves out what it cannot read.
        .map((row) => ({ ...row, preference: parseJson(row.preference) })),

    // One statement each. The unique index refuses a second memory in the same place.
    replace({ tenantId, userId }, previous, next) {
      const values = next && [
        next.id,
        next.version,
        next.workspace,
        about(next),
        JSON.stringify(next.preference),
        next.when,
        next.origin,
        next.confirmedAt,
      ];
      const stored = previous && [previous.id, previous.version];
      if (values && stored) {
        const { changes } = db
          .prepare(
            `UPDATE OR IGNORE memories SET id = ?, version = ?, workspace = ?, about = ?, preference = ?,
               situation = ?, origin = ?, confirmed_at = ?
             WHERE tenant_id = ? AND user_id = ? AND id = ? AND version = ?`,
          )
          .run(...values, tenantId, userId, ...stored);
        return changes === 1;
      }
      if (values) {
        const { changes } = db
          .prepare(
            `INSERT INTO memories
               (id, version, workspace, about, preference, situation, origin, confirmed_at, tenant_id, user_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
          )
          .run(...values, tenantId, userId);
        return changes === 1;
      }
      if (!stored) return true;
      const { changes } = db
        .prepare(
          "DELETE FROM memories WHERE tenant_id = ? AND user_id = ? AND id = ? AND version = ?",
        )
        .run(tenantId, userId, ...stored);
      return changes === 1;
    },
  };
}

function parseJson(text: unknown): unknown {
  try {
    return JSON.parse(String(text));
  } catch {
    return undefined;
  }
}
