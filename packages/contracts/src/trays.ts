import { z } from "zod";
import { OrdersResponseSchema } from "./orders.js";
import { ActionIdSchema, ClockTimeSchema, VersionSchema } from "./primitives.js";

export const TrayCapacitySchema = z.int().min(1).max(48);

/** Some of the unbaked units of one order. */
export const OrderPortionSchema = z.strictObject({
  orderId: z.string().min(1),
  customer: z.string().min(1),
  quantity: z.int().positive(),
  pickupTime: ClockTimeSchema,
});
export type OrderPortion = z.infer<typeof OrderPortionSchema>;

/** One tray of an allocation. Trays are calculated from open orders and never stored. */
export const TraySchema = z
  .strictObject({
    /** Position in the full allocation, from 1. Hiding a tray does not renumber the others. */
    number: z.int().positive(),
    capacity: TrayCapacitySchema,
    /** Earliest pickup first. */
    portions: z.array(OrderPortionSchema).min(1),
  })
  .refine((tray) => sumQuantity(tray.portions) <= tray.capacity, {
    message: "a tray cannot hold more than its capacity",
    path: ["portions"],
  });
export type Tray = z.infer<typeof TraySchema>;

export function sumQuantity(portions: readonly Pick<OrderPortion, "quantity">[]): number {
  return portions.reduce((sum, { quantity }) => sum + quantity, 0);
}

/**
 * POST /api/trays/complete: an operational action, separate from anything that changes a view. The
 * server repeats the allocation for this capacity and version, so the client sends no quantities.
 */
export const CompleteTrayRequestSchema = z.strictObject({
  actionId: ActionIdSchema,
  expectedRecordsVersion: VersionSchema,
  capacity: TrayCapacitySchema,
  trayNumber: z.int().positive(),
});
export type CompleteTrayRequest = z.infer<typeof CompleteTrayRequestSchema>;

export const CompleteTrayResponseSchema = z.strictObject({
  actionId: ActionIdSchema,
  completed: TraySchema,
  /** The orders as they were straight after this action. */
  orders: OrdersResponseSchema,
});
export type CompleteTrayResponse = z.infer<typeof CompleteTrayResponseSchema>;
