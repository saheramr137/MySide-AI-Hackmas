import type { OrdersResponse } from "@myside/contracts";
import { bakeryOrders, DEMO_CLOCK } from "@myside/contracts/fixtures";

// Synthetic demo data. API replaces this with the shared SQLite-backed service.
export function getOrders(): OrdersResponse {
  const orders = bakeryOrders.map((order) => ({ ...order }));
  return {
    demoClock: DEMO_CLOCK,
    orders,
    totalQuantity: orders.reduce((sum, order) => sum + order.quantity, 0),
  };
}
