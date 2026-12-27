import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import type { MeResponse } from "@myside/contracts";
import { test as base, type BrowserContext } from "@playwright/test";
import { apiPort, vitePort } from "./ports";

export { expect } from "@playwright/test";

export interface AppOptions {
  /** How the web app is served: by Vite, which passes /api on, or built and served by the API. */
  served: "dev-proxy" | "production";
  /** Who is signed in when a test starts. */
  as: MeResponse["role"] | null;
}

export const signIn = (context: BrowserContext, role: MeResponse["role"]) =>
  context.request.post("/api/session", { data: { userId: `user-${role}` } });

const SERVER = join(import.meta.dirname, "../../../api/dist/server.js");

/** Starts the real API with a new database for each test, and signs a person in. */
export const test = base.extend<AppOptions & { api: void }>({
  served: ["production", { option: true }],
  as: ["owner", { option: true }],

  baseURL: async ({ served }, use, { parallelIndex }) => {
    const port = served === "production" ? apiPort(parallelIndex) : vitePort(parallelIndex);
    await use(`http://127.0.0.1:${port}`);
  },

  api: [
    // eslint-disable-next-line no-empty-pattern -- Playwright requires the destructuring
    async ({}, use, { parallelIndex }) => {
      const port = String(apiPort(parallelIndex));
      const server = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", SERVER], {
        env: { ...process.env, HOST: "127.0.0.1", PORT: port, DATABASE_PATH: ":memory:" },
        stdio: ["ignore", "pipe", "inherit"],
      });
      const exited = once(server, "exit");
      const started = await Promise.race([
        once(server.stdout, "data").then(() => true),
        exited.then(() => false),
      ]);
      if (!started) throw new Error(`The API did not start on port ${port}`);
      await use();
      server.kill();
      await exited;
    },
    { auto: true },
  ],

  // Playwright sets up `api` first, because it is automatic.
  context: async ({ context, as }, use) => {
    if (as) await signIn(context, as);
    await use(context);
  },
});
