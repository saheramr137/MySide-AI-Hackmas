import { createHash, randomBytes } from "node:crypto";
import type { DemoRole, MeResponse, Permission, SignInOptions } from "@myside/contracts";
import { baker, owner } from "@myside/contracts/fixtures";
import { transaction, type Database } from "../../infrastructure/database.js";
import { hasDemoAccounts } from "../../infrastructure/schema.js";
import { HttpError } from "../../middleware/errors.js";
import { SignInRefused, type Identity, type IdentityProvider } from "./identity-provider.js";

export const SESSION_HOURS = 12;
/** Long enough to register, which can include waiting for an email with a code. */
export const SIGN_IN_MINUTES = 30;
/** What people without an organization store has a limit for each, and with this one for all of them. */
export const DEFAULT_PERSONAL_ACCOUNTS = 100;

/** How people can sign in to this server. With neither, nobody can. */
export interface Access {
  /** Lets anyone use a demo account without a password. */
  demoSignIn: boolean;
  identity?: IdentityProvider | undefined;
  /** Whether a file service is connected. Orders can then be brought in by owners whom `identity` has signed in. */
  exchangesOrders?: boolean;
  /** How many personal accounts there can be. Those that exist can always come back. */
  personalAccounts?: number | undefined;
}

/** Somebody who has signed in, and which records they work with. */
export interface SignedIn {
  person: MeResponse;
  /** The workspace of somebody who belongs to no organization. Everyone else works in the one of the server. */
  ownTenant?: string;
}

const PERMISSIONS: Record<MeResponse["role"], Permission[]> = {
  owner: ["orders.read", "finance.read", "demo.reset", "datasets.import", "datasets.share"],
  baker: ["orders.read", "trays.complete"],
  personal: ["datasets.import"],
};
/** A visitor could be anybody, so nothing of theirs is taken in. */
const NOT_FOR_VISITORS: readonly Permission[] = ["datasets.import", "datasets.share"];
/** Real people are in the same table, and must never be offered or accepted without their provider. */
export const DEMO_IDS: readonly string[] = [owner.user.id, baker.user.id];

interface UserRow {
  id: string;
  name: string;
  role: MeResponse["role"];
}
interface SessionRow extends UserRow {
  providerSession: string | null;
}

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * The only place where it is decided whose records somebody without an organization works with. It follows from who they are and
 * from nothing that a request says, so it is the same at every sign-in. IDs of organizations begin with "org_".
 */
const ownTenantOf = (userId: string) => `personal:${userId}`;

/** The only place where permissions are decided. */
export const toPerson = (
  { id, name, role }: UserRow,
  demo?: NonNullable<MeResponse["demo"]>,
): MeResponse => ({
  user: { id, name },
  role,
  permissions: PERMISSIONS[role].filter((one) => !demo || !NOT_FOR_VISITORS.includes(one)),
  ...(demo && { demo }),
});

export function listDemoUsers(db: Database): SignInOptions["demoUsers"] {
  const rows = db
    .prepare("SELECT id, name, role FROM users WHERE id IN (?, ?) ORDER BY role DESC")
    .all(...DEMO_IDS);
  return (rows as unknown as (UserRow & { role: DemoRole })[]).map(({ id, name, role }) => ({
    ...{ id, name, role },
  }));
}

/** Returns a new token. Only its hash is stored, so the database cannot be used to sign in. */
export function startDemoSession(db: Database, userId: string): string {
  if (!DEMO_IDS.includes(userId)) throw new HttpError("NOT_FOUND", "There is no such account");
  return transaction(db, () => insertSession(db, userId));
}

/**
 * Starts a session for someone the provider has just authenticated. For somebody new, this is all that creates their account:
 * everything or nothing is stored, and doing it again changes nothing. Their workspace needs no preparation, because it is empty.
 */
export function startProviderSession(
  db: Database,
  identity: Identity,
  session: string,
  personalAccounts = DEFAULT_PERSONAL_ACCOUNTS,
): string {
  return transaction(db, () => {
    const isNew = !db.prepare("SELECT 1 FROM users WHERE id = ?").get(identity.id);
    if (identity.isIndividual && isNew && !hasRoom(db, personalAccounts)) {
      throw new SignInRefused("full");
    }
    saveIdentity(db, identity);
    const token = insertSession(db, identity.id);
    db.prepare("INSERT INTO provider_sessions VALUES (?, ?)").run(hash(token), session);
    return token;
  });
}

/** Members with a personal account are counted as well. They are few, and nothing else says who has a workspace of their own. */
export function hasRoom(db: Database, personalAccounts = DEFAULT_PERSONAL_ACCOUNTS): boolean {
  const { count } = db
    .prepare("SELECT count(*) AS count FROM users WHERE role = 'personal'")
    .get() as { count: number };
  return count < personalAccounts;
}

function insertSession(db: Database, userId: string): string {
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
  const token = randomBytes(32).toString("base64url");
  db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(
    hash(token),
    userId,
    Date.now() + SESSION_HOURS * 3_600_000,
  );
  return token;
}

/**
 * Remembers whom the records of a real person belong to. What they may do is never read from here: the provider is asked for
 * it with every request. Until version 8 a personal account was stored as a baker, and this is what corrects it.
 */
function saveIdentity(db: Database, { id, name, role }: Identity): void {
  db.prepare(
    `INSERT INTO users VALUES (?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, role = excluded.role`,
  ).run(id, name, role);
}

function findSession(db: Database, token: string): SessionRow | undefined {
  return db
    .prepare(
      `SELECT users.id, users.name, users.role, provider_sessions.session AS providerSession
       FROM sessions
       JOIN users ON users.id = user_id
       LEFT JOIN provider_sessions USING (token_hash)
       WHERE token_hash = ? AND expires_at > ?`,
    )
    .get(hash(token), Date.now()) as SessionRow | undefined;
}

/** The person a token belongs to, if this server still accepts the way in which they signed in. */
export async function findPerson(
  db: Database,
  access: Access,
  token: string,
): Promise<SignedIn | undefined> {
  const { demoSignIn, identity: provider } = access;
  const row = findSession(db, token);
  if (!row) return undefined;
  if (row.providerSession === null) {
    // Only the example accounts have the role that is stored. Nobody else can have such a session.
    return demoSignIn && DEMO_IDS.includes(row.id) ? { person: toPerson(row) } : undefined;
  }
  if (!provider) return undefined;

  const checked = await provider.check(row.providerSession);
  // The person has signed out while the provider was asked.
  if (!findSession(db, token)) return undefined;
  if (checked?.identity.id !== row.id) {
    deleteSession(db, token);
    return undefined;
  }
  const { identity, renewed } = checked;
  if (renewed) {
    transaction(db, () => {
      saveIdentity(db, identity);
      // Changes nothing if the person has signed out in the meantime.
      db.prepare("UPDATE provider_sessions SET session = ? WHERE token_hash = ?").run(
        renewed,
        hash(token),
      );
    });
  }
  const person = toPerson(identity);
  if (identity.isIndividual) return { person, ownTenant: ownTenantOf(identity.id) };
  if (person.role === "owner" && !hasDemoAccounts(db)) {
    person.permissions = person.permissions.filter((one) => one !== "demo.reset");
  }
  // Never in `toPerson`: demo accounts and visitors are owners too, and anyone can be one of those.
  if (access.exchangesOrders && person.role === "owner") person.permissions.push("orders.exchange");
  return { person };
}

const deleteSession = (db: Database, token: string) =>
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hash(token));

/** Ends the session here first, so that it is over even if the provider cannot be reached. */
export async function endSession(db: Database, access: Access, token: string): Promise<void> {
  const session = findSession(db, token)?.providerSession;
  deleteSession(db, token);
  if (!session || !access.identity) return;
  try {
    await access.identity.end(session);
  } catch {
    // The provider's adapter has reported it, and the person is signed out of MySide.
  }
}

/** Remembers a sign-in that has begun. `state` is a secret that only this browser is given. */
export function saveSignIn(db: Database, state: string, codeVerifier: string): void {
  transaction(db, () => {
    db.prepare("DELETE FROM sign_ins WHERE expires_at <= ?").run(Date.now());
    db.prepare("INSERT INTO sign_ins VALUES (?, ?, ?)").run(
      hash(state),
      codeVerifier,
      Date.now() + SIGN_IN_MINUTES * 60_000,
    );
  });
}

/** Returns the verifier once. Reading and removing it is one step, so a callback cannot be replayed. */
export function takeSignIn(db: Database, state: string): string | undefined {
  const row = db
    .prepare("DELETE FROM sign_ins WHERE state_hash = ? RETURNING code_verifier, expires_at")
    .get(hash(state)) as { code_verifier: string; expires_at: number } | undefined;
  return row && row.expires_at > Date.now() ? row.code_verifier : undefined;
}
