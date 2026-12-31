import { MeResponseSchema } from "@myside/contracts";
import {
  AuthenticationException,
  OauthException,
  WorkOS,
  type WorkOSOptions,
} from "@workos-inc/node";
import { z } from "zod";
import { HttpError } from "../../middleware/errors.js";
import type { Identity, IdentityProvider } from "../../modules/session/identity-provider.js";

export interface AuthKitOptions {
  apiKey: string;
  clientId: string;
  /** Encrypts WorkOS sessions before they are stored. Changing it signs everyone out. */
  cookiePassword: string;
  /** The one organization whose members may sign in. */
  organizationId: string;
  redirectUri: string;
  offersSignUp?: boolean;
  /** Another address for the WorkOS API. Only for tests. */
  api?: Pick<WorkOSOptions, "apiHostname" | "port" | "https">;
}

const RoleSchema = MeResponseSchema.shape.role;
const UserSchema = z.object({
  // Never one of the demo accounts, whose IDs have another form.
  id: z.string().startsWith("user_"),
  email: z.string().min(1),
  firstName: z.string().nullish(),
  lastName: z.string().nullish(),
});

/** WorkOS AuthKit. The API key and every token stay in this process and the database. */
export function authKit(options: AuthKitOptions): IdentityProvider {
  const { apiKey, clientId, cookiePassword, organizationId, redirectUri, api } = options;
  const workos = new WorkOS(apiKey, { clientId, timeout: 10_000, maxRetries: 1, ...api });
  const users = workos.userManagement;
  const open = (sessionData: string) => users.loadSealedSession({ sessionData, cookiePassword });

  /** Null for anyone outside the organization, or whose role is not one of the application's own. */
  function identify(claims: {
    user: unknown;
    organizationId?: string | undefined;
    role?: string | undefined;
  }): Identity | null {
    const { id, email, firstName, lastName } = UserSchema.parse(claims.user);
    const role = RoleSchema.safeParse(claims.role);
    if (claims.organizationId !== organizationId || !role.success) return null;
    const name = [firstName, lastName].filter(Boolean).join(" ").trim();
    return { id, name: name || email, role: role.data };
  }

  async function end(session: string): Promise<void> {
    // Read this way because the access token may have expired, and only its session ID is needed.
    const sessionId = new URL(await open(session).getLogoutUrl()).searchParams.get("session_id");
    if (sessionId) await users.revokeSession({ sessionId });
  }

  /** The person in a session, renewed when its access token has expired. */
  async function check(stored: string) {
    const session = open(stored);
    let result = await session.authenticate();
    let renewed: string | undefined;
    if (!result.authenticated) {
      const refreshed = await session.refresh();
      if (!refreshed.authenticated) {
        if (refreshed.retryable) throw new Error(`Refreshing failed: ${refreshed.reason}`);
        return null;
      }
      renewed = refreshed.sealedSession;
      // Refreshing only reads the new token. This verifies it.
      result = await session.authenticate();
      if (!result.authenticated) throw new Error("The refreshed access token is not valid");
    }
    const identity = identify(result);
    return identity && { identity, ...(renewed && { renewed }) };
  }
  /**
   * A page sends several requests at once, and a refresh token works once. So requests with the same session
   * share one check: otherwise all but the first could be refused, and the person signed out.
   */
  const checks = new Map<string, ReturnType<typeof check>>();

  return {
    offersSignUp: options.offersSignUp === true,
    begin: (screen = "sign-in") =>
      guard(() =>
        users.getAuthorizationUrlWithPKCE({
          provider: "authkit",
          organizationId,
          redirectUri,
          ...(screen === "sign-up" && options.offersSignUp && { screenHint: "sign-up" as const }),
        }),
      ),

    finish: (code, codeVerifier) =>
      guard(async () => {
        const { accessToken, sealedSession, user } = await users.authenticateWithCode({
          code,
          codeVerifier,
          session: { sealSession: true, cookiePassword },
        });
        const claims = await users.verifyAccessToken(accessToken);
        if (!sealedSession || claims?.sub !== user.id || claims.client_id !== clientId) {
          throw new Error("The access token does not belong to this sign-in");
        }
        const identity = identify({ user, organizationId: claims.org_id, role: claims.role });
        if (!identity) {
          // Otherwise WorkOS would silently choose the same account at the next attempt.
          await end(sealedSession).catch(report);
          throw new HttpError("FORBIDDEN", "This account has no access to MySide");
        }
        return { identity, session: sealedSession };
      }),

    check: (stored) =>
      guard(() => {
        const running = checks.get(stored) ?? check(stored).finally(() => checks.delete(stored));
        checks.set(stored, running);
        return running;
      }),

    end: (session) => guard(() => end(session)),
  };
}

/** Turns every failure into a safe one. */
async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    const refused =
      error instanceof AuthenticationException ||
      (error instanceof OauthException && error.error === "invalid_grant");
    if (refused) throw new HttpError("UNAUTHENTICATED", "Signing in was not completed");
    report(error);
    throw new HttpError("PROVIDER_UNAVAILABLE", "Sign-in is not available right now");
  }
}

/** Only the kind of failure: a provider's message can hold codes, tokens or an email address. */
function report(error: unknown): void {
  const name = error instanceof Error ? error.name : typeof error;
  const status =
    typeof error === "object" && error && "status" in error ? ` (${String(error.status)})` : "";
  console.error(`WorkOS failed: ${name}${status}`);
}
