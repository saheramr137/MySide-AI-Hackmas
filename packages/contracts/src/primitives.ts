import { z } from "zod";

/** 24-hour wall-clock time, "HH:MM". */
export const ClockTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Expected HH:MM");

/** Minutes from `now` until `time` on the same day. Negative when `time` has passed. */
export function minutesUntil(time: string, now: string): number {
  return toMinutes(time) - toMinutes(now);
}

function toMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export const LocaleSchema = z.enum(["en", "ar"]);
export type Locale = z.infer<typeof LocaleSchema>;

/**
 * Counts changes to one thing: a person's view, their preferences, or the shared records. A request
 * sends the version it was based on, and is refused with STALE_VERSION if that is no longer current.
 */
export const VersionSchema = z.int().nonnegative();

/**
 * Chosen by the client, once per intended action, and reused when retrying it. The server performs an
 * action ID at most once and answers a repeat with the original result.
 */
export const ActionIdSchema = z.uuid();
