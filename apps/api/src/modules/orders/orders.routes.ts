import { OrdersResponseSchema } from "@myside/contracts";
import { Router } from "express";
import { getOrders } from "./orders.service.js";

export const ordersRoutes = Router();

ordersRoutes.get("/orders", (_req, res) => {
  // Strict parsing guarantees no undeclared field reaches a client.
  res.json(OrdersResponseSchema.parse(getOrders()));
});
