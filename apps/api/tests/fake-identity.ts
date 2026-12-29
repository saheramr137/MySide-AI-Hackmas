import { randomUUID } from "node:crypto";
import type { Identity, IdentityProvider } from "../src/modules/session/identity-provider.js";

export const realOwner: Identity = { id: "user_real_owner", name: "Nadia", role: "owner" };
export const realBaker: Identity = { id: "user_real_baker", name: "Karim", role: "baker" };
export const realPerson: Identity = { id: "user_real_person", name: "Salma", role: "personal" };

/** Signs in whoever is next, without a page of its own. For tests about what real accounts may do. */
export function fakeIdentity(first: Identity = realOwner) {
  const sessions = new Map<string, Identity>();
  const provider: IdentityProvider & { next: Identity; sessions: Map<string, Identity> } = {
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
