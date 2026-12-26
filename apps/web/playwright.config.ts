import { defineConfig, devices } from "@playwright/test";

const DEV_URL = "http://127.0.0.1:5173";
const PRODUCTION_PORT = "3100";
const PRODUCTION_URL = `http://127.0.0.1:${PRODUCTION_PORT}`;
const root = "../..";

// The same tests run against both ways the app is served.
export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: { ...devices["Desktop Chrome"], trace: "retain-on-failure" },
  projects: [
    { name: "dev-proxy", use: { baseURL: DEV_URL } },
    { name: "production", use: { baseURL: PRODUCTION_URL } },
  ],
  webServer: [
    {
      command: "npm run dev",
      cwd: root,
      url: `${DEV_URL}/api/health`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "npm start",
      cwd: root,
      env: { HOST: "127.0.0.1", PORT: PRODUCTION_PORT },
      url: `${PRODUCTION_URL}/api/health`,
      reuseExistingServer: false,
    },
  ],
});
