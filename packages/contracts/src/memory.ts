import { z } from "zod";
import { UpdatePreferencesRequestSchema } from "./account.js";
import { ActionIdSchema, VersionSchema } from "./primitives.js";
import {
  LayoutSchema,
  ViewSpecSchema,
  WORKSPACE_SOURCES,
  WorkspaceIdSchema,
  type Layout,
  type ViewSpec,
  type WorkspaceId,
} from "./view-spec.js";

type SortPreferenceOf<View> = View extends ViewSpec
  ? { key: "sort"; source: View["source"]; sort: NonNullable<View["sort"]> }
  : never;

/**
 * One choice that a view already allows. It can never name a permission, a hidden record or a risk. Every
 * source of `ViewSpec` is covered, with exactly the sorting that its views allow.
 */
export type PersonalPreference = { key: "layout"; layout: Layout } | SortPreferenceOf<ViewSpec>;
export const PersonalPreferenceSchema = z.union([
  z.strictObject({ key: z.literal("layout"), layout: LayoutSchema }),
  ...ViewSpecSchema.options.map(({ shape }) =>
    z.strictObject({ key: z.literal("sort"), source: shape.source, sort: shape.sort.unwrap() }),
  ),
]) as z.ZodType<PersonalPreference>;

const place = {
  /** Null for every workspace. */
  workspace: WorkspaceIdSchema.nullable(),
  preference: PersonalPreferenceSchema,
  /** The situation it is limited to, in the person's words. Null when it always applies. */
  when: z.string().trim().min(1).max(100).nullable(),
};

/** Sorting names the fields of one source, so it belongs to a workspace that shows that source. */
const fitsWorkspace = ({
  workspace,
  preference,
}: {
  workspace: WorkspaceId | null;
  preference: PersonalPreference;
}) =>
  preference.key === "layout" ||
  (workspace !== null && WORKSPACE_SOURCES[workspace].includes(preference.source));
const misplaced = {
  message: "sorting needs a workspace that shows its source",
  path: ["workspace"],
};

const isSameChoice = (one: PersonalPreference, other: PersonalPreference) =>
  one.key === "sort" && other.key === "sort" ? one.source === other.source : one.key === other.key;

/** What would change if the person confirms it. Always shown in full before they decide. */
export const MemoryChangeSchema = z.discriminatedUnion("action", [
  z
    .strictObject({
      action: z.literal("remember"),
      ...place,
      /** The preference that this one takes the place of, or null. */
      replaces: PersonalPreferenceSchema.nullable(),
    })
    .refine(fitsWorkspace, misplaced)
    .refine(({ preference, replaces }) => replaces === null || isSameChoice(preference, replaces), {
      message: "only a preference about the same choice can be replaced",
      path: ["replaces"],
    }),
  z.strictObject({ action: z.literal("forget"), ...place }).refine(fitsWorkspace, misplaced),
  /** A setting that has its own contract, such as the batch capacity. */
  z.strictObject({
    action: z.literal("set"),
    settings: UpdatePreferencesRequestSchema.shape.changes,
  }),
]);
export type MemoryChange = z.infer<typeof MemoryChangeSchema>;

/** Nothing of this is saved. The server keeps it under its ID until the person decides about all of it. */
export const MemorySuggestionSchema = z.strictObject({
  suggestionId: z.string().min(1),
  changes: z.array(MemoryChangeSchema).min(1),
});
export type MemorySuggestion = z.infer<typeof MemorySuggestionSchema>;

/** From 1, and one more with each correction. */
const memoryVersion = VersionSchema.min(1);

/** GET /api/memory, and the answer to both requests below. Only the signed-in person's own. */
export const MemoriesResponseSchema = z.strictObject({
  memories: z.array(
    z
      .strictObject({
        id: z.string().min(1),
        version: memoryVersion,
        ...place,
        confirmedAt: z.iso.datetime(),
      })
      .refine(fitsWorkspace, misplaced),
  ),
});
export type MemoriesResponse = z.infer<typeof MemoriesResponseSchema>;

/**
 * POST /api/memory/decide. It names a stored suggestion and carries no change of its own, so nothing can
 * be saved that the server did not suggest to this person.
 */
export const DecideMemoryRequestSchema = z.strictObject({
  actionId: ActionIdSchema,
  suggestionId: z.string().min(1),
  decision: z.enum(["confirm", "reject"]),
});
export type DecideMemoryRequest = z.infer<typeof DecideMemoryRequestSchema>;

/** GET and PUT /api/memory/copy: whether conditions may be copied to a service that searches them. */
export const MemoryCopyResponseSchema = z.strictObject({
  /** Whether this server has such a service at all. */
  isOffered: z.boolean(),
  isAllowed: z.boolean(),
  /** How many entries still have to be removed there. They are not searched any more. */
  removing: z.int().min(0),
});
export type MemoryCopyResponse = z.infer<typeof MemoryCopyResponseSchema>;
export const MemoryCopyRequestSchema = z.strictObject({ isAllowed: z.boolean() });
export type MemoryCopyRequest = z.infer<typeof MemoryCopyRequestSchema>;

/** POST /api/memory/forget. Refused with STALE_VERSION if the memory was corrected since it was read. */
export const ForgetMemoryRequestSchema = z.strictObject({
  actionId: ActionIdSchema,
  id: z.string().min(1),
  expectedVersion: memoryVersion,
});
export type ForgetMemoryRequest = z.infer<typeof ForgetMemoryRequestSchema>;
