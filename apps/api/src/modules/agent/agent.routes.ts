import { PreviewRequestSchema } from "@myside/contracts";
import { Router } from "express";
import type { Database } from "../../infrastructure/database.js";
import { personOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { preview } from "./agent.service.js";
import type { Interpreter } from "./interpreter.js";

export function agentRoutes(db: Database, interpret: Interpreter): Router {
  const router = Router();
  router.post("/agent/preview", async (req, res) => {
    const request = parseInput(PreviewRequestSchema, req.body);
    res.json(await preview(db, interpret, personOf(req), request));
  });
  return router;
}
