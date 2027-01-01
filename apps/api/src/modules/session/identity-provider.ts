import type { MeResponse } from "@myside/contracts";
import { HttpError } from "../../middleware/errors.js";

/** Someone the provider has authenticated, and whom the organization of this server has given a role that MySide knows. */
export interface Member {
  id: string;
  name: string;
  role: MeResponse["role"];
  isIndividual?: never;
}

/**
 * Someone the provider has authenticated, and who belongs to no organization. Nobody gave them a role, so it is always this one,
 * and what they bring in is in a workspace that nobody else can enter.
 */
export interface Individual {
  id: string;
  name: string;
  role: "personal";
  isIndividual: true;
}
export type Identity = Member | Individual;

/** Why somebody whom the provider knows does not get in. It is said on the page where they signed in. */
export type Refusal =
  /** No access, or not any more. Trying again does not help. */
  | "denied"
  /** Their email address could belong to somebody else. */
  | "unverified"
  /** There is no room for another personal workspace. */
  | "full";

export class SignInRefused extends HttpError {
  constructor(readonly refusal: Refusal) {
    super("FORBIDDEN", "This account has no access to MySide");
  }
}

/**
 * An outside service that decides who somebody is. A `session` is the provider's own, encrypted: it is
 * kept in the database and never sent to a browser. Failures are safe `HttpError`s.
 */
export interface IdentityProvider {
  readonly offersSignUp?: boolean;
  /** Whether people come in who belong to no organization. Then anyone can register. */
  readonly acceptsIndividuals?: boolean;
  /** Where to send the browser, and what to remember until it comes back. */
  begin(
    screen?: "sign-in" | "sign-up",
  ): Promise<{ url: string; state: string; codeVerifier: string }>;
  /** Exchanges a one-time code. Refuses anyone who has no access, with `SignInRefused`. */
  finish(code: string, codeVerifier: string): Promise<{ identity: Identity; session: string }>;
  /**
   * Checks a session, renewing it when needed. Null means it is over and the person must sign in again.
   * An outage is an error instead, because the session may still be good.
   */
  check(session: string): Promise<{ identity: Identity; renewed?: string } | null>;
  /** Ends the session at the provider too. */
  end(session: string): Promise<void>;
}
