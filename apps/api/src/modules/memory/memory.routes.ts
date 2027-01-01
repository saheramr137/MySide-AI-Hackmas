import {
  DecideMemoryRequestSchema,
  ForgetMemoryRequestSchema,
  MemoriesResponseSchema,
} from "@myside/contracts";
import { Router, type Request } from "express";
import type { Database } from "../../infrastructure/database.js";
import { personOf, type TenantOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { decideMemory, forgetMemory, listMemories } from "./memory.service.js";

/** Always the signed-in person's own. No request can name anyone else. */
export function memoryRoutes(db: Database, tenantOf: TenantOf): Router {
  const router = Router();
  const ownerOf = (req: Request) => ({ tenantId: tenantOf(req), userId: personOf(req).user.id });
  router.get("/memory", (req, res) => {
    res.json(MemoriesResponseSchema.parse(listMemories(db, ownerOf(req))));
  });
  router.post("/memory/decide", (req, res) => {
    const request = parseInput(DecideMemoryRequestSchema, req.body);
    res.json(MemoriesResponseSchema.parse(decideMemory(db, ownerOf(req), request)));
  });
  router.post("/memory/forget", (req, res) => {
    const request = parseInput(ForgetMemoryRequestSchema, req.body);
    res.json(MemoriesResponseSchema.parse(forgetMemory(db, ownerOf(req), request)));
  });
  return router;
}
