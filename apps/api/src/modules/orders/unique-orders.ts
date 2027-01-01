import type { Order } from "@myside/contracts";

/**
 * Refuses records in which two orders share an ID. Results are reported per order ID, so a duplicate
 * could pass urgent work off as work that is due later. An order split over batches is not a duplicate:
 * its portions come from one record.
 */
export function assertUniqueOrders(orders: readonly Pick<Order, "id">[]): void {
  if (new Set(orders.map((order) => order.id)).size !== orders.length) {
    throw new Error("order IDs must be unique");
  }
}
