import { createHash, randomBytes } from "node:crypto";
import type { MeResponse, Permission, SignInOptions } from "@myside/contracts";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";

export const SESSION_HOURS = 12;

const PERMISSIONS: Record<MeResponse["role"], Permission[]> = {
  owner: ["orders.read", "finance.read"],
  baker: ["orders.read", "trays.complete"],
};

interface UserRow {
  id: string;
  name: string;
  role: MeResponse["role"];
}

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export function listUsers(db: Database): SignInOptions["demoUsers"] {
  const rows = db.prepare("SELECT id, name, role FROM users ORDER BY role DESC").all();
  return (rows as unknown as UserRow[]).map(({ id, name, role }) => ({ id, name, role }));
}

/** Returns a new token. Only its hash is stored, so the database cannot be used to sign in. */
export function startSession(db: Database, userId: string): string {
  if (!db.prepare("SELECT 1 FROM users WHERE id = ?").get(userId)) {
    throw new HttpError("NOT_FOUND", "There is no such account");
  }
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
  const token = randomBytes(32).toString("base64url");
  db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(
    hash(token),
    userId,
    Date.now() + SESSION_HOURS * 3_600_000,
  );
  return token;
}

export function endSession(db: Database, token: string): void {
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hash(token));
}

/** The person a token belongs to, with permissions decided here and nowhere else. */
export function findPerson(db: Database, token: string): MeResponse | undefined {
  const row = db
    .prepare(
      `SELECT users.id, users.name, users.role FROM sessions JOIN users ON users.id = user_id
       WHERE token_hash = ? AND expires_at > ?`,
    )
    .get(hash(token), Date.now()) as UserRow | undefined;
  return (
    row && {
      user: { id: row.id, name: row.name },
      role: row.role,
      permissions: [...PERMISSIONS[row.role]],
    }
  );
}
