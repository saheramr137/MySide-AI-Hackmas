import type { Task } from "@myside/contracts";
import type { Database } from "../../infrastructure/database.js";

export function readTasks(db: Database): Task[] {
  const rows = db.prepare("SELECT id, title, priority FROM tasks ORDER BY position").all();
  return (rows as unknown as Task[]).map((row) => ({ ...row }));
}
