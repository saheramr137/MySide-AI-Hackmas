import { DemoSignInRequestSchema, MeResponseSchema, SignInOptionsSchema } from "@myside/contracts";
import { Router } from "express";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import {
  personOf,
  requireSession,
  SESSION_COOKIE,
  sessionToken,
} from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import {
  endSession,
  findPerson,
  listUsers,
  SESSION_HOURS,
  startSession,
} from "./session.service.js";

/**
 * Signing in. Demo accounts need no password, so `demoSignIn` is true only when the server listens on
 * its own machine. A hosted server has no way in until WorkOS AuthKit is connected (MS-D03-02).
 */
export function sessionRoutes(db: Database, { demoSignIn }: { demoSignIn: boolean }): Router {
  const router = Router();
  const cookie = {
    httpOnly: true,
    // Other sites cannot send it with a request that changes anything.
    sameSite: "lax",
    secure: !demoSignIn,
    path: "/",
  } as const;

  router.get("/session/options", (_req, res) => {
    res.json(SignInOptionsSchema.parse({ demoUsers: demoSignIn ? listUsers(db) : [] }));
  });

  router.post("/session", (req, res) => {
    if (!demoSignIn) throw new HttpError("NOT_FOUND", "Not found");
    const { userId } = parseInput(DemoSignInRequestSchema, req.body);
    const previous = sessionToken(req);
    const token = startSession(db, userId);
    if (previous) endSession(db, previous);
    res.cookie(SESSION_COOKIE, token, { ...cookie, maxAge: SESSION_HOURS * 3_600_000 });
    res.json(MeResponseSchema.parse(findPerson(db, token)));
  });

  router.delete("/session", (req, res) => {
    const token = sessionToken(req);
    if (token) endSession(db, token);
    res.clearCookie(SESSION_COOKIE, cookie).status(204).end();
  });

  router.get("/me", requireSession(db), (req, res) => {
    res.json(MeResponseSchema.parse(personOf(req)));
  });

  return router;
}
