import type { MeResponse, Permission } from "@myside/contracts";
import type { Request, RequestHandler } from "express";
import type { Database } from "../infrastructure/database.js";
import { findPerson } from "../modules/session/session.service.js";
import { HttpError } from "./errors.js";

export const SESSION_COOKIE = "myside_session";

const people = new WeakMap<Request, MeResponse>();

export function sessionToken(req: Request): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, value] = part.trim().split("=", 2);
    if (name === SESSION_COOKIE && value) return value;
  }
  return undefined;
}

/** Everything mounted after this needs a session. */
export function requireSession(db: Database): RequestHandler {
  return (req, _res, next) => {
    const token = sessionToken(req);
    const person = token && findPerson(db, token);
    if (!person) throw new HttpError("UNAUTHENTICATED", "Sign in to continue");
    people.set(req, person);
    next();
  };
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
