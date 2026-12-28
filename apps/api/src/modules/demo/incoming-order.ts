import type { ArriveDemoOrderRequest, MeResponse, OrdersResponse } from "@myside/contracts";
import { OrdersResponseSchema } from "@myside/contracts";
import { incomingOrder } from "@myside/contracts/fixtures";
import { performOnce } from "../../infrastructure/actions.js";
import type { Database } from "../../infrastructure/database.js";
import { receiveOrders } from "../orders/intake.js";
import { ordersResponse, readOrders } from "../orders/orders.service.js";

/** Stands in for the system that orders come from. What happens then is the same as for a real one. */
export function arriveOnce(
  db: Database,
  person: MeResponse,
  request: ArriveDemoOrderRequest,
): OrdersResponse {
  return performOnce(db, person.user.id, request, OrdersResponseSchema, () => {
    if (!readOrders(db).some(({ id }) => id === incomingOrder.id)) {
      receiveOrders(db, [incomingOrder]);
    }
    return ordersResponse(db);
  });
}
