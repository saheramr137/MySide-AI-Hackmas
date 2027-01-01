import { join } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import { preloadPages } from "./vite-preload.ts";

export default defineConfig(({ mode }) => {
  // Follow the API's PORT from the root .env so the two cannot drift apart.
  const { PORT } = loadEnv(mode, join(import.meta.dirname, "../.."), "PORT");

  // Set by the browser tests, which run several of these servers next to a developer's own.
  const cacheDir = process.env.VITE_CACHE_DIR;

  return {
    ...(cacheDir && { cacheDir }),
    plugins: [react(), tailwindcss(), preloadPages()],
    resolve: { alias: { "@": join(import.meta.dirname, "src") } },
    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: true,
      proxy: { "/api": `http://127.0.0.1:${PORT || "3000"}` },
    },
    test: {
      environment: "jsdom",
      include: ["tests/unit/**/*.test.{ts,tsx}"],
      setupFiles: "tests/unit/setup.ts",
      // Longer than the longest wait for something on a page, so that a failure says what was missing.
      testTimeout: 20_000,
    },
  };
});
