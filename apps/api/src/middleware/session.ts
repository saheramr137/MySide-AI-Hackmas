import type { MeResponse, Permission } from "@myside/contracts";
import type { Request, RequestHandler } from "express";
import type { Database } from "../infrastructure/database.js";
import { findPerson, type Access } from "../modules/session/session.service.js";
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

interface Sender {
  person: MeResponse;
  /** Finds out again who it is. Undefined if they have no access any more. */
  check: () => Promise<MeResponse | undefined>;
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
    actAs(req, await knownPerson(check), check);
    next();
  };
}

async function knownPerson(check: Sender["check"]): Promise<MeResponse> {
  const person = await check();
  if (!person) throw new HttpError("UNAUTHENTICATED", "Sign in to continue");
  return person;
}

/** For whoever has just checked who sent the request. `check` does the same again. */
export function actAs(req: Request, person: MeResponse, check: Sender["check"]): void {
  senders.set(req, { person, check });
}

function senderOf(req: Request): Sender {
  const sender = senders.get(req);
  if (!sender) throw new Error("personOf needs requireSession to run first");
  return sender;
}

/** The signed-in person. The only source of identity: never read a user ID from a request. */
export const personOf = (req: Request): MeResponse => senderOf(req).person;

/**
 * The same person as they are now, which is what `personOf` returns from then on. A model, a file service or an upload can take
 * a minute, and in that time the person can have signed out or got another role. So this comes after such a wait, and before
 * anything is shown or stored. It looks the session up like at the start of a request: the identity provider is asked only
 * if its token has expired since.
 */
export async function personNow(req: Request): Promise<MeResponse> {
  const { check } = senderOf(req);
  const person = await knownPerson(check);
  actAs(req, person, check);
  return person;
}

export function assertPermission(person: MeResponse, permission: Permission): void {
  if (!person.permissions.includes(permission)) {
    throw new HttpError("FORBIDDEN", "Your account cannot do this");
  }
}
