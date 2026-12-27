import { TasksResponseSchema } from "@myside/contracts";
import { Router } from "express";
import type { Database } from "../../infrastructure/database.js";
import { readRecordsVersion } from "../orders/orders.service.js";
import { readTasks } from "./tasks.service.js";

export function tasksRoutes(db: Database): Router {
  const router = Router();
  router.get("/tasks", (_req, res) => {
    res.json(
      TasksResponseSchema.parse({ recordsVersion: readRecordsVersion(db), tasks: readTasks(db) }),
    );
  });
  return router;
}
