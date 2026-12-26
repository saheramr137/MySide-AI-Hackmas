import express, { Router } from "express";

/** Serves the built web app from the API's origin, with a fallback for client-side routes. */
export function webApp(distDir: string): Router {
  const router = Router();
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
