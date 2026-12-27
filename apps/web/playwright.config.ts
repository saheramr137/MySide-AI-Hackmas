import { defineConfig, devices } from "@playwright/test";
import type { AppOptions } from "./tests/e2e/app";
import { apiPort, vitePort, WORKERS } from "./tests/e2e/ports";

// The same tests run against both ways the app is served. Each test starts its own API (tests/e2e/app.ts).
export default defineConfig<AppOptions>({
  testDir: "tests/e2e",
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  workers: WORKERS,
  reporter: "list",
  use: { ...devices["Desktop Chrome"], trace: "retain-on-failure" },
  projects: [
    { name: "dev-proxy", use: { served: "dev-proxy" } },
    { name: "production", use: { served: "production" } },
  ],
  webServer: Array.from({ length: WORKERS }, (_, worker) => ({
    command: `npx vite --port ${vitePort(worker)}`,
    env: {
      PORT: String(apiPort(worker)),
      VITE_CACHE_DIR: `../../node_modules/.vite-e2e/${worker}`,
    },
    url: `http://127.0.0.1:${vitePort(worker)}`,
    reuseExistingServer: false,
  })),
});
