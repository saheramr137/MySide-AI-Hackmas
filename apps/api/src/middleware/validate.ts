import type { z } from "zod";
import { HttpError } from "./errors.js";

/** Parses untrusted input. The answer never repeats what was sent. */
export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new HttpError("BAD_REQUEST", "The request is not valid");
  return result.data;
}
