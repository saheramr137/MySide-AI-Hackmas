import type { MeResponse } from "@myside/contracts";

/** Someone the provider has authenticated, with a role this application knows. */
export interface Identity {
  id: string;
  name: string;
  role: MeResponse["role"];
}

/**
 * An outside service that decides who somebody is. A `session` is the provider's own, encrypted: it is
 * kept in the database and never sent to a browser. Failures are safe `HttpError`s.
 */
export interface IdentityProvider {
  readonly offersSignUp?: boolean;
  /** Where to send the browser, and what to remember until it comes back. */
  begin(
    screen?: "sign-in" | "sign-up",
  ): Promise<{ url: string; state: string; codeVerifier: string }>;
  /** Exchanges a one-time code. Refuses anyone without a role here. */
  finish(code: string, codeVerifier: string): Promise<{ identity: Identity; session: string }>;
  /**
   * Checks a session, renewing it when needed. Null means it is over and the person must sign in again.
   * An outage is an error instead, because the session may still be good.
   */
  check(session: string): Promise<{ identity: Identity; renewed?: string } | null>;
  /** Ends the session at the provider too. */
  end(session: string): Promise<void>;
}
