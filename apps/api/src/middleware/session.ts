import type { MeResponse, Permission } from "@myside/contracts";
import type { Request, RequestHandler } from "express";
import type { Database } from "../infrastructure/database.js";
import { findPerson, type Access, type SignedIn } from "../modules/session/session.service.js";
import { HttpError } from "./errors.js";

/** With the `__Host-` prefix, a browser accepts the cookie only from this exact site, over HTTPS. */
export const cookieNames = (secure: boolean) => {
  const prefix = secure ? "__Host-" : "";
  return {
    session: `${prefix}myside_session`,
    signIn: `${prefix}myside_sign_in`,
    demo: `${prefix}myside_demo`,
  };
};

interface Sender extends SignedIn {
  /** Finds out again who it is. Undefined if they have no access any more. */
  check: () => Promise<SignedIn | undefined>;
}
const senders = new WeakMap<Request, Sender>();

export function readCookie(req: Request, wanted: string): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, value] = part.trim().split("=", 2);
    if (name === wanted && value) return value;
  }
  return undefined;
}

/** Everything mounted after this needs a session. */
export function requireSession(
  db: Database,
  access: Access,
  secureCookies: boolean,
): RequestHandler {
  const { session } = cookieNames(secureCookies);
  return async (req, _res, next) => {
    const token = readCookie(req, session);
    const check = async () => (token ? findPerson(db, access, token) : undefined);
    actAs(req, await someone(check), check);
    next();
  };
}

async function someone(check: Sender["check"]): Promise<SignedIn> {
  const signedIn = await check();
  if (!signedIn) throw new HttpError("UNAUTHENTICATED", "Sign in to continue");
  return signedIn;
}

/** For whoever has just checked who sent the request. `check` does the same again. */
export function actAs(req: Request, signedIn: SignedIn, check: Sender["check"]): void {
  senders.set(req, { ...signedIn, check });
}

function senderOf(req: Request): Sender {
  const sender = senders.get(req);
  if (!sender) throw new Error("personOf needs requireSession to run first");
  return sender;
}

/** The signed-in person. The only source of identity: never read a user ID from a request. */
export const personOf = (req: Request): MeResponse => senderOf(req).person;

/** Whose records a request is about. Routes get this and not the ID of the organization, so that none can mix them up. */
export type TenantOf = (req: Request) => string;
/** The workspace that the person has to themselves, or else `shared`, which is the one of this server or demonstration. */
export const tenantIn =
  (shared: string): TenantOf =>
  (req) =>
    senderOf(req).ownTenant ?? shared;

/**
 * The same person as they are now, which is what `personOf` returns from then on. A model, a file service or an upload can take
 * a minute, and in that time the person can have signed out or got another role. So this comes after such a wait, and before
 * anything is shown or stored. It looks the session up like at the start of a request: the identity provider is asked only
 * if its token has expired since.
 */
export async function personNow(req: Request): Promise<MeResponse> {
  const { check, ownTenant } = senderOf(req);
  const signedIn = await someone(check);
  // What was begun in one workspace is never finished in another. The provider's adapter prevents it as well.
  if (signedIn.ownTenant !== ownTenant) throw new HttpError("UNAUTHENTICATED", "Sign in again");
  actAs(req, signedIn, check);
  return signedIn.person;
}

export function assertPermission(person: MeResponse, permission: Permission): void {
  if (!person.permissions.includes(permission)) {
    throw new HttpError("FORBIDDEN", "Your account cannot do this");
  }
}
