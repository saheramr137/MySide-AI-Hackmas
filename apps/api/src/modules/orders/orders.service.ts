import type { OrdersResponse } from "@myside/contracts";
import { bakeryOrders, DEMO_CLOCK } from "@myside/contracts/fixtures";

// Synthetic demo data that never changes. MS-D03-01 replaces it with a database.
export function getOrders(): OrdersResponse {
  const orders = bakeryOrders.map((order) => ({ ...order }));
  return {
    demoClock: DEMO_CLOCK,
    recordsVersion: 1,
    orders,
    totalQuantity: orders.reduce((sum, order) => sum + order.quantity, 0),
  };
}
