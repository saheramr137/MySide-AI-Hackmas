import { join } from "node:path";
import { z } from "zod";

// apps/api/data, from both src/ (tsx) and dist/ (node).
const DEFAULT_DATABASE = join(import.meta.dirname, "../../data/myside.db");

// `KEY=` in an env file means "unset", so defaults apply.
const emptyAsUnset = (value: unknown) => (value === "" ? undefined : value);

const EnvSchema = z.object({
  HOST: z.preprocess(emptyAsUnset, z.string().default("127.0.0.1")),
  PORT: z.preprocess(emptyAsUnset, z.coerce.number().int().min(1).max(65535).default(3000)),
  DATABASE_PATH: z.preprocess(emptyAsUnset, z.string().default(DEFAULT_DATABASE)),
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

/** True when only programs on this machine can connect. */
export const isLoopback = (host: string) => ["127.0.0.1", "::1", "localhost"].includes(host);
