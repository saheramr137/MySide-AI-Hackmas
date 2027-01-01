import { randomUUID } from "node:crypto";
import {
  LayoutSchema,
  ViewSpecSchema,
  WORKSPACE_SOURCES,
  WorkspaceIdSchema,
  type Layout,
  type ViewSpec,
  type WorkspaceId,
} from "@myside/contracts";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { HttpError } from "../../middleware/errors.js";

/*
 * What a person likes to see, once they have confirmed it. Only choices that a view already allows can be
 * remembered, so a memory can never grant access, hide a record or change a safety rule. Values that have
 * their own contract, such as the batch capacity, stay in `Preferences`.
 */

type Source = ViewSpec["source"];
type SortOf<View> = View extends ViewSpec
  ? { key: "sort"; source: View["source"]; sort: NonNullable<View["sort"]> }
  : never;

export type Preference = { key: "layout"; layout: Layout } | SortOf<ViewSpec>;

/** The preferences that these sources allow, taken from the canonical view schema. */
export function preferencesOf(sources: readonly Source[]): z.ZodType<Preference> {
  const sorts = ViewSpecSchema.options
    .filter((option) => sources.includes(option.shape.source.value))
    .map((option) =>
      z.strictObject({
        key: z.literal("sort"),
        source: option.shape.source,
        sort: option.shape.sort.unwrap(),
      }),
    );
  return z.union([
    z.strictObject({ key: z.literal("layout"), layout: LayoutSchema }),
    ...sorts,
  ]) as z.ZodType<Preference>;
}

/** When a preference applies, in the person's words, such as "when I plan my week". Data, never a rule. */
export const ConditionSchema = z.string().trim().min(1).max(100);

/** One confirmed preference. Nothing that is not confirmed is ever stored. */
export const MemorySchema = z
  .strictObject({
    id: z.string().min(1),
    /** Increases with each correction, so that an old copy can be recognized. */
    version: z.int().min(1),
    tenantId: z.string().min(1),
    userId: z.string().min(1),
    /** Null when the person approved it for every workspace. */
    workspace: WorkspaceIdSchema.nullable(),
    preference: preferencesOf(ViewSpecSchema.options.map((option) => option.shape.source.value)),
    /** Null when it always applies. */
    when: ConditionSchema.nullable(),
    /** `suggested` means that repeated choices led to it. The person confirmed it all the same. */
    origin: z.enum(["stated", "corrected", "suggested"]),
    confirmedAt: z.iso.datetime(),
  })
  .refine(({ workspace, preference }) => fits(preference, workspace), {
    message: "sorting belongs to a workspace that has the source",
    path: ["workspace"],
  });
export type Memory = z.infer<typeof MemorySchema>;

/** Sorting names the fields of one source, so it cannot apply everywhere. */
export const fits = (preference: Preference, workspace: WorkspaceId | null): boolean =>
  preference.key === "layout" ||
  (workspace !== null && WORKSPACE_SOURCES[workspace].includes(preference.source));

/** Whose memory it is. Both parts come from the session, never from a request or a model. */
export interface Owner {
  tenantId: string;
  userId: string;
}

/**
 * The authoritative records. The API area implements this in SQLite; every method is limited to the owner.
 */
export interface MemoryStore {
  list(owner: Owner): readonly unknown[];
  /**
   * Swaps one record for another as a single step: null adds or removes. Returns false, and changes
   * nothing, if `previous` is no longer stored in that version, or if another record has the same place
   * (`samePlace`).
   */
  replace(owner: Owner, previous: Memory | null, next: Memory | null): boolean;
}

/** The person's usable records. One that is unreadable or belongs to anyone else is left out. */
export function readMemories(store: MemoryStore, owner: Owner): Memory[] {
  return store.list(owner).flatMap((record) => {
    const { data } = MemorySchema.safeParse(record);
    return data && data.tenantId === owner.tenantId && data.userId === owner.userId ? [data] : [];
  });
}

type Place = Pick<Memory, "workspace" | "preference" | "when">;

/** Two preferences for the same choice in the same circumstances: only one of them can hold. */
export const samePlace = (one: Place, other: Place): boolean =>
  one.workspace === other.workspace &&
  one.when === other.when &&
  isAbout(one.preference, other.preference);

export const isAbout = (one: Preference, other: Preference): boolean =>
  one.key === "sort" && other.key === "sort" ? one.source === other.source : one.key === other.key;

/** What a view says about the choice that a preference is about, or undefined if it leaves it open. */
export const choiceIn = (view: ViewSpec, preference: Preference): unknown =>
  preference.key === "layout"
    ? view.layout
    : view.source === preference.source
      ? view.sort
      : undefined;

export const valueOf = (preference: Preference): unknown =>
  preference.key === "layout" ? preference.layout : preference.sort;

/** True when the view makes the choice differently. A view of another source does not make it at all. */
export const goesAgainst = (view: ViewSpec, preference: Preference): boolean =>
  (preference.key === "layout" || view.source === preference.source) &&
  !isDeepStrictEqual(choiceIn(view, preference), valueOf(preference));

/**
 * Which preferences hold when the person says nothing about them. The view in use comes first, because it
 * is what the person last chose and may be a temporary choice. Then a preference for this workspace, then
 * one for all of them. What the person says now comes before all of these; the agent sees to that.
 * One with a condition is never decided here.
 */
export function inUse(
  memories: readonly Memory[],
  workspace: WorkspaceId,
  currentView: ViewSpec | null,
): Memory[] {
  const always = memories.filter(
    (memory) =>
      memory.when === null && (memory.workspace === workspace || memory.workspace === null),
  );
  return always.filter(
    ({ workspace: scope, preference }) =>
      (currentView === null || isLeftOpen(currentView, preference)) &&
      (scope !== null ||
        !always.some((other) => other.workspace !== null && isAbout(other.preference, preference))),
  );
}

/** Whether a view is of other records. One of these records that is not sorted is unsorted by choice. */
const isLeftOpen = (view: ViewSpec, preference: Preference) =>
  preference.key === "sort" && view.source !== preference.source;

/** A change that the person has not confirmed yet. It has no effect until `confirmChange`. */
export type MemoryChange =
  | (Place & {
      action: "remember";
      origin: Memory["origin"];
      /** What it would replace. The person has to see this before they confirm. */
      replaces: Memory | null;
    })
  | { action: "forget"; memory: Memory };

/** Carries out a change that the person has confirmed. Refuses it if the records have moved on. */
export function confirmChange(
  store: MemoryStore,
  owner: Owner,
  change: MemoryChange,
): Memory | null {
  const previous = change.action === "forget" ? change.memory : change.replaces;
  const memories = readMemories(store, owner);
  const isCurrent =
    previous === null || memories.some((memory) => isDeepStrictEqual(memory, previous));
  let next: Memory | null = null;
  if (change.action === "remember") {
    const { workspace, preference, when, origin } = change;
    next = MemorySchema.parse({
      id: previous?.id ?? randomUUID(),
      version: (previous?.version ?? 0) + 1,
      ...{ tenantId: owner.tenantId, userId: owner.userId },
      ...{ workspace, preference, when, origin },
      confirmedAt: new Date().toISOString(),
    });
  }
  const isTaken = memories.some(
    (memory) => next && memory.id !== previous?.id && samePlace(memory, next),
  );
  if (!isCurrent || isTaken || !store.replace(owner, previous, next)) {
    throw new HttpError("STALE_VERSION", "What is remembered has changed since this was prepared");
  }
  return next;
}
