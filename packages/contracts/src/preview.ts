import { z } from "zod";
import { AssessedViewSchema, canApply } from "./assessed-view.js";
import { MemorySuggestionSchema } from "./memory.js";
import { ClockTimeSchema, LocaleSchema, VersionSchema } from "./primitives.js";
import { WorkspaceIdSchema } from "./view-spec.js";

/** GET /api/agent/status. What this server has, so that the interface promises no more. */
export const AgentStatusSchema = z.strictObject({
  /** False when only set phrases are understood. */
  model: z.boolean(),
  /** False when requests can only be typed. */
  speech: z.boolean(),
});
export type AgentStatus = z.infer<typeof AgentStatusSchema>;

/** POST /api/agent/transcribe. The request body is the audio itself. */
export const TranscribeResponseSchema = z.strictObject({
  text: z.string().trim().min(1),
  /** Words in it that the service for speech was not sure of, so that the person can look at them first. */
  unsure: z.array(z.string().min(1)).optional(),
});
export type TranscribeResponse = z.infer<typeof TranscribeResponseSchema>;

/** POST /api/agent/preview. Never changes a view or a record. */
export const PreviewRequestSchema = z.strictObject({
  workspace: WorkspaceIdSchema,
  request: z.string().trim().min(1).max(500),
  locale: LocaleSchema,
  /** The question being answered, when this request answers one. */
  answersPreviewId: z.string().min(1).optional(),
});
export type PreviewRequest = z.infer<typeof PreviewRequestSchema>;

const previewId = z.string().min(1);

/** What a preview was calculated from. Applying it is refused if any of this has moved on. */
const basedOn = z.strictObject({
  viewVersion: VersionSchema,
  recordsVersion: VersionSchema,
  clock: ClockTimeSchema,
});

/**
 * The AI model could not be reached, and a set phrase was matched instead. The interface must say so: no AI answered.
 * What a view shows, hides and risks is calculated from the live records in either case.
 */
const withoutModel = z.literal(true).optional();

/** Proposed. Left out unless they apply, so a preview without them is what it always was. */
const personal = {
  /** A lasting change that was asked for with this view. It is decided separately from the view. */
  memory: MemorySuggestionSchema.optional(),
  /** Asked for only for now. Applying it must not replace the saved view. */
  temporary: z.literal(true).optional(),
  withoutModel,
};

export const PreviewResponseSchema = z.discriminatedUnion("status", [
  /** The request was unclear. Text is in the request's language. */
  z.strictObject({
    status: z.literal("question"),
    previewId,
    question: z.string().min(1),
    /** Ready-made answers; the person can also type their own. */
    choices: z.array(z.string().min(1)).max(4),
    withoutModel,
  }),
  z
    .strictObject({
      status: z.literal("success"),
      previewId,
      basedOn,
      requested: AssessedViewSchema,
      ...personal,
    })
    .refine(({ requested }) => requested.risks.length === 0, {
      message: "a view with risks is a warning",
      path: ["requested", "risks"],
    }),
  z
    .strictObject({
      status: z.literal("warning"),
      previewId,
      basedOn,
      /** What was asked for. It can be applied only if `canApply` allows it. */
      requested: AssessedViewSchema,
      /** A tested version that can be applied, or null when none was found. */
      alternative: AssessedViewSchema.nullable(),
      ...personal,
    })
    .refine(({ requested }) => requested.risks.length > 0, {
      message: "a view without risks is a success",
      path: ["requested", "risks"],
    })
    .refine(({ alternative }) => alternative === null || canApply(alternative), {
      message: "an alternative must be safe to apply",
      path: ["alternative", "risks"],
    }),
  /** Understood by the server, but there is nothing to propose. Outages are HTTP errors instead. */
  z.strictObject({
    status: z.literal("failure"),
    reason: z.enum(["not_understood", "not_supported", "not_permitted"]),
  }),
]);
export type PreviewResponse = z.infer<typeof PreviewResponseSchema>;
export type Proposal = Extract<PreviewResponse, { status: "success" | "warning" }>;

/**
 * Proposed. Every `PreviewResponse`, and one more: the request was only about memory, and understood. It is
 * apart because consumers take any other status for a view. `PreviewResponse` gets it once the web app
 * and the API handle it; until then the endpoint must not send it.
 */
export const PersonalPreviewResponseSchema = z.discriminatedUnion("status", [
  PreviewResponseSchema,
  z.strictObject({
    status: z.literal("memory"),
    /** Null when the person asked what is remembered: read GET /api/memory and show it. */
    suggestion: MemorySuggestionSchema.nullable(),
  }),
]);
export type PersonalPreviewResponse = z.infer<typeof PersonalPreviewResponseSchema>;
