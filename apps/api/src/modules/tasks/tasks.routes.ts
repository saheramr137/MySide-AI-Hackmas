import { TasksResponseSchema } from "@myside/contracts";
import { Router } from "express";
import { readTransaction, type Database } from "../../infrastructure/database.js";
import { assertPermission, personOf } from "../../middleware/session.js";
import { readRecordsVersion } from "../orders/orders.service.js";
import { readTasks } from "./tasks.service.js";

export function tasksRoutes(db: Database): Router {
  const router = Router();
  router.get("/tasks", (req, res) => {
    assertPermission(personOf(req), "orders.read");
    const response = readTransaction(db, () => ({
      recordsVersion: readRecordsVersion(db),
      tasks: readTasks(db),
    }));
    res.json(TasksResponseSchema.parse(response));
  });
  return router;
}
