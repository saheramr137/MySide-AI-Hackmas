import {
  PersonalApplyViewRequestSchema,
  ViewResponseSchema,
  WorkspaceIdSchema,
} from "@myside/contracts";
import { Router } from "express";
import { readTransaction, type Database } from "../../infrastructure/database.js";
import { personOf, type TenantOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { applyView, viewResponse } from "./views.service.js";

export function viewsRoutes(db: Database, tenantOf: TenantOf): Router {
  const router = Router();
  router.get("/view", (req, res) => {
    const workspace = parseInput(WorkspaceIdSchema, req.query.workspace);
    const response = readTransaction(db, () => viewResponse(db, personOf(req), workspace));
    res.json(ViewResponseSchema.parse(response));
  });
  router.post("/view/apply", (req, res) => {
    const request = parseInput(PersonalApplyViewRequestSchema, req.body);
    res.json(applyView(db, personOf(req), request, tenantOf(req)));
  });
  return router;
}
