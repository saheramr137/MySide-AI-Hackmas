import type { Server } from "node:http";
import type { Database } from "./database.js";

/** Less than the ten seconds that a Sprite waits before it ends a service by force. */
const GRACE_MS = 5000;

/**
 * Stops accepting requests, lets those that have started finish, and closes the database. Anything still
 * open after the grace period is cut off: a change is one transaction, so it has happened or it has not.
 */
export async function stopServer(server: Server, db: Database, graceMs = GRACE_MS): Promise<void> {
  const timer = setTimeout(() => server.closeAllConnections(), graceMs);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  clearTimeout(timer);
  if (db.isOpen) db.close();
}
