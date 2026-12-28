import type { PreviewRequest } from "@myside/contracts";
import { z } from "zod";
import { AskedSchema } from "../memory/learning.js";
import { PendingChangesSchema } from "../memory/suggestions.js";
import { HttpError } from "../../middleware/errors.js";
import type { Assistant, AssistantContext } from "./assistant.js";

/** An interpreter has its own, shorter limits. This one only keeps a request from waiting forever. */
export const INTERPRETER_DEADLINE_MS = 60_000;

/** As long as a request may be, because a choice is sent back as the next request. */
const TextSchema = z.string().trim().min(1).max(500);

/** Changes that are only suggested, or a wish to see what is remembered. */
const MemoryAnswerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("changes"), ...PendingChangesSchema.shape }),
  z.object({ kind: z.literal("list") }),
]);

/** What an interpreter may answer. Views stay unknown here: `preview` checks them for its workspace. */
const InterpretationSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("view"),
    view: z.unknown(),
    alternative: z.unknown().optional(),
    memory: MemoryAnswerSchema.nullish(),
    asked: AskedSchema.optional(),
    temporary: z.boolean().optional(),
  }),
  z.object({ kind: z.literal("memory"), memory: MemoryAnswerSchema }),
  z.object({
    kind: z.literal("question"),
    question: TextSchema,
    choices: z.array(TextSchema).max(4),
  }),
  z.object({
    kind: z.literal("failure"),
    reason: z.enum(["not_understood", "not_supported", "not_permitted"]),
  }),
]);
export type UntrustedInterpretation = z.infer<typeof InterpretationSchema>;

/**
 * Asks the interpreter once; repeating is its own decision. If it fails, hangs or answers something that
 * makes no sense, the person can try again. The log names the kind of error only: its message can hold
 * the request, the prompt or a provider's answer.
 */
export async function interpretSafely(
  interpret: Assistant,
  { request, workspace, locale }: PreviewRequest,
  context: AssistantContext,
  cancelled: AbortSignal,
): Promise<UntrustedInterpretation> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new DOMException("Too slow", "TimeoutError")),
      INTERPRETER_DEADLINE_MS,
    );
  });
  try {
    // Only what the interface names, so that nothing added to a request reaches a model unnoticed.
    const answer = async () => interpret({ request, workspace, locale }, context, cancelled);
    return InterpretationSchema.parse(await Promise.race([answer(), deadline]));
  } catch (error) {
    console.error("Interpreting failed:", error instanceof Error ? error.name : typeof error);
    throw new HttpError("PROVIDER_UNAVAILABLE", "The assistant could not answer. Try again");
  } finally {
    clearTimeout(timer);
  }
}
