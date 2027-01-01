import compression from "compression";
import express, { Router } from "express";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Serves the built web app from the API's origin, with a fallback for client-side routes. */
export function webApp(distDir: string): Router {
  const router = Router();
  const policy = contentPolicy(join(distDir, "index.html"));
  router.use((_req, res, next) => {
    res.set("Content-Security-Policy", policy);
    next();
  });
  router.use(compression());
  // The name of each of these changes with its content, so a browser never has to ask again.
  const forever = { index: false, immutable: true, maxAge: "1y" };
  router.use("/assets", express.static(`${distDir}/assets`, forever));
  router.use(express.static(distDir, { index: false }));
  // An address that the first page had for a while. It goes to that page and nowhere else, whatever comes with it.
  router.get("/bakery", (_req, res) => {
    res.redirect(302, "/");
  });
  router.get("/{*path}", (req, res, next) => {
    // A missing asset must be a 404, not the HTML shell.
    if (req.path.startsWith("/assets/") || !req.accepts("html")) {
      next();
      return;
    }
    res.sendFile("index.html", { root: distDir });
  });
  return router;
}

/** Only the app's own files may run or be contacted, and the one script that is written in the page. */
function contentPolicy(page: string): string {
  const html = existsSync(page) ? readFileSync(page, "utf8") : "";
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    // Browsers read a page's line endings as \n before they compare.
    ([, script = ""]) =>
      `'sha256-${createHash("sha256").update(script.replaceAll("\r\n", "\n")).digest("base64")}'`,
  );
  return [
    "default-src 'self'",
    ["script-src 'self'", ...inline].join(" "),
    "style-src 'self' 'unsafe-inline'", // Dialogs add styles to the page while they are open.
    "img-src 'self' data:",
    "font-src 'self' data:", // The build writes very small files into the styles.
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
