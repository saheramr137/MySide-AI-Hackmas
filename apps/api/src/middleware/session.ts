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

const people = new WeakMap<Request, MeResponse>();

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
    const person = token && (await findPerson(db, access, token));
    if (!person) throw new HttpError("UNAUTHENTICATED", "Sign in to continue");
    actAs(req, person);
    next();
  };
}

/** For whoever has just checked who sent the request. */
export function actAs(req: Request, person: MeResponse): void {
  people.set(req, person);
}

/** The signed-in person. The only source of identity: never read a user ID from a request. */
export function personOf(req: Request): MeResponse {
  const person = people.get(req);
  if (!person) throw new Error("personOf needs requireSession to run first");
  return person;
}

export function assertPermission(person: MeResponse, permission: Permission): void {
  if (!person.permissions.includes(permission)) {
    throw new HttpError("FORBIDDEN", "Your account cannot do this");
  }
}
