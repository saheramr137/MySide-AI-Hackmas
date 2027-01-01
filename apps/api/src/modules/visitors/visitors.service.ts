import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { isIPv6 } from "node:net";
import { join } from "node:path";
import type { RequestHandler } from "express";
import { openDatabase, transaction, type Database } from "../../infrastructure/database.js";
import { errorKind } from "../../infrastructure/error-kind.js";
import { HttpError } from "../../middleware/errors.js";

/** Long enough to look around and to come back, short enough to leave nothing behind. */
export const DEMO_HOURS = 4;
/** To the model, and as many recordings, for both roles together. */
export const REQUESTS_PER_DEMO = 40;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** Far more than an open page needs, which reads its records every few seconds. */
const REQUESTS_PER_MINUTE = 600;
/** People who share an address, such as an office, can still each have one. */
const STARTS_PER_ADDRESS = 10;
const STARTS_PER_HOUR = 120;
/**
 * Everyone whose address the proxy did not name, together. A client can have the header taken out on the way by listing it in
 * "Connection", and must not escape the limit like this.
 */
const UNNAMED = "unnamed";
const SWEEP_MS = 5 * MINUTE_MS;
const IDLE_MS = 15 * MINUTE_MS;
/** 16 MB. The records need far less, and nobody can fill the disk. */
const MAX_PAGES = 4096;

export interface VisitorDemo {
  expiresAt: number;
  api: RequestHandler;
}

export interface VisitorDemos {
  /** The name of the header with the visitor's address, if there is one that can be trusted. */
  addressHeader: string | undefined;
  /** Opens a new demonstration. The token is the only way into it, and only its hash is kept. */
  start: (address: string | undefined) => { token: string; expiresAt: number };
  find: (token: string) => VisitorDemo | undefined;
  /** Deletes a demonstration and everything in it. */
  end: (token: string) => void;
  close: () => void;
}

interface Options {
  registry: Database;
  /** Where the records are kept, or null to keep them in memory. */
  directory: string | null;
  mostAtOnce: number;
  addressHeader?: string | undefined;
  /** What people can do with the records, which belong to this tenant. */
  open: (db: Database, tenantId: string) => RequestHandler;
}

interface Opened {
  db: Database;
  api: RequestHandler;
  usedAt: number;
  minute: number;
  requests: number;
}

const FILE = /^([0-9a-f-]{36})\.db(?:-wal|-shm|-journal)?$/;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Gives every visitor a database of their own, so that keeping demonstrations apart from each other and from real accounts
 * does not depend on any query being right. Each has the example records and both roles, and is deleted when it ends.
 */
export function visitorDemos(options: Options): VisitorDemos {
  const { registry, directory, mostAtOnce, addressHeader, open } = options;
  const opened = new Map<string, Opened>();
  /** When demonstrations were started, by address. In memory only: an address is personal. */
  const starts: { at: number; address: string | undefined }[] = [];

  const close = (id: string) => {
    opened.get(id)?.db.close();
    opened.delete(id);
  };

  /** Never throws. The demonstration is over by now, and a file that is still in use is deleted by a later sweep. */
  const remove = (id: string) => {
    try {
      close(id);
      if (!directory) return;
      for (const suffix of ["", "-wal", "-shm", "-journal"]) {
        rmSync(join(directory, `${id}.db${suffix}`), { force: true });
      }
    } catch (error) {
      console.error(`A demonstration could not be deleted yet: ${errorKind(error)}`);
    }
  };

  function sweep(): void {
    const now = Date.now();
    const ended = registry
      .prepare("DELETE FROM visitor_demos WHERE expires_at <= ? RETURNING id")
      .all(now) as { id: string }[];
    for (const { id } of ended) remove(id);
    // Records in memory exist only while they are open.
    if (directory) {
      for (const [id, { usedAt }] of opened) if (usedAt < now - IDLE_MS) close(id);
    }
  }

  /** What a server that was stopped in the middle left behind, or what could not be deleted before. */
  function removeStrays(): void {
    if (!directory || !existsSync(directory)) return;
    const known = registry.prepare("SELECT 1 FROM visitor_demos WHERE id = ?");
    for (const name of readdirSync(directory)) {
      const id = FILE.exec(name)?.[1];
      if (id && !known.get(id)) remove(id);
    }
  }

  function limitStarts(address: string | undefined): void {
    const now = Date.now();
    while (starts[0] && starts[0].at <= now - HOUR_MS) starts.shift();
    const refuseAfter = (limit: number, counted: typeof starts) => {
      const oldest = counted.at(-limit);
      if (!oldest) return;
      throw tooMany(oldest.at + HOUR_MS - now);
    };
    if (address) {
      refuseAfter(
        STARTS_PER_ADDRESS,
        starts.filter((start) => start.address === address),
      );
    }
    refuseAfter(STARTS_PER_HOUR, starts);
  }

  function openRecords(id: string): Opened {
    const known = opened.get(id);
    if (known) return known;
    const db = openDatabase(directory ? join(directory, `${id}.db`) : ":memory:");
    db.exec(`PRAGMA max_page_count = ${MAX_PAGES}`);
    const records = { db, api: open(db, `demo-${id}`), usedAt: Date.now(), minute: 0, requests: 0 };
    opened.set(id, records);
    return records;
  }

  // Records in memory did not survive the last server.
  if (!directory) registry.exec("DELETE FROM visitor_demos");
  sweep();
  removeStrays();
  const timer = setInterval(() => {
    // Nobody waits for this, so nothing would catch an error, and it would stop the server.
    try {
      sweep();
      removeStrays();
    } catch (error) {
      console.error(`Ended demonstrations could not be cleared up: ${errorKind(error)}`);
    }
  }, SWEEP_MS);
  timer.unref();

  return {
    addressHeader,

    start(from) {
      const address = addressHeader ? networkOf(from || UNNAMED) : undefined;
      sweep();
      limitStarts(address);
      const id = randomUUID();
      const token = randomBytes(32).toString("base64url");
      const expiresAt = Date.now() + DEMO_HOURS * HOUR_MS;
      transaction(registry, () => {
        const { open: count, next } = registry
          .prepare("SELECT count(*) AS open, min(expires_at) AS next FROM visitor_demos")
          .get() as { open: number; next: number | null };
        if (count >= mostAtOnce) throw tooMany((next ?? 0) - Date.now());
        registry
          .prepare("INSERT INTO visitor_demos VALUES (?, ?, ?)")
          .run(hash(token), id, expiresAt);
      });
      try {
        openRecords(id);
      } catch (error) {
        registry.prepare("DELETE FROM visitor_demos WHERE id = ?").run(id);
        remove(id);
        throw error;
      }
      starts.push({ at: Date.now(), address });
      return { token, expiresAt };
    },

    find(token) {
      const now = Date.now();
      const demo = registry
        .prepare("SELECT id, expires_at AS expiresAt FROM visitor_demos WHERE token_hash = ?")
        .get(hash(token)) as { id: string; expiresAt: number } | undefined;
      if (!demo || demo.expiresAt <= now) return undefined;
      const records = openRecords(demo.id);
      records.usedAt = now;
      const minute = Math.floor(now / MINUTE_MS);
      if (records.minute !== minute) Object.assign(records, { minute, requests: 0 });
      records.requests += 1;
      if (records.requests > REQUESTS_PER_MINUTE) throw tooMany((minute + 1) * MINUTE_MS - now);
      return { expiresAt: demo.expiresAt, api: records.api };
    },

    end(token) {
      const ended = registry
        .prepare("DELETE FROM visitor_demos WHERE token_hash = ? RETURNING id")
        .get(hash(token)) as { id: string } | undefined;
      if (ended) remove(ended.id);
    },

    close() {
      clearInterval(timer);
      for (const id of [...opened.keys()]) close(id);
    },
  };
}

/** A home or a server has a whole /64 of IPv6 addresses, so all of them count as one. */
function networkOf(address: string): string {
  const mapped = /^::ffff:(\d+(?:\.\d+){3})$/i.exec(address);
  if (mapped?.[1]) return mapped[1];
  if (!isIPv6(address)) return address;
  const [start = "", end] = address.toLowerCase().split("::");
  const groups = start === "" ? [] : start.split(":");
  // "::" stands for as many zeros as are missing from eight groups.
  const last = end ? end.split(":") : [];
  while (groups.length + last.length < 8) groups.push("0");
  return [...groups, ...last]
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(":");
}

const tooMany = (waitMs: number) =>
  new HttpError("RATE_LIMITED", "The demonstration is busy. Try again later", {
    retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
  });
