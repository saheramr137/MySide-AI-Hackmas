import { OrdersResponseSchema } from "@myside/contracts";
import { Router } from "express";
import { readTransaction, type Database } from "../../infrastructure/database.js";
import { assertPermission, personOf } from "../../middleware/session.js";
import { ordersResponse } from "./orders.service.js";

export function ordersRoutes(db: Database): Router {
  const router = Router();
  router.get("/orders", (req, res) => {
    assertPermission(personOf(req), "orders.read");
    // Strict parsing guarantees no undeclared field reaches a client.
    res.json(OrdersResponseSchema.parse(readTransaction(db, () => ordersResponse(db))));
  });
  return router;
}
