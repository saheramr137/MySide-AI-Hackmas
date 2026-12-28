import { z } from "zod";
import { ActionIdSchema } from "./primitives.js";

/**
 * POST /api/demo/reset, answered with `OrdersResponse`. Returns the synthetic records to their start and everyone
 * to the original views. Needs the permission "demo.reset". Confirmed preferences and memories are kept.
 * While there are orders that MySide did not make up, it is refused with RECORDS_PROTECTED and changes nothing.
 */
export const ResetDemoRequestSchema = z.strictObject({ actionId: ActionIdSchema });
export type ResetDemoRequest = z.infer<typeof ResetDemoRequestSchema>;

/**
 * POST /api/demo/order. Only in a visitor's demonstration: a made-up urgent order arrives, as it would from another system.
 * If it is there already, nothing changes. The answer is the shared orders.
 */
export const ArriveDemoOrderRequestSchema = z.strictObject({ actionId: ActionIdSchema });
export type ArriveDemoOrderRequest = z.infer<typeof ArriveDemoOrderRequestSchema>;

/**
 * A visitor's demonstration: a workspace with made-up records that belongs to one browser. POST /api/demo/start, without a
 * body, opens it and answers with `MeResponse` for the owner. DELETE /api/session deletes it.
 *
 * A request belongs to the demonstration only if this header names the role to act as, so that one browser can show both
 * at once. With the header, the server never looks at a real session. Without it, it never looks at a demonstration.
 */
export const DEMO_ROLE_HEADER = "x-myside-demo";
export const DemoRoleSchema = z.enum(["owner", "baker"]);
export type DemoRole = z.infer<typeof DemoRoleSchema>;
