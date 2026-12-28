import type { MeResponse, OrdersResponse, ResetDemoRequest } from "@myside/contracts";
import { OrdersResponseSchema } from "@myside/contracts";
import { isExampleOrder } from "@myside/contracts/fixtures";
import { performOnce } from "../../infrastructure/actions.js";
import { transaction, type Database } from "../../infrastructure/database.js";
import { seedRecords } from "../../infrastructure/schema.js";
import { HttpError } from "../../middleware/errors.js";
import { assertPermission } from "../../middleware/session.js";
import { ordersResponse, readOrders } from "../orders/orders.service.js";

/** For the command on the machine that has the database. */
export const resetDemonstration = (db: Database): void => transaction(db, () => resetRecords(db));

/** For someone with the permission. A repeated request does not undo what has been done since. */
export function resetOnce(
  db: Database,
  person: MeResponse,
  request: ResetDemoRequest,
): OrdersResponse {
  assertPermission(person, "demo.reset");
  return performOnce(db, person.user.id, request, OrdersResponseSchema, () => {
    resetRecords(db);
    return ordersResponse(db);
  });
}

/**
 * Returns the shared records to the demo data and everyone to the original views, all at once. Versions go
 * up and never back, so a screen that is still open cannot act on records it has not seen. Kept: past
 * actions, so that a late retry is not performed again, sign-ins, and what people have confirmed.
 *
 * Only made-up orders can be replaced. One that came from outside, with the work already done for it, would be lost, so
 * a single one stops the whole reset. Whoever calls this has begun the transaction, so none can arrive in between.
 */
function resetRecords(db: Database): void {
  if (!readOrders(db).every(isExampleOrder)) {
    throw new HttpError(
      "RECORDS_PROTECTED",
      "There are imported orders, and a reset would delete them. Nothing was changed.",
    );
  }
  db.exec(`
    DELETE FROM orders;
    DELETE FROM tasks;
    DELETE FROM previews;
    DELETE FROM temporary_views;
    DELETE FROM view_decisions;
    DELETE FROM memory_suggestions;
    DELETE FROM dataset_imports;
    DELETE FROM dataset_conversations;
  `);
  seedRecords(db);
  db.exec(`
    UPDATE records_version SET version = version + 1;
    UPDATE views SET version = version + 1, spec = NULL;
  `);
}
