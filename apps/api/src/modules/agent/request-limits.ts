import { transaction, type Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";

/** What costs money or uses up a provider's quota. Each is counted on its own. */
export type PaidService = "model" | "speech";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** More than a person needs, and far less than a program could send. */
const PER_MINUTE = 10;
const PER_DAY = 150;
/** For everyone together, unless DAILY_REQUEST_LIMIT says otherwise. */
export const DEFAULT_DAILY_LIMIT = 500;

/**
 * Counts a request to a provider before it is sent, or refuses it. A failed or cancelled one still counts,
 * because it may have cost something. Kept in the database: a Sprite stops when idle, and would forget.
 */
export function countRequest(
  db: Database,
  userId: string,
  service: PaidService,
  dailyLimit: number,
): void {
  transaction(db, () => {
    const now = Date.now();
    db.prepare("DELETE FROM provider_requests WHERE requested_at <= ?").run(now - DAY_MS);

    // The newest requests in the window, of which the last allowed one says when there is room again.
    const refuseAfter = (limit: number, windowMs: number, person: string | null) => {
      const row = db
        .prepare(
          `SELECT count(*) AS used, min(requested_at) AS first FROM (
             SELECT requested_at FROM provider_requests
             WHERE service = ? AND requested_at > ? AND user_id = ifnull(?, user_id)
             ORDER BY requested_at DESC LIMIT ?
           )`,
        )
        .get(service, now - windowMs, person, limit) as { used: number; first: number | null };
      if (row.used < limit) return;
      const wait = (row.first ?? now) + windowMs - now;
      throw new HttpError("RATE_LIMITED", "Too many requests. Try again later", {
        retryAfterSeconds: Math.max(1, Math.ceil(wait / 1000)),
      });
    };
    // The longest wait first, so that nobody is told to try again in a minute when that cannot help.
    refuseAfter(dailyLimit, DAY_MS, null);
    refuseAfter(PER_DAY, DAY_MS, userId);
    refuseAfter(PER_MINUTE, MINUTE_MS, userId);

    db.prepare("INSERT INTO provider_requests VALUES (?, ?, ?)").run(userId, service, now);
  });
}
