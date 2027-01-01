import {
  ExploreResponseSchema,
  FocusResponseSchema,
  type ExploreRequest,
  type ExploreResponse,
  type FocusContent,
  type FocusItem,
  type FocusResponse,
} from "@myside/contracts";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import type { DatasetAccess, Suggestion } from "../dataset-api/analysis.js";
import { today } from "../dataset-api/query.service.js";
import { accessTo, type FoundDataset, versionBefore } from "../dataset-api/store.js";
import { DatasetError } from "../datasets/dataset.js";
import type { DatasetProfile } from "../datasets/profile.js";
import { compareView, scopeOf } from "./contrast.js";
import { openDesk, type Desk, type Remembered } from "./desk.js";
import { exceptionsView } from "./exceptions.js";
import { recordsView } from "./listing.js";
import {
  breakdownsIn,
  dateIn,
  describeFocus,
  effectOf,
  flagsIn,
  measuresIn,
  nameOf,
  unitOf,
} from "./measures.js";
import { makePage, type Page } from "./page.js";
import { periodsOf, sayPeriod } from "./periods.js";
import { goalView } from "./progress.js";
import { inSituation, type Situation } from "./situations.js";
import { startersFor } from "./statement.js";
import { listFocus, type StoredFocus } from "./store.js";
import { timelineView } from "./timeline.js";
import { toWatchState } from "./watching.js";

/*
 * The page of one person about one dataset. It is calculated from the records of this moment with the access of this moment, and only the finished
 * result is kept for a short time.
 */

const KEEP_MS = 15 * 60 * 1000;
const MAX_KEPT = 30;
const PERIODS = { month: 24, quarter: 8, year: 5 } as const;

/** Everything about one person and one dataset that has to read the records. */
export interface Read {
  profile: DatasetProfile;
  page: Page;
}

/** What is there for one person, now. Records of an earlier version are only read for somebody who has seen them, or whose file it was. */
export function deskFor(
  db: Database,
  found: FoundDataset,
  remembered: readonly Remembered[],
): { desk: Desk; access: DatasetAccess } {
  const { row, summary } = found;
  const hasSeen = (version: number) =>
    summary.mine ||
    remembered.some(
      ({ watch }) => watch && (watch.checked === version || watch.before === version),
    );
  const before = row.version > 1 ? row.version - 1 : null;
  try {
    const access = accessTo(db, found);
    const desk = openDesk(
      access,
      remembered,
      today(),
      (version) => (hasSeen(version) ? versionBefore(db, found, version) : null),
      before !== null && hasSeen(before) ? before : null,
    );
    return { desk, access };
  } catch (error) {
    // Nothing that this person may use, or nothing that can be read. The rest of the page says so.
    if (!(error instanceof DatasetError)) throw error;
    throw new HttpError("NOT_FOUND", "There is no such dataset");
  }
}

export type Briefings = ReturnType<typeof keepBriefings>;
/** Kept for a short time, because a page asks for it several times. It is found by who asks, by the data, by the day and by all that is remembered. */
export function keepBriefings(
  db: Database,
  count: Record<"page" | "attempt", (userId: string) => void>,
) {
  const kept = new Map<string, { datasetId: string; text: string; until: number }>();
  return {
    /** Counts something that somebody tries, or refuses it, before the table is read. */
    countTry: count.attempt,
    /** `now` is the situation that the person is in, if they have said so. */
    of(found: FoundDataset, now: Situation | null = null): Read {
      const { person, row } = found;
      const remembered = inSituation(listFocus(db, person, row.id), now);
      const key = JSON.stringify([person, row, today(), remembered]);
      for (const [one, { until }] of kept) if (until <= Date.now()) kept.delete(one);
      const known = kept.get(key);
      if (known) return JSON.parse(known.text) as Read;
      count.page(person.userId);
      const { desk } = deskFor(db, found, remembered);
      const read: Read = { profile: desk.profile, page: makePage(desk, remembered) };
      kept.set(key, { datasetId: row.id, text: JSON.stringify(read), until: Date.now() + KEEP_MS });
      const [oldest] = kept.keys();
      if (kept.size > MAX_KEPT && oldest !== undefined) kept.delete(oldest);
      return read;
    },
    /** For everybody. What was deleted or replaced must not stay in memory. */
    forget(datasetId: string) {
      for (const [key, one] of kept) if (one.datasetId === datasetId) kept.delete(key);
    },
  };
}

export const itemOf = (
  { id, version, content, said, datasetId, confirmedAt, watch }: StoredFocus,
  title: string | null,
  profile?: DatasetProfile,
  problem: FocusItem["problem"] = null,
): FocusItem => ({
  ...{ id, version, content, said, problem },
  text: describeFocus(content, profile),
  effect: effectOf(content, profile),
  dataset: datasetId === null ? null : { id: datasetId, title: title ?? "" },
  isUsable: problem === null,
  watch: toWatchState(watch),
  confirmedAt: new Date(confirmedAt).toISOString(),
});

export function toResponse(
  { summary }: FoundDataset,
  { profile, page }: Read,
  remembered: readonly StoredFocus[],
  isPreview: boolean,
  /** What holds now, where that is something else than what is remembered. */
  inForce: readonly StoredFocus[] = remembered,
): FocusResponse {
  const look = inForce.find(({ content }) => content.kind === "look")?.content;
  const { briefing, goal, compare, exceptions, timeline, finding, layout, asks, problems } = page;
  const through = remembered.flatMap(({ content }) =>
    content.kind === "coverage" ? [content.through] : [],
  )[0];
  const range = dateIn(profile)?.range;
  return FocusResponseSchema.parse({
    version: summary.version,
    isPreview,
    items: remembered.map((one) => itemOf(one, summary.title, profile, problems[one.id] ?? null)),
    look: look?.kind === "look" ? look.prefer : "charts",
    coverage: { through: through ?? null, asks },
    ...{ briefing, goal, compare, exceptions, timeline, finding, layout, situation: null },
    starters: startersFor(profile),
    options: {
      measures: measuresIn(profile).map((measure) => ({
        measure,
        text: nameOf(measure, profile),
        unit: unitOf(profile, measure),
      })),
      flags: flagsIn(profile).map(({ name }) => ({
        field: name,
        unit: unitOf(profile, { op: "sum", field: name }),
      })),
      breakdowns: breakdownsIn(profile).map(({ name }) => name),
      periods: range
        ? (["month", "quarter", "year"] as const).flatMap((every) =>
            periodsOf(range, every, PERIODS[every]).map((period) => ({
              ...{ every, period },
              name: sayPeriod(period),
            })),
          )
        : [],
    },
  });
}

/** One composition calculated in another way. Nothing is stored, and nothing that is watched changes. */
export function exploreFocus(
  db: Database,
  briefings: Briefings,
  found: FoundDataset,
  request: ExploreRequest,
): ExploreResponse {
  briefings.countTry(found.person.userId);
  const { desk } = deskFor(db, found, listFocus(db, found.person, found.row.id));
  const scope = scopeOf(desk);
  const made = make();
  if (!made) throw new HttpError("NOT_FOUND", "There is nothing like that to show");
  return ExploreResponseSchema.parse(made);

  function make(): object | null {
    switch (request.view) {
      case "goal": {
        const item = desk.of("goal").find(({ id }) => id === request.itemId);
        const goal = item && goalView(desk, item, scope.by, request.target);
        return goal ? { view: "goal", goal } : null;
      }
      case "exceptions": {
        const item = desk.of("flag").find(({ id }) => id === request.itemId);
        const exceptions = item && exceptionsView(desk, item, request.value);
        return exceptions ? { view: "exceptions", exceptions } : null;
      }
      case "compare": {
        const compare = compareView(desk, scope, request);
        return compare && { view: "compare", compare };
      }
      case "timeline": {
        const timeline = timelineView(desk, scope, request.measure);
        return "missing" in timeline ? null : { view: "timeline", timeline };
      }
      case "records": {
        const records = recordsView(desk, scope, request.subset, request.sort);
        return records && { view: "records", records };
      }
    }
  }
}

/** The questions in the briefing of this person. */
export const ownInsights = (briefings: Briefings, found: FoundDataset): readonly Suggestion[] =>
  briefings.of(found).page.insights;
export const isKind =
  <Kind extends FocusContent["kind"]>(kind: Kind) =>
  (one: StoredFocus): one is StoredFocus & { content: Extract<FocusContent, { kind: Kind }> } =>
    one.content.kind === kind;
