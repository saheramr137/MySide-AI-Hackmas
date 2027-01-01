import { randomUUID } from "node:crypto";
import type { IdentityProvider, Member } from "../src/modules/session/identity-provider.js";

export const realOwner: Member = { id: "user_real_owner", name: "Nadia", role: "owner" };
export const realBaker: Member = { id: "user_real_baker", name: "Karim", role: "baker" };
export const realPerson: Member = { id: "user_real_person", name: "Salma", role: "personal" };

/**
 * Signs in whoever is next, without a page of its own. For tests about what members of an organization may do. People without one
 * come from the real integration instead: see `self-service.test.ts`.
 */
export function fakeIdentity(first: Member = realOwner) {
  const sessions = new Map<string, Member>();
  const provider: IdentityProvider & { next: Member; sessions: Map<string, Member> } = {
    next: first,
    sessions,
    begin: () => {
      const state = randomUUID();
      const url = `/api/session/callback?${new URLSearchParams({ code: "code", state }).toString()}`;
      return Promise.resolve({ url, state, codeVerifier: "verifier" });
    },
    finish: () => {
      const session = randomUUID();
      sessions.set(session, provider.next);
      return Promise.resolve({ identity: provider.next, session });
    },
    check: (session: string) => {
      const identity = sessions.get(session);
      return Promise.resolve(identity ? { identity } : null);
    },
    end: (session: string) => {
      sessions.delete(session);
      return Promise.resolve();
    },
  };
  return provider;
}
