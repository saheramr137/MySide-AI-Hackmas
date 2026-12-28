import type { Order } from "@myside/contracts";
import type { Database } from "../../infrastructure/database.js";

/**
 * The one way in for new orders, wherever they come from. It takes orders that `OrderSchema` has accepted, and refuses to
 * work outside of a transaction: a failure in the middle would leave the first of them behind. An ID that exists already is
 * refused with everything else, so whoever imports decides what to do about those first.
 * Nobody has to be told: every saved view is tested again on the new records the next time it is read.
 */
export function receiveOrders(db: Database, orders: readonly Readonly<Order>[]): void {
  if (!db.isTransaction) throw new Error("Orders can only be received in a transaction");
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
