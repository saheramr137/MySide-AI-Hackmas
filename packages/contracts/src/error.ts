import { z } from "zod";

/** PROVISIONAL. Body of every non-2xx API response. */
export const ApiErrorResponseSchema = z.strictObject({
  error: z.strictObject({
    /** Stable, machine-readable, e.g. "NOT_FOUND". Clients must tolerate unknown codes. */
    code: z.string().min(1),
    /** Safe to show to a user; never contains internals. */
    message: z.string().min(1),
  }),
});
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;
