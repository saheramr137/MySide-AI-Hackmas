import type { Preferences, PreferencesResponse, UpdatePreferencesRequest } from "@myside/contracts";
import { HttpError } from "../../middleware/errors.js";

/**
 * Where confirmed preferences are kept. SQLite is the only authoritative place; a search index may hold
 * a copy, and nothing here waits for it. The API area provides the implementation.
 */
export interface PreferenceStore {
  /** Null when this person has never confirmed anything. */
  read(userId: string): PreferencesResponse | null;
  /**
   * Saves version `expectedVersion + 1`, only if this person's version is still `expectedVersion`
   * (0 when nothing is stored). Compares and writes as one step, and returns false if it did not match.
   */
  replace(userId: string, expectedVersion: number, preferences: Preferences): boolean;
}

const NOTHING_CONFIRMED: PreferencesResponse = {
  version: 0,
  preferences: { ovenCapacity: null, locale: null },
};

export const readPreferences = (store: PreferenceStore, userId: string): PreferencesResponse =>
  store.read(userId) ?? NOTHING_CONFIRMED;

export function updatePreferences(
  store: PreferenceStore,
  userId: string,
  { expectedVersion, changes }: UpdatePreferencesRequest,
): PreferencesResponse {
  const current = readPreferences(store, userId);
  const preferences = { ...current.preferences, ...changes };
  if (current.version !== expectedVersion || !store.replace(userId, expectedVersion, preferences)) {
    throw new HttpError("STALE_VERSION", "Your preferences have changed since they were read");
  }
  return { version: expectedVersion + 1, preferences };
}
