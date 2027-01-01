import { DemoSignInRequestSchema, MeResponseSchema, SignInOptionsSchema } from "@myside/contracts";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import type { Database } from "../../infrastructure/database.js";
import { errorKind } from "../../infrastructure/error-kind.js";
import { HttpError, isHttpError } from "../../middleware/errors.js";
import { cookieNames, personOf, readCookie, requireSession } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { SignInRefused, type Identity, type IdentityProvider } from "./identity-provider.js";
import {
  endSession,
  findPerson,
  hasRoom,
  listDemoUsers,
  saveSignIn,
  SESSION_HOURS,
  SIGN_IN_MINUTES,
  startDemoSession,
  startProviderSession,
  takeSignIn,
  type Access,
} from "./session.service.js";

/** Also part of the redirect address that is registered with the provider. */
export const CALLBACK_PATH = "/api/session/callback";
/** Always the same page: an address taken from the request could lead to another site. */
const AFTER_SIGN_IN = "/data";

/** The browser is on a page of its own here, so a failure also leads back to the app, which explains it. */
function afterFailure(error: unknown): string {
  if (!isHttpError(error)) console.error(`Signing in failed: ${errorKind(error)}`);
  // Trying again helps with everything except an account that has no access.
  const isDenied = isHttpError(error) && error.code === "FORBIDDEN";
  const refusal = isDenied && error instanceof SignInRefused ? error.refusal : "denied";
  return `${AFTER_SIGN_IN}?signin=${isDenied ? refusal : "failed"}`;
}

const CallbackSchema = z.object({ code: z.string().min(1), state: z.string().min(1) });

/**
 * Signing in and out. Demo accounts need no password, so they exist only while `demoSignIn` is true.
 * Otherwise the browser is sent to the identity provider and comes back to the callback.
 */
export function sessionRoutes(
  db: Database,
  access: Access,
  secureCookies: boolean,
  visitorDemo = false,
): Router {
  const { demoSignIn, identity, personalAccounts } = access;
  const router = Router();
  const names = cookieNames(secureCookies);
  const cookie = {
    httpOnly: true,
    // Other sites cannot send it with a request that changes anything.
    sameSite: "lax",
    secure: secureCookies,
    path: "/",
  } as const;

  const requireProvider = (): IdentityProvider => {
    if (!identity) throw new HttpError("NOT_FOUND", "Not found");
    return identity;
  };

  router.get("/session/options", (_req, res) => {
    const demoUsers = demoSignIn ? listDemoUsers(db) : [];
    const workos = identity !== undefined;
    res.json(
      SignInOptionsSchema.parse({
        workos,
        visitorDemo,
        demoUsers,
        ...(identity?.offersSignUp && { signUp: true }),
        ...(identity?.offersSignUp && identity.acceptsIndividuals && { openSignUp: true }),
      }),
    );
  });

  router.post("/session", async (req, res) => {
    if (!demoSignIn) throw new HttpError("NOT_FOUND", "Not found");
    const { userId } = parseInput(DemoSignInRequestSchema, req.body);
    const previous = readCookie(req, names.session);
    const token = startDemoSession(db, userId);
    if (previous) await endSession(db, access, previous);
    res.cookie(names.session, token, { ...cookie, maxAge: SESSION_HOURS * 3_600_000 });
    res.json(MeResponseSchema.parse((await findPerson(db, access, token))?.person));
  });

  const begin = (screen: "sign-in" | "sign-up") => async (_req: Request, res: Response) => {
    const provider = requireProvider();
    if (screen === "sign-up" && !provider.offersSignUp)
      throw new HttpError("NOT_FOUND", "Not found");
    if (screen === "sign-up" && provider.acceptsIndividuals && !hasRoom(db, personalAccounts)) {
      // Before anybody creates an account at the provider that could not be used here.
      res.redirect(afterFailure(new SignInRefused("full")));
      return;
    }
    const { url, state, codeVerifier } = await provider.begin(screen);
    saveSignIn(db, state, codeVerifier);
    res.cookie(names.signIn, state, { ...cookie, maxAge: SIGN_IN_MINUTES * 60_000 });
    res.redirect(url);
  };
  router.get("/session/sign-in", begin("sign-in"));
  router.get("/session/sign-up", begin("sign-up"));

  router.get("/session/callback", async (req, res) => {
    const provider = requireProvider();
    const expected = readCookie(req, names.signIn);
    res.clearCookie(names.signIn, cookie);
    try {
      const { state } = req.query;
      // The cookie proves that this browser began the sign-in.
      if (typeof state !== "string" || state !== expected) {
        throw new HttpError("BAD_REQUEST", "This sign-in is not valid");
      }
      const running = finishing.get(state) ?? finishSignIn(provider, state, req);
      finishing.set(state, running);
      const token = await running.finally(() => finishing.delete(state));
      res.cookie(names.session, token, { ...cookie, maxAge: SESSION_HOURS * 3_600_000 });
    } catch (error) {
      res.redirect(afterFailure(error));
      return;
    }
    res.redirect(AFTER_SIGN_IN);
  });
  /**
   * A browser can send the same callback twice, for example after an impatient second click, and then shows only the second
   * answer. The code works once, so both wait for the same session. As soon as it is there, the callback is used up.
   */
  const finishing = new Map<string, Promise<string>>();

  /** Returns the token of the new session. */
  async function finishSignIn(
    provider: IdentityProvider,
    state: string,
    req: Request,
  ): Promise<string> {
    const codeVerifier = takeSignIn(db, state);
    if (!codeVerifier) throw new HttpError("BAD_REQUEST", "This sign-in is not valid");
    if (req.query.error !== undefined) {
      throw new HttpError("UNAUTHENTICATED", "Signing in was not completed");
    }
    const { code } = parseInput(CallbackSchema, req.query);

    const { identity: person, session } = await provider.finish(code, codeVerifier);
    const previous = readCookie(req, names.session);
    const token = await startSession(provider, person, session);
    if (previous) await endSession(db, access, previous);
    return token;
  }

  async function startSession(provider: IdentityProvider, person: Identity, session: string) {
    try {
      return startProviderSession(db, person, session, personalAccounts);
    } catch (error) {
      // Nothing is stored here, so nothing may stay open there either. The person can begin again as if this had not been.
      // The provider's adapter reports a failure to end it, and what went wrong first is what counts.
      await provider.end(session).catch(() => undefined);
      throw error;
    }
  }

  router.delete("/session", async (req, res) => {
    const token = readCookie(req, names.session);
    res.clearCookie(names.session, cookie);
    if (token) await endSession(db, access, token);
    res.status(204).end();
  });

  router.get("/me", requireSession(db, access, secureCookies), (req, res) => {
    res.json(MeResponseSchema.parse(personOf(req)));
  });

  return router;
}
