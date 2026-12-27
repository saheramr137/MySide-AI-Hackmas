import compression from "compression";
import express, { Router } from "express";

/** Serves the built web app from the API's origin, with a fallback for client-side routes. */
export function webApp(distDir: string): Router {
  const router = Router();
  router.use(compression());
  // The name of each of these changes with its content, so a browser never has to ask again.
  const forever = { index: false, immutable: true, maxAge: "1y" };
  router.use("/assets", express.static(`${distDir}/assets`, forever));
  router.use(express.static(distDir, { index: false }));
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
