import { transaction, type Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";

/** What costs money or uses up a provider's quota. Each is counted on its own. */
export type PaidService = "model" | "speech";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** More than a person needs, and far less than a program could send. */
const PER_MINUTE = 10;
const PER_DAY = 150;
/** An organization has at most 30 datasets, so this opens each of them once. */
const OVERVIEWS_PER_MINUTE = 30;
/** Somebody who tries one target after another asks for a calculation with every pause. Each takes about 25 ms with 5,000 records. */
const TRIES_PER_MINUTE = 120;
/** For everyone together, unless DAILY_REQUEST_LIMIT says otherwise. */
export const DEFAULT_DAILY_LIMIT = 500;

interface Limit {
  most: number;
  windowMs: number;
  /** For everyone together, and not for this person. */
  isShared?: boolean;
}

/**
 * Counts a request to a provider before it is sent, or refuses it. A failed or cancelled one still counts,
 * because it may have cost something. Kept in the database: a Sprite stops when idle, and would forget.
 */
export const countRequest = (
  db: Database,
  userId: string,
  service: PaidService,
  dailyLimit: number,
): void =>
  count(db, userId, service, [
    // The longest wait first, so that nobody is told to try again in a minute when that cannot help.
    { most: dailyLimit, windowMs: DAY_MS, isShared: true },
    { most: PER_DAY, windowMs: DAY_MS },
    { most: PER_MINUTE, windowMs: MINUTE_MS },
  ]);

/**
 * Counts a dataset before all of it is read, or refuses it. No provider takes part, but meanwhile the server answers nobody else.
 * What was kept from an earlier reading is not counted.
 */
export const countOverview = (db: Database, userId: string): void =>
  count(db, userId, "overview", [{ most: OVERVIEWS_PER_MINUTE, windowMs: MINUTE_MS }]);

/** The same for what somebody tries or changes on a page that they see already. Counted apart, so that trying locks nobody out of their data. */
export const countTry = (db: Database, userId: string): void =>
  count(db, userId, "try", [{ most: TRIES_PER_MINUTE, windowMs: MINUTE_MS }]);

function count(
  db: Database,
  userId: string,
  service: PaidService | "overview" | "try",
  limits: readonly Limit[],
): void {
  transaction(db, () => {
    const now = Date.now();
    db.prepare("DELETE FROM provider_requests WHERE requested_at <= ?").run(now - DAY_MS);

    // The newest requests in the window, of which the last allowed one says when there is room again.
    for (const { most, windowMs, isShared } of limits) {
      const row = db
        .prepare(
          `SELECT count(*) AS used, min(requested_at) AS first FROM (
             SELECT requested_at FROM provider_requests
             WHERE service = ? AND requested_at > ? AND user_id = ifnull(?, user_id)
             ORDER BY requested_at DESC LIMIT ?
           )`,
        )
        .get(service, now - windowMs, isShared ? null : userId, most) as {
        used: number;
        first: number | null;
      };
      if (row.used < most) continue;
      const wait = (row.first ?? now) + windowMs - now;
      throw new HttpError("RATE_LIMITED", "Too many requests. Try again later", {
        retryAfterSeconds: Math.max(1, Math.ceil(wait / 1000)),
      });
    }
    db.prepare("INSERT INTO provider_requests VALUES (?, ?, ?)").run(userId, service, now);
  });
}
