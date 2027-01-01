import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { json } from "node:stream/consumers";

export const CLIENT_ID = "client_test";
export const API_KEY = "sk_test_fake";
export const ORGANIZATION_ID = "org_bakery";

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const organizationOf = ({ organizationId = ORGANIZATION_ID }: Member) => organizationId;
const newKeys = () => generateKeyPairSync("rsa", { modulusLength: 2048 });

export interface Member {
  id: string;
  firstName: string | null;
  /** In the organization. Somebody without one has none, and WorkOS does not mention it. */
  role: string;
  /** Null for somebody who has just registered, and whom no organization knows. */
  organizationId?: string | null;
  /** Whether they have proved that the email address is theirs. */
  isVerified?: boolean;
  /** Somebody of the host who acts as this person. */
  impersonator?: string;
}
/** What the organization of the application knows about a person, whatever their session is for. */
export interface Membership {
  status: "active" | "inactive" | "pending";
  role: string;
}
interface Failure {
  status: number;
  body: string;
}

/**
 * Stands in for the WorkOS API, so that tests use the real SDK without a network. It checks what WorkOS
 * documents: the client secret, one-time codes, the PKCE verifier, and which organization a session is for. It is not proof that
 * WorkOS agrees. For a browser it also has a page in place of the hosted one, where one of `people` can be chosen.
 */
export async function startFakeWorkOS(people: readonly Member[] = []) {
  const keys = newKeys();
  const strangerKeys = newKeys();
  const codes = new Map<string, { member: Member; challenge: string }>();
  const sessions = new Map<string, Member>();
  /** By person. Without an entry, the organization knows those whose session is for it. */
  const memberships = new Map<string, Membership>();
  /** The refresh token that each session accepts now. WorkOS replaces it whenever it is used. */
  const refreshTokens = new Map<string, string>();
  /** Everything secret that has been handed out, so that a test can look for the exact values. */
  const issued: string[] = [];
  const state = {
    /** Seconds until new access tokens expire. */
    tokenLife: 300,
    /** Answers every token request this way instead. */
    failure: null as Failure | null,
    /** Signs access tokens with a key that WorkOS does not publish. */
    forge: false,
    clientId: CLIENT_ID,
    revoked: [] as string[],
    tokenRequests: 0,
    /** Answers every question about memberships this way instead. */
    lookupFailure: null as Failure | null,
    lookups: [] as string[],
  };

  function membershipOf({ id, role, organizationId = ORGANIZATION_ID }: Member): Membership | null {
    const own = organizationId === ORGANIZATION_ID ? { status: "active" as const, role } : null;
    return memberships.get(id) ?? own;
  }
  /** Only for our organization, because this application asks for no other. */
  function lookUp(address: URL): Failure {
    const { user_id: userId = "", ...rest } = Object.fromEntries(address.searchParams);
    state.lookups.push(userId);
    if (state.lookupFailure) return state.lookupFailure;
    const known = [...sessions.values()].find(({ id }) => id === userId);
    const membership = memberships.get(userId) ?? (known ? membershipOf(known) : null);
    const wanted = (rest.statuses ?? "active").split(",");
    const isFound =
      membership && rest.organization_id === ORGANIZATION_ID && wanted.includes(membership.status);
    const now = new Date().toISOString();
    const found = isFound && {
      ...{ object: "organization_membership", id: `om_${userId}`, user_id: userId },
      ...{ organization_id: ORGANIZATION_ID, organization_name: "Stand-in" },
      ...{ status: membership.status, role: { slug: membership.role } },
      ...{ directory_managed: false, created_at: now, updated_at: now },
    };
    const page = { object: "list", data: found ? [found] : [] };
    const list_metadata = { before: null, after: null };
    return { status: 200, body: JSON.stringify({ ...page, list_metadata }) };
  }

  function accessToken(sessionId: string, member: Member) {
    const { id, role, organizationId = ORGANIZATION_ID, impersonator } = member;
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      ...{ iss: "https://workos.test", sub: id, sid: sessionId, client_id: state.clientId },
      ...{ iat: now, auth_time: now, exp: now + state.tokenLife },
      // As documented: only if an organization is selected.
      ...(organizationId !== null && { org_id: organizationId, role }),
      ...(impersonator && { act: { sub: impersonator } }),
    };
    const text = `${base64url({ alg: "RS256", kid: "key" })}.${base64url(claims)}`;
    const { privateKey } = state.forge ? strangerKeys : keys;
    return `${text}.${sign("RSA-SHA256", Buffer.from(text), privateKey).toString("base64url")}`;
  }

  function exchange(body: Record<string, string>): Failure {
    state.tokenRequests++;
    if (state.failure) return state.failure;
    const refused = { status: 400, body: JSON.stringify({ error: "invalid_grant" }) };
    if (body.client_secret !== API_KEY) return refused;
    let sessionId: string;
    if (body.grant_type === "refresh_token") {
      const token = body.refresh_token ?? "";
      sessionId = token.split("/")[0] ?? "";
      if (refreshTokens.get(sessionId) !== token) return refused;
      const current = sessions.get(sessionId);
      const wanted = body.organization_id;
      // To go on in an organization, or to go to another one. Only its members can.
      if (
        current &&
        wanted &&
        (wanted !== organizationOf(current) || memberships.has(current.id))
      ) {
        const membership = wanted === ORGANIZATION_ID ? membershipOf(current) : null;
        if (membership?.status !== "active") {
          const error = "organization_membership_not_found";
          return { status: 400, body: JSON.stringify({ error, error_description: "No member" }) };
        }
        const { role } = membership;
        sessions.set(sessionId, { ...current, role, organizationId: ORGANIZATION_ID });
      }
    } else {
      const approved = codes.get(body.code ?? "");
      codes.delete(body.code ?? "");
      const challenge = createHash("sha256")
        .update(body.code_verifier ?? "")
        .digest("base64url");
      if (approved?.challenge !== challenge) return refused;
      sessionId = `session_${randomUUID()}`;
      // Only an active membership is chosen for a new session.
      const isEnded =
        organizationOf(approved.member) === ORGANIZATION_ID &&
        membershipOf(approved.member)?.status !== "active";
      sessions.set(sessionId, { ...approved.member, ...(isEnded && { organizationId: null }) });
    }
    const member = sessions.get(sessionId);
    if (!member) return refused;
    const refreshToken = `${sessionId}/${randomUUID()}`;
    refreshTokens.set(sessionId, refreshToken);
    const token = accessToken(sessionId, member);
    issued.push(sessionId, token, refreshToken);
    const user = {
      ...{ object: "user", id: member.id, email: `${member.id}@example.com` },
      ...{ email_verified: member.isVerified ?? true },
      ...{ first_name: member.firstName, last_name: null, metadata: {} },
    };
    const organizationId = organizationOf(member);
    const { impersonator } = member;
    const answer = {
      ...{ user, ...(organizationId !== null && { organization_id: organizationId }) },
      ...{ access_token: token, refresh_token: refreshToken },
      ...(impersonator && { impersonator: { email: impersonator, reason: "support" } }),
    };
    return { status: 200, body: JSON.stringify(answer) };
  }

  /** As WorkOS says: with an organization in the address, nobody else gets any further than its page. */
  const isStopped = (authorizationUrl: string, member: Member) => {
    const wanted = new URL(authorizationUrl).searchParams.get("organization_id");
    return wanted !== null && organizationOf(member) === null;
  };
  function approve(authorizationUrl: string, member: Member): { code: string; state: string } {
    const { searchParams } = new URL(authorizationUrl);
    const code = randomUUID();
    codes.set(code, { member, challenge: searchParams.get("code_challenge") ?? "" });
    return { code, state: searchParams.get("state") ?? "" };
  }
  function hostedPage(address: string): string {
    const { searchParams } = new URL(address);
    const screen = searchParams.get("screen_hint") ?? "sign-in";
    const links = people.map((member) => {
      if (isStopped(address, member)) return `<li>${member.firstName ?? member.id}: no member</li>`;
      const query = new URLSearchParams(approve(address, member)).toString();
      return `<li><a href="${searchParams.get("redirect_uri") ?? ""}?${query}">${member.firstName ?? member.id}</a></li>`;
    });
    return `<!doctype html><title>Stand-in</title><h1>Stand-in for WorkOS: ${screen}</h1><ul>${links.join("")}</ul>`;
  }

  const server = createServer((req, res) => {
    if (req.url?.startsWith("/user_management/authorize?")) {
      const page = hostedPage(`http://${req.headers.host ?? ""}${req.url}`);
      res.writeHead(200, { "content-type": "text/html" }).end(page);
      return;
    }
    void (async () => {
      let answer: Failure = { status: 404, body: "{}" };
      if (req.url === `/sso/jwks/${CLIENT_ID}`) {
        const key = { ...keys.publicKey.export({ format: "jwk" }), kid: "key", alg: "RS256" };
        answer = { status: 200, body: JSON.stringify({ keys: [key] }) };
      } else if (req.url?.startsWith("/user_management/organization_memberships?")) {
        const isAllowed = req.headers.authorization === `Bearer ${API_KEY}`;
        const address = new URL(req.url, "http://localhost");
        answer = isAllowed ? lookUp(address) : { status: 401, body: "{}" };
      } else if (req.url === "/user_management/authenticate") {
        answer = exchange((await json(req)) as Record<string, string>);
      } else if (req.url === "/user_management/sessions/revoke") {
        const { session_id } = (await json(req)) as { session_id: string };
        sessions.delete(session_id);
        state.revoked.push(session_id);
        answer = { status: 200, body: "{}" };
      }
      res.writeHead(answer.status, { "content-type": "application/json" }).end(answer.body);
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  return {
    state,
    sessions,
    memberships,
    issued,
    api: { apiHostname: "127.0.0.1", port: (server.address() as AddressInfo).port, https: false },
    /** What the WorkOS page does once the person has proved who they are. */
    approve,
    isStopped,
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
export type FakeWorkOS = Awaited<ReturnType<typeof startFakeWorkOS>>;
