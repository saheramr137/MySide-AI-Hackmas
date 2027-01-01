import { MeResponseSchema } from "@myside/contracts";
import {
  AuthenticationException,
  OauthException,
  WorkOS,
  type AuthenticationResponse,
  type WorkOSOptions,
} from "@workos-inc/node";
import { z } from "zod";
import { HttpError } from "../../middleware/errors.js";
import {
  SignInRefused,
  type Identity,
  type IdentityProvider,
  type Individual,
  type Member,
} from "../../modules/session/identity-provider.js";

export interface AuthKitOptions {
  apiKey: string;
  clientId: string;
  /** Encrypts WorkOS sessions before they are stored. Changing it signs everyone out. */
  cookiePassword: string;
  /** The organization that this server belongs to. Its members may sign in, with the role that it gave them. */
  organizationId: string;
  redirectUri: string;
  offersSignUp?: boolean;
  /** Lets in people who belong to no organization as well, each into a workspace of their own. */
  acceptsIndividuals?: boolean;
  /** Another address for the WorkOS API. Only for tests. */
  api?: Pick<WorkOSOptions, "apiHostname" | "port" | "https">;
}

const RoleSchema = MeResponseSchema.shape.role;
const UserSchema = z.object({
  // Never one of the demo accounts, whose IDs have another form.
  id: z.string().startsWith("user_"),
  email: z.string().min(1),
  emailVerified: z.boolean().optional(),
  firstName: z.string().nullish(),
  lastName: z.string().nullish(),
});

/** What WorkOS says about a session, from an access token that has been verified. */
interface Claims {
  user: unknown;
  organizationId?: string | undefined;
  role?: string | undefined;
  impersonator?: unknown;
}

/**
 * In front of the stored session of somebody without an organization. So a session stays what it was when the person signed in:
 * one of an individual never opens the organization's workspace, and the other way round.
 */
const INDIVIDUAL = "individual:";

/** WorkOS AuthKit. The API key and every token stay in this process and the database. */
export function authKit(options: AuthKitOptions): IdentityProvider {
  const { apiKey, clientId, cookiePassword, organizationId, redirectUri, api } = options;
  const acceptsIndividuals = options.acceptsIndividuals === true;
  const workos = new WorkOS(apiKey, { clientId, timeout: 10_000, maxRetries: 1, ...api });
  const users = workos.userManagement;
  const sealed = { sealSession: true, cookiePassword };
  const open = (stored: string) =>
    users.loadSealedSession({
      sessionData: stored.startsWith(INDIVIDUAL) ? stored.slice(INDIVIDUAL.length) : stored,
      cookiePassword,
    });

  function personIn(user: unknown) {
    const { id, email, emailVerified, firstName, lastName } = UserSchema.parse(user);
    const name = [firstName, lastName].filter(Boolean).join(" ").trim();
    return { id, name: name || email, isVerified: emailVerified === true };
  }

  /** Null for anyone outside the organization, or whose role is not one of the application's own. */
  function memberIn(claims: Claims): Member | null {
    const { id, name } = personIn(claims.user);
    const role = RoleSchema.safeParse(claims.role);
    if (claims.organizationId !== organizationId || !role.success) return null;
    return { id, name, role: role.data };
  }

  /**
   * Null for anyone in an organization, whatever it is. No role is read here: this one is given to everybody. Nor may a person
   * who works at the host act as somebody else, which WorkOS offers: what is in here is for its owner alone.
   */
  function individualIn(claims: Claims): Individual | null {
    const { id, name, isVerified } = personIn(claims.user);
    const isAlone = claims.organizationId === undefined && !claims.impersonator;
    if (!acceptsIndividuals || !isAlone || !isVerified) return null;
    return { id, name, role: "personal", isIndividual: true };
  }

  /** The claims of the token that WorkOS has just handed out, once it is proved to be for this person and this application. */
  async function claimsOf({ accessToken, user }: AuthenticationResponse) {
    const claims = await users.verifyAccessToken(accessToken);
    if (claims?.sub !== user.id || claims.client_id !== clientId) {
      throw new Error("The access token does not belong to this sign-in");
    }
    return claims;
  }

  /** Whether the organization knows this person. An invitation that has not been accepted is not a membership. */
  async function membershipOf(userId: string): Promise<"active" | "inactive" | null> {
    const { data } = await users.listOrganizationMemberships({
      ...{ userId, organizationId, statuses: ["active", "inactive"] },
    });
    // Compared again, so that an answer about anybody else can neither let this person in nor keep them out.
    const own = data.filter(
      (one) => one.userId === userId && one.organizationId === organizationId,
    );
    if (own.some(({ status }) => status === "active")) return "active";
    return own.length > 0 ? "inactive" : null;
  }

  /**
   * Who has just signed in. A session at WorkOS is for one organization or for none, and which one is not always known before.
   * So whoever is a member of ours gets a session for it, and only somebody whom it does not know can be an individual.
   */
  async function admit(
    answer: AuthenticationResponse,
  ): Promise<{ identity: Identity; answer: AuthenticationResponse }> {
    const claims = await claimsOf(answer);
    const { user, impersonator } = answer;
    if (!acceptsIndividuals || claims.org_id === organizationId) {
      const identity = memberIn({ user, organizationId: claims.org_id, role: claims.role });
      if (!identity) throw new SignInRefused("denied");
      return { identity, answer };
    }

    const membership = await membershipOf(user.id);
    if (membership === "active") {
      const own = await users.authenticateWithRefreshToken({
        ...{ clientId, organizationId, refreshToken: answer.refreshToken, session: sealed },
      });
      const { sub, org_id, role } = await claimsOf(own);
      const identity = memberIn({ user: own.user, organizationId: org_id, role });
      if (!identity || sub !== user.id) throw new SignInRefused("denied");
      return { identity, answer: own };
    }
    // Access that the organization has ended stays ended. Nobody gets around that by registering.
    if (membership === "inactive") throw new SignInRefused("denied");
    if (user.emailVerified !== true) throw new SignInRefused("unverified");
    const identity = individualIn({ user, organizationId: claims.org_id, impersonator });
    if (!identity) throw new SignInRefused("denied");
    return { identity, answer };
  }

  async function end(session: string): Promise<void> {
    // Read this way because the access token may have expired, and only its session ID is needed.
    const sessionId = new URL(await open(session).getLogoutUrl()).searchParams.get("session_id");
    if (sessionId) await users.revokeSession({ sessionId });
  }

  /** The person in a session, renewed when its access token has expired. */
  async function check(stored: string) {
    const session = open(stored);
    const isIndividual = stored.startsWith(INDIVIDUAL);
    let result = await session.authenticate();
    let renewed: string | undefined;
    if (!result.authenticated) {
      const refreshed = await session.refresh().catch((error: unknown) => {
        if (isNoMember(error)) return null;
        throw error;
      });
      if (!refreshed) return null;
      if (!refreshed.authenticated) {
        if (refreshed.retryable) throw new Error(`Refreshing failed: ${refreshed.reason}`);
        return null;
      }
      renewed = refreshed.sealedSession && store(refreshed.sealedSession, isIndividual);
      // Refreshing only reads the new token. This verifies it.
      result = await session.authenticate();
      if (!result.authenticated) throw new Error("The refreshed access token is not valid");
    }
    const identity = isIndividual ? individualIn(result) : memberIn(result);
    return identity && { identity, ...(renewed && { renewed }) };
  }
  /**
   * A page sends several requests at once, and a refresh token works once. So requests with the same session
   * share one check: otherwise all but the first could be refused, and the person signed out.
   */
  const checks = new Map<string, ReturnType<typeof check>>();

  return {
    offersSignUp: options.offersSignUp === true,
    acceptsIndividuals,
    begin: (screen = "sign-in") =>
      guard(() =>
        users.getAuthorizationUrlWithPKCE({
          provider: "authkit",
          // With an organization in the address, WorkOS stops everybody on its own page who is not a member of it.
          ...(!acceptsIndividuals && { organizationId }),
          redirectUri,
          ...(screen === "sign-up" && options.offersSignUp && { screenHint: "sign-up" as const }),
        }),
      ),

    finish: (code, codeVerifier) =>
      guard(async () => {
        const first = await users.authenticateWithCode({ code, codeVerifier, session: sealed });
        if (!first.sealedSession) throw new Error("There is no session to store");
        try {
          const { identity, answer } = await admit(first);
          if (!answer.sealedSession) throw new Error("There is no session to store");
          return { identity, session: store(answer.sealedSession, identity.isIndividual === true) };
        } catch (error) {
          // Otherwise WorkOS would silently choose the same account at the next attempt.
          await end(first.sealedSession).catch(report);
          throw error;
        }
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

const store = (sealedSession: string, isIndividual: boolean) =>
  isIndividual ? INDIVIDUAL + sealedSession : sealedSession;

/** The organization of a session does not know the person any more. That is an answer and no outage, so trying again is no use. */
const isNoMember = (error: unknown): boolean =>
  error instanceof OauthException &&
  ["organization_membership_not_found", "organization_not_found"].includes(error.error ?? "");

/** Turns every failure into a safe one. */
async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    const refused =
      error instanceof AuthenticationException ||
      isNoMember(error) ||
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
