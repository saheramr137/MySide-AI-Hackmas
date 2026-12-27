import { CompleteTrayRequestSchema, CompleteTrayResponseSchema } from "@myside/contracts";
import { Router } from "express";
import type { Database } from "../../infrastructure/database.js";
import { personOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { completeTray } from "./trays.service.js";

export function traysRoutes(db: Database): Router {
  const router = Router();
  router.post("/trays/complete", (req, res) => {
    const request = parseInput(CompleteTrayRequestSchema, req.body);
    res.json(CompleteTrayResponseSchema.parse(completeTray(db, personOf(req), request)));
  });
  return router;
}
