import {
  CompleteTrayResponseSchema,
  type CompleteTrayRequest,
  type CompleteTrayResponse,
  type MeResponse,
} from "@myside/contracts";
import { performOnce } from "../../infrastructure/actions.js";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import { assertPermission } from "../../middleware/session.js";
import {
  completePortions,
  ordersResponse,
  readOrders,
  readRecordsVersion,
} from "../orders/orders.service.js";
import { allocateTrays } from "./allocate.js";

/** Records a completed batch. The quantities come from the server's own allocation, not the request. */
export function completeTray(
  db: Database,
  person: MeResponse,
  request: CompleteTrayRequest,
): CompleteTrayResponse {
  assertPermission(person, "trays.complete");
  return performOnce(db, person.user.id, request, CompleteTrayResponseSchema, () => {
    if (readRecordsVersion(db) !== request.expectedRecordsVersion) {
      throw new HttpError("STALE_VERSION", "The orders have changed");
    }
    const tray = allocateTrays(readOrders(db), request.capacity).find(
      ({ number }) => number === request.trayNumber,
    );
    if (!tray) throw new HttpError("NOT_FOUND", "There is no such batch");
    completePortions(db, tray);
    return { actionId: request.actionId, completed: tray, orders: ordersResponse(db) };
  });
}
