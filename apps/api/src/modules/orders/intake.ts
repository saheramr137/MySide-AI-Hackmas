import type { Order } from "@myside/contracts";
import type { Database } from "../../infrastructure/database.js";

/**
 * The one way in for new orders, wherever they come from. Call it in a transaction, with orders that `OrderSchema` has
 * accepted. An ID that exists already is refused with everything else, so whoever imports decides what to do about those first.
 * Nobody has to be told: every saved view is tested again on the new records the next time it is read.
 */
export function receiveOrders(db: Database, orders: readonly Readonly<Order>[]): void {
  if (orders.length === 0) return;
  const add = db.prepare(
    `INSERT INTO orders (position, id, customer, quantity, completed, pickup_time)
     VALUES ((SELECT ifnull(max(position), -1) + 1 FROM orders), ?, ?, ?, ?, ?)`,
  );
  for (const { id, customer, quantity, completed, pickupTime } of orders) {
    add.run(id, customer, quantity, completed, pickupTime);
  }
  db.exec("UPDATE records_version SET version = version + 1");
}
