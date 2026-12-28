import { z } from "zod";
import { AssessedViewSchema, canApply } from "./assessed-view.js";
import { MemorySuggestionSchema } from "./memory.js";
import { ActionIdSchema, ClockTimeSchema, VersionSchema } from "./primitives.js";
import { WorkspaceIdSchema } from "./view-spec.js";

/**
 * GET /api/view?workspace=orders, and the answer to POST /api/view/apply. The signed-in person's own
 * view, assessed again on every read: a view that was safe when applied can gain a risk with time.
 */
export const ViewResponseSchema = z
  .strictObject({
    workspace: WorkspaceIdSchema,
    viewVersion: VersionSchema,
    recordsVersion: VersionSchema,
    clock: ClockTimeSchema,
    /** Null for the original view. */
    current: AssessedViewSchema.nullable(),
    /**
     * Proposed. The records have changed so that `current` may no longer be used as it is, and this is the nearest version that may.
     * It has been tested on the same records. Nothing uses it until the person says so: target "safer".
     */
    safer: AssessedViewSchema.optional(),
    /** Proposed. `current` is only for now, and the saved view is kept behind it. */
    temporary: z.literal(true).optional(),
    /** Proposed. Only in the answer to an apply: a choice that the person keeps making. */
    suggestion: MemorySuggestionSchema.optional(),
  })
  .refine(({ current, temporary }) => !temporary || current !== null, {
    message: "the original view is never temporary",
    path: ["temporary"],
  })
  .refine(({ current, safer }) => !safer || (current !== null && !canApply(current)), {
    message: "only a view that has become unsafe needs a safer version",
    path: ["safer"],
  })
  .refine(({ safer }) => !safer || canApply(safer), {
    message: "a safer version must be safe to apply",
    path: ["safer", "risks"],
  });
export type ViewResponse = z.infer<typeof ViewResponseSchema>;

/**
 * POST /api/view/apply. Changes only the signed-in person's view, never a record. It names a stored
 * preview and carries no view of its own, so nothing untested can be applied. The server assesses the
 * view again and answers UNSAFE_VIEW unless `canApply` allows it.
 */
export const ApplyViewRequestSchema = z.discriminatedUnion("target", [
  z.strictObject({
    target: z.literal("preview"),
    actionId: ActionIdSchema,
    expectedViewVersion: VersionSchema,
    previewId: z.string().min(1),
    option: z.enum(["requested", "alternative"]),
  }),
  z.strictObject({
    target: z.literal("original"),
    actionId: ActionIdSchema,
    expectedViewVersion: VersionSchema,
    workspace: WorkspaceIdSchema,
  }),
]);
export type ApplyViewRequest = z.infer<typeof ApplyViewRequestSchema>;

/** Proposed. Ends a temporary view and shows the saved one again. Without a temporary view, nothing changes. */
export const ReturnToSavedViewRequestSchema = z.strictObject({
  target: z.literal("saved"),
  actionId: ActionIdSchema,
  expectedViewVersion: VersionSchema,
  workspace: WorkspaceIdSchema,
});
export type ReturnToSavedViewRequest = z.infer<typeof ReturnToSavedViewRequestSchema>;

/**
 * Proposed. Uses the `safer` version of a view that has become unsafe. It carries no view: the server works it out again, and
 * refuses with STALE_VERSION if the view or the records are no longer those that the person has seen. A view for now stays one.
 */
export const UseSaferViewRequestSchema = z.strictObject({
  target: z.literal("safer"),
  actionId: ActionIdSchema,
  expectedViewVersion: VersionSchema,
  expectedRecordsVersion: VersionSchema,
  workspace: WorkspaceIdSchema,
});
export type UseSaferViewRequest = z.infer<typeof UseSaferViewRequestSchema>;

/**
 * Proposed. What POST /api/view/apply accepts once views can be temporary. It is apart from
 * `ApplyViewRequest` because the API takes any other target for a preview.
 */
export const PersonalApplyViewRequestSchema = z.discriminatedUnion("target", [
  ApplyViewRequestSchema,
  ReturnToSavedViewRequestSchema,
  UseSaferViewRequestSchema,
]);
export type PersonalApplyViewRequest = z.infer<typeof PersonalApplyViewRequestSchema>;
