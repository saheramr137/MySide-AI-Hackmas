import { existsSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";

const { HOST, PORT } = loadEnv();

// Resolves to apps/web/dist from both src/ (tsx) and dist/ (node).
const webDist = join(import.meta.dirname, "../../web/dist");
const webDistDir = existsSync(join(webDist, "index.html")) ? webDist : undefined;

const server = createApp({ webDistDir }).listen(PORT, HOST, (error) => {
  if (error) throw error;
  console.log(
    `MySide API listening on http://${HOST}:${PORT} (${webDistDir ? "with built web app" : "API only"})`,
  );
});

function shutdown(): void {
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
