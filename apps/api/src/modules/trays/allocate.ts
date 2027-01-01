import type { Order, OrderPortion, Tray } from "@myside/contracts";
import { assertUniqueOrders } from "../orders/unique-orders.js";

/**
 * Fills batches with every unit still to complete, earliest due first. Orders due at the same time keep
 * the order they came in, so the same input always gives the same batches.
 */
export function allocateTrays(orders: readonly Readonly<Order>[], capacity: number): Tray[] {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new RangeError("capacity must be a positive whole number");
  }
  assertUniqueOrders(orders);
  const trays: Tray[] = [];
  let portions: OrderPortion[] = [];
  let free = capacity;

  const finishTray = () => {
    if (portions.length > 0) trays.push({ number: trays.length + 1, capacity, portions });
    portions = [];
    free = capacity;
  };

  // "HH:MM" sorts correctly as text, and toSorted is stable.
  for (const order of orders.toSorted((a, b) =>
    a.pickupTime < b.pickupTime ? -1 : a.pickupTime > b.pickupTime ? 1 : 0,
  )) {
    let left = order.quantity - order.completed;
    while (left > 0) {
      const quantity = Math.min(left, free);
      portions.push({
        orderId: order.id,
        customer: order.customer,
        quantity,
        pickupTime: order.pickupTime,
      });
      left -= quantity;
      free -= quantity;
      if (free === 0) finishTray();
    }
  }
  finishTray();
  return trays;
}
