import { z } from "zod";

/** 24-hour wall-clock time, "HH:MM". */
export const ClockTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Expected HH:MM");

/** PROVISIONAL, owner API. Contains no financial fields; strict so none can leak in. */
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

/** PROVISIONAL, owner API. GET /api/orders */
export const OrdersResponseSchema = z.strictObject({
  demoClock: ClockTimeSchema,
  orders: z.array(OrderSchema),
  totalQuantity: z.int().nonnegative(),
});
export type OrdersResponse = z.infer<typeof OrdersResponseSchema>;
