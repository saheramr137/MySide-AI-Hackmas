/* global process, Buffer, console, document, window */
// Takes the pictures of the animation and the banner with the browser that the tests use.
//   node docs/assets/source/render.mjs <output directory>      from the root, after npm ci
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = process.env.MYSIDE_MODULES ?? join(here, "../../..");
const { chromium } = createRequire(join(root, "apps/web/package.json"))("@playwright/test");
const out = process.argv[2] ?? "animation-frames";
const FRAMES = 126;
const SECONDS = 9;
mkdirSync(out, { recursive: true });

const files = {
  "/": [join(here, "scene.html"), "text/html"],
  "/wordmark.js": [join(here, "wordmark.js"), "text/javascript"],
  "/favicon.svg": [join(here, "../../../apps/web/public/favicon.svg"), "image/svg+xml"],
  "/fonts/instrument.woff2": [
    join(
      root,
      "node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wdth-normal.woff2",
    ),
    "font/woff2",
  ],
};
const server = createServer(({ url }, response) => {
  const [file, type] = files[url] ?? [];
  if (!file) return response.writeHead(404).end();
  response.writeHead(200, { "content-type": type }).end(readFileSync(file));
}).listen(0, "127.0.0.1");
await new Promise((done) => server.once("listening", done));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.evaluate("window.ready");
const picture = async (name) => {
  const data = await page.evaluate(() => document.getElementById("c").toDataURL("image/png"));
  writeFileSync(join(out, name), Buffer.from(data.split(",")[1], "base64"));
};
for (let index = 0; index < FRAMES; index++) {
  await page.evaluate((time) => window.frame(time), (index / FRAMES) * SECONDS);
  await picture(`frame-${String(index).padStart(3, "0")}.png`);
}
await page.evaluate("window.banner()");
await picture("banner.png");
await browser.close();
server.close();
console.log(`${FRAMES} frames and the banner are in ${out}`);
