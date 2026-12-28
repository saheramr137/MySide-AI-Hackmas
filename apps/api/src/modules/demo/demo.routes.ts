import { ArriveDemoOrderRequestSchema, ResetDemoRequestSchema } from "@myside/contracts";
import { Router } from "express";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import { personOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { arriveOnce } from "./incoming-order.js";
import { resetOnce } from "./reset.js";

export function demoRoutes(db: Database): Router {
  const router = Router();
  router.post("/demo/reset", (req, res) => {
    const request = parseInput(ResetDemoRequestSchema, req.body);
    res.json(resetOnce(db, personOf(req), request));
  });
  router.post("/demo/order", (req, res) => {
    const person = personOf(req);
    // Never among the records of real accounts, which have real sources.
    if (!person.demo) throw new HttpError("NOT_FOUND", "Not found");
    res.json(arriveOnce(db, person, parseInput(ArriveDemoOrderRequestSchema, req.body)));
  });
  return router;
}
