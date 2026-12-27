import { z } from "zod";

// `KEY=` in an env file means "unset", so defaults apply.
const emptyAsUnset = (value: unknown) => (value === "" ? undefined : value);

const EnvSchema = z.object({
  /** A secret. Without it, the agent has no model. */
  GEMINI_API_KEY: z.preprocess(emptyAsUnset, z.string().trim().min(1).optional()),
  GEMINI_MODEL: z.preprocess(emptyAsUnset, z.string().trim().min(1).optional()),
  HOST: z.preprocess(emptyAsUnset, z.string().default("127.0.0.1")),
  PORT: z.preprocess(emptyAsUnset, z.coerce.number().int().min(1).max(65535).default(3000)),
});
export type Env = z.infer<typeof EnvSchema>;

/** Fails fast at startup. The message names variables but never prints their values. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Invalid environment variables: ${names.join(", ")}`);
  }
  return result.data;
}
