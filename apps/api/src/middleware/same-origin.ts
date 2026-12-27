import type { RequestHandler } from "express";
import { HttpError } from "./errors.js";

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Refuses changes that another site's page asks for. SameSite cookies stop most of them, but not those
 * from a neighbour that shares the parent domain. Programs send neither header and hold no cookies.
 */
export function sameOrigin(origin?: string): RequestHandler {
  return (req, _res, next) => {
    if (READS.has(req.method)) {
      next();
      return;
    }
    const site = req.get("sec-fetch-site");
    const from = req.get("origin");
    const host = req.get("host") ?? "";
    const own = origin ? [origin] : [`http://${host}`, `https://${host}`];
    const allowed = site ? site === "same-origin" : from === undefined || own.includes(from);
    if (!allowed) throw new HttpError("FORBIDDEN", "This request came from another site");
    next();
  };
}
