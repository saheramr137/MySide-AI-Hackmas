import type { Order, OrderReport } from "@myside/contracts";
import { writeCsv } from "../../infrastructure/csv.js";
import { numberOf } from "./import.js";

/** Every order with what is completed and what is left. The same orders always give the same report. */
export const reportRows = (orders: readonly Order[]): OrderReport["rows"] =>
  orders.map(({ id, customer, quantity, completed, pickupTime }) => ({
    ...{ number: numberOf(id), customer, quantity, pickupTime },
    ...{ completed, left: quantity - completed },
  }));

const HEADER = ["order_id", "customer", "quantity", "completed", "left", "pickup_time"];

export const reportFile = (orders: readonly Order[]): Uint8Array =>
  writeCsv([
    HEADER,
    ...reportRows(orders).map((row) => [
      ...[row.number, row.customer, row.quantity, row.completed, row.left, row.pickupTime],
    ]),
  ]);
