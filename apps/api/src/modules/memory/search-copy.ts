import type { MemoryCopyResponse } from "@myside/contracts";
import { transaction, type Database } from "../../infrastructure/database.js";
import { errorKind } from "../../infrastructure/error-kind.js";
import type { Owner } from "./memory.js";
import { namespaceOf, type MemoryIndex } from "./recall.js";

/*
 * Keeps a copy of conditions for searching, for people who have allowed that: those of preferences for a workspace, and the situations that somebody has
 * told about their data. SQLite decides, and the copy only helps to find the right one. What has to change there is noted in the same transaction as the
 * change itself, and carried out later. So a confirmed change is never lost, one that was taken back is never copied, and nobody waits for another
 * service.
 */

/** Something with a condition. Without one, or if its words must stay here, `when` is null and there is no copy. */
export interface Conditional {
  id: string;
  version: number;
  when: string | null;
}

/** What a service for the copy can do. Both changes can be repeated safely. */
export interface MemoryCopy {
  search: MemoryIndex;
  /** Replaces the entry. `text` is the condition, and `scope` the workspace, "global" or "data". */
  put: (
    entry: { namespace: string; id: string; version: number; scope: string; text: string },
    signal: AbortSignal,
  ) => Promise<void>;
  /** Success if there is none. */
  remove: (entry: { namespace: string; id: string }, signal: AbortSignal) => Promise<void>;
}

const LIMITS = {
  /** A copy that cannot be made is given up. What has to be removed never is. */
  attempts: 8,
  firstWaitMs: 30_000,
  longestWaitMs: 6 * 60 * 60 * 1_000,
  timeoutMs: 5_000,
} as const;

export const hasConsent = (db: Database, { tenantId, userId }: Owner): boolean =>
  db
    .prepare("SELECT 1 FROM memory_copy_consents WHERE tenant_id = ? AND user_id = ?")
    .get(tenantId, userId) !== undefined;

function addJob(
  db: Database,
  owner: Owner,
  { id, version }: Pick<Conditional, "id" | "version">,
  kind: "put" | "remove",
): void {
  db.prepare(
    `INSERT INTO memory_copy_jobs (tenant_id, user_id, namespace, memory_id, version, kind, next_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(owner.tenantId, owner.userId, namespaceOf(owner), id, version, kind, Date.now());
}

/** Notes what has to change in the copy. Call it in the transaction of the change. Without consent there is no copy, so there is nothing to note. */
export function noteChange(
  db: Database,
  owner: Owner,
  previous: Conditional | null,
  next: Conditional | null,
): void {
  if (!hasConsent(db, owner)) return;
  const isCopied = (one: Conditional | null) => one !== null && one.when !== null;
  if (previous && isCopied(previous) && (!isCopied(next) || next?.id !== previous.id))
    addJob(db, owner, previous, "remove");
  if (next && isCopied(next)) addJob(db, owner, next, "put");
}

const SITUATIONS = `SELECT id, version, content ->> '$.content.when' AS text, 'data' AS scope FROM focus_items
  WHERE tenant_id = ? AND user_id = ? AND content ->> '$.content.kind' = 'situation'
    AND ifnull(content ->> '$.isLocal', 0) = 0`;
const CONDITIONS = `SELECT id, version, situation AS text, ifnull(workspace, 'global') AS scope FROM memories
  WHERE tenant_id = ? AND user_id = ? AND situation IS NOT NULL`;
interface Copied {
  id: string;
  version: number;
  text: string;
  scope: string;
}
/** Everything of a person that may be copied, as it is now. */
const conditionsOf = (db: Database, { tenantId, userId }: Owner) =>
  db
    .prepare(`${CONDITIONS} UNION ALL ${SITUATIONS}`)
    .all(tenantId, userId, tenantId, userId) as unknown as Copied[];

/** Giving it copies what is there. Taking it back ends the searching at once, and everything that was copied is removed. */
export function setConsent(db: Database, owner: Owner, isAllowed: boolean): void {
  transaction(db, () => {
    if (isAllowed === hasConsent(db, owner)) return;
    const { tenantId, userId } = owner;
    if (isAllowed) {
      db.prepare("INSERT INTO memory_copy_consents VALUES (?, ?, ?)").run(
        tenantId,
        userId,
        Date.now(),
      );
      for (const memory of conditionsOf(db, owner)) addJob(db, owner, memory, "put");
      return;
    }
    db.prepare("DELETE FROM memory_copy_consents WHERE tenant_id = ? AND user_id = ?").run(
      tenantId,
      userId,
    );
    db.prepare(
      "DELETE FROM memory_copy_jobs WHERE tenant_id = ? AND user_id = ? AND kind = 'put'",
    ).run(tenantId, userId);
    // Also what may be on its way there now: its removal comes after it.
    for (const memory of conditionsOf(db, owner)) addJob(db, owner, memory, "remove");
  });
}

export function copyStatus(db: Database, owner: Owner, isOffered: boolean): MemoryCopyResponse {
  const { pending } = db
    .prepare(
      "SELECT count(*) AS pending FROM memory_copy_jobs WHERE tenant_id = ? AND user_id = ? AND kind = 'remove'",
    )
    .get(owner.tenantId, owner.userId) as { pending: number };
  return { isOffered, isAllowed: hasConsent(db, owner), removing: pending };
}

/** The index for one person. Without consent, or if they take it back while it is searched, its answer does not count. */
export function indexFor(
  db: Database,
  owner: Owner,
  index: MemoryIndex | undefined,
): MemoryIndex | undefined {
  if (!index || !hasConsent(db, owner)) return undefined;
  return async (query) => {
    const hits = await index(query);
    if (!hasConsent(db, owner)) throw new Error("consent was withdrawn");
    return hits;
  };
}

interface Job {
  id: number;
  tenantId: string;
  userId: string;
  namespace: string;
  memoryId: string;
  version: number;
  kind: "put" | "remove";
  attempts: number;
}

/** Carries out the jobs, one after the other. For one memory always in their order, so that nothing older comes after something newer. */
export function copyWorker(db: Database, copy: Pick<MemoryCopy, "put" | "remove">) {
  let running: Promise<void> | null = null;
  const due = () =>
    db
      .prepare(
        `SELECT id, tenant_id AS tenantId, user_id AS userId, namespace, memory_id AS memoryId, version, kind, attempts
         FROM memory_copy_jobs AS job
         WHERE next_at <= ? AND NOT EXISTS
           (SELECT 1 FROM memory_copy_jobs WHERE memory_id = job.memory_id AND id < job.id)
         ORDER BY id LIMIT 1`,
      )
      .get(Date.now()) as unknown as Job | undefined;
  const finish = (id: number) => db.prepare("DELETE FROM memory_copy_jobs WHERE id = ?").run(id);

  async function carryOut(job: Job): Promise<void> {
    const signal = AbortSignal.timeout(LIMITS.timeoutMs);
    const { namespace, memoryId: id, version } = job;
    if (job.kind === "remove") return copy.remove({ namespace, id }, signal);
    // The text is read now: what was changed, forgotten or is no longer allowed since is not copied any more.
    const now = conditionsOf(db, job).find((one) => one.id === id && one.version === version);
    if (!now || !hasConsent(db, job)) return;
    await copy.put({ namespace, id, version, scope: now.scope, text: now.text }, signal);
  }

  async function work(): Promise<void> {
    for (let job = due(); job; job = due()) {
      try {
        await carryOut(job);
        finish(job.id);
      } catch (error) {
        const attempts = job.attempts + 1;
        // Only what kind of failure: nothing of what somebody remembers belongs into a log.
        console.warn(`Memory copy failed (${job.kind}, attempt ${attempts}): ${errorKind(error)}`);
        if (job.kind === "put" && attempts >= LIMITS.attempts) {
          finish(job.id);
          continue;
        }
        const wait = Math.min(LIMITS.firstWaitMs * 2 ** (attempts - 1), LIMITS.longestWaitMs);
        db.prepare("UPDATE memory_copy_jobs SET attempts = ?, next_at = ? WHERE id = ?").run(
          attempts,
          Date.now() + wait,
          job.id,
        );
      }
    }
  }

  /** Does what is due. A second call while it works waits for the same work. */
  const run = (): Promise<void> => {
    running ??= work().finally(() => (running = null));
    return running;
  };
  return {
    run,
    /** Looks again from time to time. It keeps no process alive. */
    start(everyMs = 15_000) {
      const timer = setInterval(() => void run().catch(() => undefined), everyMs);
      timer.unref();
      void run().catch(() => undefined);
      return () => clearInterval(timer);
    },
  };
}
