import type { MeResponse, OrdersResponse, ResetDemoRequest } from "@myside/contracts";
import { OrdersResponseSchema } from "@myside/contracts";
import { isExampleOrder } from "@myside/contracts/fixtures";
import { performOnce } from "../../infrastructure/actions.js";
import { transaction, type Database } from "../../infrastructure/database.js";
import { hasDemoAccounts, seedRecords } from "../../infrastructure/schema.js";
import { HttpError } from "../../middleware/errors.js";
import { assertPermission } from "../../middleware/session.js";
import { ordersResponse, readOrders } from "../orders/orders.service.js";
import { DEMO_IDS } from "../session/session.service.js";

/** For the command on the machine that has the database. */
export const resetDemonstration = (db: Database): void => transaction(db, () => resetRecords(db));

/** For someone with the permission. A repeated request does not undo what has been done since. */
export function resetOnce(
  db: Database,
  person: MeResponse,
  request: ResetDemoRequest,
): OrdersResponse {
  assertPermission(person, "demo.reset");
  const userId = person.user.id;
  return performOnce(db, userId, request, OrdersResponseSchema, () => {
    resetRecords(db, userId);
    return ordersResponse(db);
  });
}

/**
 * Returns the shared orders and tasks to the demo data, for everyone, and whoever asked to their original views of them, all at
 * once. Other people's views are tested again on the new records, like after any other change. The two demo accounts are nobody
 * in particular. Their views are part of the demonstration, so they go back together.
 *
 * Nothing else has to do with these examples, so it stays, also for whoever asked: data that was brought in, files that are not
 * confirmed yet, conversations and kept views of them, and preferences that were offered or confirmed. A view that was proposed
 * was tested on the records from before, so it goes.
 *
 * Versions go up and never back, so a screen that is still open cannot act on records it has not seen. Past actions are
 * kept, so that a late retry is not performed again.
 *
 * Only made-up orders can be replaced. One that came from outside, with the work already done for it, would be lost, so
 * a single one stops the whole reset. Whoever calls this has begun the transaction, so none can arrive in between.
 */
function resetRecords(db: Database, askedBy?: string): void {
  if (!hasDemoAccounts(db))
    throw new HttpError("RECORDS_PROTECTED", "This workspace has no demonstration to reset.");
  if (!readOrders(db).every(isExampleOrder)) {
    throw new HttpError(
      "RECORDS_PROTECTED",
      "There are imported orders, and a reset would delete them. Nothing was changed.",
    );
  }
  db.exec("DELETE FROM orders; DELETE FROM tasks;");
  seedRecords(db);
  db.exec("UPDATE records_version SET version = version + 1");

  for (const userId of !askedBy || DEMO_IDS.includes(askedBy) ? DEMO_IDS : [askedBy]) {
    for (const table of ["previews", "temporary_views", "view_decisions"]) {
      db.prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(userId);
    }
    db.prepare("UPDATE views SET version = version + 1, spec = NULL WHERE user_id = ?").run(userId);
  }
}
