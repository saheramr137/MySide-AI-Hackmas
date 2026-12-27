import { z } from "zod";
import { VersionSchema } from "./primitives.js";

/** Non-bakery record used to prove the renderer is generic. */
export const TaskSchema = z.strictObject({
  id: z.string().min(1),
  title: z.string().min(1),
  priority: z.enum(["normal", "urgent"]),
});
export type Task = z.infer<typeof TaskSchema>;

/** GET /api/tasks */
export const TasksResponseSchema = z.strictObject({
  recordsVersion: VersionSchema,
  tasks: z.array(TaskSchema),
});
export type TasksResponse = z.infer<typeof TasksResponseSchema>;
