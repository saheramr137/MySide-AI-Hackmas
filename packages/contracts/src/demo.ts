import { z } from "zod";
import { ActionIdSchema } from "./primitives.js";

/**
 * POST /api/demo/reset, answered with `OrdersResponse`. Returns the synthetic records to their start and everyone
 * to the original views. Needs the permission "demo.reset". Confirmed preferences and memories are kept.
 */
export const ResetDemoRequestSchema = z.strictObject({ actionId: ActionIdSchema });
export type ResetDemoRequest = z.infer<typeof ResetDemoRequestSchema>;
