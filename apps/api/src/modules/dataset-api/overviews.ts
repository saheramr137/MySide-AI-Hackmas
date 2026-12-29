import type { Database } from "../../infrastructure/database.js";
import type { DatasetAnalysis, Discovered } from "./analysis.js";
import { accessTo, type FoundDataset } from "./store.js";

/*
 * What stands out in a dataset, kept for a short time. Reading a large table stops the server from answering anyone else, and
 * a page asks for the same thing several times. Only the finished answer for one person is kept, never the records, and only
 * in memory. It gives nobody access: that is looked up first, each time, and the answer is found by what was looked up.
 */

const KEEP_MS = 15 * 60 * 1000;
/** Letters, of everything that one workspace keeps. A letter takes up to two bytes. */
const MAX_KEPT = 2_000_000;

export interface Overviews {
  /** Null if this person can use nothing of it, or if it cannot be read. */
  of: (found: FoundDataset) => Discovered | null;
  /** For everybody. Nothing old would be found anyway, but what was deleted or replaced must not stay in memory either. */
  forget: (datasetId: string) => void;
}

export function keepOverviews(
  db: Database,
  engine: () => DatasetAnalysis,
  /** Counts an overview before it is calculated, or refuses it. */
  count: (userId: string) => void,
): Overviews {
  /** As text, so that nobody can change what the next one gets. The one that was used last is at the end. */
  const kept = new Map<string, { datasetId: string; text: string; until: number }>();

  function keep(key: string, datasetId: string, overview: Discovered): void {
    const text = JSON.stringify(overview);
    // Before anything is touched, or it would push out everything else and then itself.
    if (key.length + text.length > MAX_KEPT) return;
    kept.set(key, { datasetId, text, until: Date.now() + KEEP_MS });
    let size = 0;
    for (const [one, { text }] of kept) size += one.length + text.length;
    for (const [oldest, { text }] of kept) {
      if (size <= MAX_KEPT) break;
      kept.delete(oldest);
      size -= oldest.length + text.length;
    }
  }

  return {
    of(found) {
      for (const [key, { until }] of kept) if (until <= Date.now()) kept.delete(key);
      const { person, row } = found;
      // Who asks, with every role, and all that is stored about the dataset besides its records: version, policy, columns and
      // how they are read. The records of a version never change. Both languages are in the answer.
      const key = JSON.stringify([person, row]);
      const known = kept.get(key);
      if (known) {
        kept.delete(key);
        kept.set(key, known);
        return JSON.parse(known.text) as Discovered;
      }
      const { discover } = engine();
      count(person.userId);
      // Nothing waits in here, so requests that come together calculate it once.
      const overview = discover(accessTo(db, found));
      if (overview) keep(key, row.id, overview);
      return overview;
    },
    forget(datasetId) {
      for (const [key, one] of kept) if (one.datasetId === datasetId) kept.delete(key);
    },
  };
}
