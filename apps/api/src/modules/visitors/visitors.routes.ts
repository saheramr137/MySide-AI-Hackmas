import {
  DEMO_ROLE_HEADER,
  DemoRoleSchema,
  MeResponseSchema,
  type DemoRole,
} from "@myside/contracts";
import { baker, owner } from "@myside/contracts/fixtures";
import { Router, type Request } from "express";
import { HttpError } from "../../middleware/errors.js";
import { actAs, cookieNames, readCookie } from "../../middleware/session.js";
import { toPerson } from "../session/session.service.js";
import type { VisitorDemos } from "./visitors.service.js";

/** Accounts that every new database has. */
const ACCOUNTS = { owner, baker };

const personIn = (expiresAt: number, role: DemoRole) => {
  const { user } = ACCOUNTS[role];
  return toPerson({ ...user, role }, { expiresAt: new Date(expiresAt).toISOString() });
};

/**
 * Answers every request that names a role in a demonstration, and passes on the others. It is there without `demos` as
 * well: a page that was left open when they were turned off must be told so, and must not reach a real account instead.
 */
export function visitorRoutes(demos: VisitorDemos | undefined, secureCookies: boolean): Router {
  const router = Router();
  const { demo: name } = cookieNames(secureCookies);
  const cookie = { httpOnly: true, sameSite: "strict", secure: secureCookies, path: "/" } as const;

  router.post("/demo/start", (req, res) => {
    if (!demos) throw new HttpError("NOT_FOUND", "Not found");
    const token = readCookie(req, name);
    // Coming back leads to the same demonstration, so that a second click cannot lose the first one.
    const current = token === undefined ? undefined : demos.find(token);
    if (current) {
      res.json(MeResponseSchema.parse(personIn(current.expiresAt, "owner")));
      return;
    }
    const started = demos.start(addressOf(req, demos.addressHeader));
    res.cookie(name, started.token, { ...cookie, maxAge: started.expiresAt - Date.now() });
    res.json(MeResponseSchema.parse(personIn(started.expiresAt, "owner")));
  });

  router.use((req, res, next) => {
    const wanted = req.get(DEMO_ROLE_HEADER);
    // How to sign in is the same for everyone.
    if (wanted === undefined || req.path === "/session/options") {
      next();
      return;
    }
    const token = readCookie(req, name);
    const role = DemoRoleSchema.safeParse(wanted).data;
    const demo = role && token ? demos?.find(token) : undefined;
    if (!demo || !role || !token) throw new HttpError("UNAUTHENTICATED", "The demo has ended");
    if (req.path === "/session" && req.method === "DELETE") {
      demos?.end(token);
      res.clearCookie(name, cookie);
      res.status(204).end();
      return;
    }
    const person = personIn(demo.expiresAt, role);
    if (req.path === "/me" && req.method === "GET") {
      res.json(MeResponseSchema.parse(person));
      return;
    }
    actAs(req, { person }, () => Promise.resolve(demos?.find(token) && { person }));
    void demo.api(req, res, next);
  });
  return router;
}

/** The last address in the list, because that one was added by the proxy and not by the visitor. */
const addressOf = (req: Request, header: string | undefined) =>
  header ? req.get(header)?.split(",").at(-1)?.trim() : undefined;
