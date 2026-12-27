import { ApplyViewRequestSchema, ViewResponseSchema, WorkspaceIdSchema } from "@myside/contracts";
import { Router } from "express";
import { transaction, type Database } from "../../infrastructure/database.js";
import { personOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { applyView, viewResponse } from "./views.service.js";

export function viewsRoutes(db: Database): Router {
  const router = Router();
  router.get("/view", (req, res) => {
    const workspace = parseInput(WorkspaceIdSchema, req.query.workspace);
    const response = transaction(db, () => viewResponse(db, personOf(req), workspace));
    res.json(ViewResponseSchema.parse(response));
  });
  router.post("/view/apply", (req, res) => {
    const request = parseInput(ApplyViewRequestSchema, req.body);
    res.json(ViewResponseSchema.parse(applyView(db, personOf(req), request)));
  });
  return router;
}
