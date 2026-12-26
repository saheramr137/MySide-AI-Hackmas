import { z } from "zod";

/** PROVISIONAL, owner Web. Non-bakery record used to prove the renderer is generic. */
export const TaskSchema = z.strictObject({
  id: z.string().min(1),
  title: z.string().min(1),
  priority: z.enum(["normal", "urgent"]),
});
export type Task = z.infer<typeof TaskSchema>;
