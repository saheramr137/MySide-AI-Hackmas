import { z } from "zod";
import { ClockTimeSchema, VersionSchema } from "./primitives.js";

/** Contains no financial fields; strict so none can leak in. */
export const OrderSchema = z
  .strictObject({
    id: z.string().min(1),
    customer: z.string().min(1),
    quantity: z.int().positive(),
    completed: z.int().nonnegative(),
    pickupTime: ClockTimeSchema,
  })
  .refine((order) => order.completed <= order.quantity, {
    message: "completed cannot exceed quantity",
    path: ["completed"],
  });
export type Order = z.infer<typeof OrderSchema>;

/** GET /api/orders */
export const OrdersResponseSchema = z.strictObject({
  demoClock: ClockTimeSchema,
  /** Increases whenever any order changes. */
  recordsVersion: VersionSchema,
  orders: z.array(OrderSchema),
  totalQuantity: z.int().nonnegative(),
});
export type OrdersResponse = z.infer<typeof OrdersResponseSchema>;
