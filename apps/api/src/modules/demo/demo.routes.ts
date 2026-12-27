import { ResetDemoRequestSchema } from "@myside/contracts";
import { Router } from "express";
import type { Database } from "../../infrastructure/database.js";
import { personOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { resetOnce } from "./reset.js";

export function demoRoutes(db: Database): Router {
  const router = Router();
  router.post("/demo/reset", (req, res) => {
    const request = parseInput(ResetDemoRequestSchema, req.body);
    res.json(resetOnce(db, personOf(req), request));
  });
  return router;
}
