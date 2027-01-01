import type { Order, OrdersResponse, Tray } from "@myside/contracts";
import { DEMO_CLOCK } from "@myside/contracts/fixtures";
import type { Database } from "../../infrastructure/database.js";

/** The demonstration always happens at this time, so its results can be repeated. */
export const currentClock = () => DEMO_CLOCK;

export function readRecordsVersion(db: Database): number {
  const row = db.prepare("SELECT version FROM records_version").get() as { version: number };
  return row.version;
}

export function readOrders(db: Database): Order[] {
  const rows = db
    .prepare(
      `SELECT id, customer, quantity, completed, pickup_time AS pickupTime
       FROM orders ORDER BY position`,
    )
    .all();
  return (rows as unknown as Order[]).map((row) => ({ ...row }));
}

export function ordersResponse(db: Database): OrdersResponse {
  const orders = readOrders(db);
  return {
    demoClock: currentClock(),
    recordsVersion: readRecordsVersion(db),
    orders,
    totalQuantity: orders.reduce((sum, order) => sum + order.quantity, 0),
  };
}

/** Marks a batch's units as completed. Call it in a transaction, so that no part can happen alone. */
export function completePortions(db: Database, { portions }: Tray): void {
  const update = db.prepare("UPDATE orders SET completed = completed + ? WHERE id = ?");
  for (const portion of portions) update.run(portion.quantity, portion.orderId);
  db.exec("UPDATE records_version SET version = version + 1");
}
