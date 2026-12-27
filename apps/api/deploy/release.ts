/**
 * Runs on the Sprite, started by `send.ts` or by hand: node release.mts deploy|rollback|status
 *
 * The service always starts in the `myside-current` link. A release goes live by moving that link and
 * restarting, so nothing here rewrites the service: its variables, connector and private access stay.
 * Node.js runs this file directly, so it may import only built-in modules.
 *
 * The repository is public, and so are its workflow logs: print no addresses, variables or app output.
 */
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import { createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { basename, delimiter, dirname, join, relative, sep } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { parseArgs, promisify } from "node:util";

const run = promisify(execFile);

/** Counts the live release and the one before it. */
const KEPT_RELEASES = 3;
const START_TIMEOUT_MS = 30_000;

export interface Service {
  exposure?: string;
  process: { argv: string[]; cwd: string; env: Record<string, string> };
}

/** What only a Sprite can do. Tests replace it. */
export interface Host {
  service(): Promise<Service>;
  /** The address of the Gemini connector, or null if this Sprite may not use it. Calls no model. */
  geminiGateway(): Promise<string | null>;
  installDependencies(dir: string, node: string): Promise<void>;
  /** Makes the link lead to a release, without a moment in which it leads nowhere. */
  point(link: string, dir: string): void;
  restart(): Promise<void>;
  /** The directories, with links resolved, in which the service's command is running. */
  runningIn(argv: readonly string[]): string[];
}

export interface Options {
  home: string;
  host: Host;
  startTimeoutMs?: number;
  log?: (line: string) => void;
}

interface Release {
  commit: string;
  sha256: string;
  createdAt: string;
}

interface HistoryEntry {
  at: string;
  action: "deploy" | "rollback";
  commit: string;
  from: string;
  to: string;
}

const at = (home: string) => {
  const releases = join(home, "myside-releases");
  return {
    current: join(home, "myside-current"),
    releases,
    history: join(releases, "history.jsonl"),
    failure: join(releases, "last-failure.log"),
  };
};

export async function deploy(
  request: { commit: string; sha256: string; archive: string; allowSchemaChange?: boolean },
  options: Options,
): Promise<void> {
  const { commit, sha256, archive, allowSchemaChange = false } = request;
  const { home, host, log = console.log } = options;
  const { releases } = at(home);
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error("Expected a full commit ID");
  const content = fs.readFileSync(archive);
  if (createHash("sha256").update(content).digest("hex") !== sha256) {
    throw new Error("The package arrived damaged: its SHA-256 differs");
  }
  const service = await inspectService(options);

  const createdAt = new Date().toISOString();
  const dir = join(releases, `${commit.slice(0, 12)}-${createdAt.replace(/\D/g, "").slice(0, 14)}`);
  fs.mkdirSync(dir);
  let isLive = false;
  try {
    await unpack(content, dir);
    const release: Release = { commit, sha256, createdAt };
    fs.writeFileSync(join(dir, "release.json"), JSON.stringify(release));
    await host.installDependencies(dir, nodeOf(service));
    log("Installed");

    const { schemaBefore, schemaAfter } = await rehearse(dir, service, options);
    log("Healthy on a copy of the database");
    if (schemaBefore !== schemaAfter) {
      if (!allowSchemaChange) {
        throw new Error("It changes the database schema, which needs approval in a manual run");
      }
      const kept = join(dirname(databaseOf(service)), "backups", `before-${basename(dir)}.db`);
      fs.mkdirSync(dirname(kept), { recursive: true, mode: 0o700 });
      await copyDatabase(databaseOf(service), kept);
      log("Database backed up");
    }
    isLive = true;
    await activate("deploy", dir, commit, options);
  } catch (error) {
    // Once it has been live it is kept, because the service may still depend on it.
    if (!isLive) fs.rmSync(dir, { recursive: true, force: true });
    throw error;
  }
  removeOldReleases(options);
}

/** Returns to the release that was live before the last change, or to a named one. */
export async function rollback(name: string | undefined, options: Options): Promise<void> {
  const { releases } = at(options.home);
  const known = readHistory(options.home);
  const last = known.at(-1);
  if (!last) throw new Error("Nothing has been deployed yet");
  const target = name
    ? known.flatMap(({ from, to }) => [from, to]).find((dir) => basename(dir) === name)
    : last.from;
  if (!target || !fs.existsSync(target)) throw new Error(`No such release in ${releases}`);
  const service = await inspectService(options);
  // An older server refuses a newer database, and starting it on a copy shows that.
  await rehearse(target, service, options);
  await activate("rollback", target, commitOf(target), options);
}

export function status({ home, log = console.log }: Options): void {
  const live = fs.realpathSync(at(home).current);
  log(`Live: ${basename(live)}, commit ${commitOf(live)}`);
  for (const { at: time, action, commit } of readHistory(home)) log(`${time} ${action} ${commit}`);
}

/** Refuses to go on unless the service is private, in production mode and set up for the connector. */
async function inspectService({ home, host }: Options): Promise<Service> {
  const service = await host.service();
  const { exposure, process: definition } = service;
  const { env, cwd } = definition;
  const problems: string[] = [];
  if (exposure !== "authenticated") problems.push("it is not private");
  if (cwd !== at(home).current) problems.push("it does not start in myside-current");
  if (env.NODE_ENV !== "production") problems.push("NODE_ENV is not production");
  const database = env.DATABASE_PATH;
  if (!database || !fs.existsSync(database)) problems.push("its database does not exist");
  else if (isInside(at(home).releases, database) || isInside(fs.realpathSync(cwd), database)) {
    problems.push("its database is inside a release");
  }
  const gateway = await host.geminiGateway();
  if (!gateway) problems.push("the Gemini connector is not connected");
  else if (env.GOOGLE_GEMINI_BASE_URL !== gateway) problems.push("it does not use the connector");
  if (problems.length > 0) throw new Error(`The service is not ready: ${problems.join(", ")}`);
  return service;
}

/** Starts a release beside the live one, reachable only from this machine, on a copy of the database. */
async function rehearse(dir: string, service: Service, options: Options) {
  const { argv, env } = service.process;
  const [node = "", ...args] = argv;
  const temporary = fs.mkdtempSync(join(tmpdir(), "myside-rehearsal-"));
  const copy = join(temporary, "copy.db");
  let output = "";
  try {
    await copyDatabase(databaseOf(service), copy);
    const schemaBefore = schemaVersion(copy);
    const port = await freePort();
    const child = spawn(node, args, {
      cwd: dir,
      env: {
        ...systemEnv(),
        ...env,
        HOST: "127.0.0.1",
        PORT: String(port),
        DATABASE_PATH: copy,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const exited = new Promise<void>((resolve) => {
      child.once("exit", () => resolve());
      child.once("error", () => resolve());
    });
    for (const stream of [child.stdout, child.stderr]) {
      stream.on("data", (data: Buffer) => (output = (output + data.toString()).slice(-20_000)));
    }
    try {
      await untilHealthy(port, options, () => child.exitCode === null);
    } finally {
      child.kill();
      const force = setTimeout(() => child.kill("SIGKILL"), 10_000);
      await exited;
      clearTimeout(force);
    }
    return { schemaBefore, schemaAfter: schemaVersion(copy) };
  } catch (error) {
    fs.writeFileSync(at(options.home).failure, output, { mode: 0o600 });
    throw new Error(`The release was refused before going live: ${messageOf(error)}`, {
      cause: error,
    });
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function activate(
  action: HistoryEntry["action"],
  dir: string,
  commit: string,
  options: Options,
): Promise<void> {
  const { home, host, log = console.log } = options;
  const { current, history } = at(home);
  const from = fs.realpathSync(current);
  const to = fs.realpathSync(dir);
  const service = await host.service();
  const schema = schemaVersion(databaseOf(service));

  const goTo = async (target: string) => {
    host.point(current, target);
    await host.restart();
    const { argv, env } = service.process;
    await untilHealthy(Number(env.PORT), options, () => {
      const directories = host.runningIn(argv);
      return directories.length === 1 && directories[0] === target;
    });
  };

  try {
    await goTo(to);
    await inspectService(options);
  } catch (error) {
    const reason = messageOf(error);
    if (schemaVersion(databaseOf(service)) !== schema) {
      throw new Error(
        `Unhealthy after the switch: ${reason}. The database is already upgraded, so the earlier release cannot use it and nothing was rolled back`,
        { cause: error },
      );
    }
    await goTo(from).catch((failure: unknown) => {
      throw new Error(`Unhealthy after the switch, and so is the earlier release: ${reason}`, {
        cause: failure,
      });
    });
    throw new Error(`Unhealthy after the switch: ${reason}. The earlier release is live again`, {
      cause: error,
    });
  }
  const entry: HistoryEntry = { at: new Date().toISOString(), action, commit, from, to };
  fs.appendFileSync(history, `${JSON.stringify(entry)}\n`);
  log(`Live: commit ${commit} at ${entry.at}`);
}

/** Deletes only directories that `deploy` made. Databases and their backups are never inside them. */
function removeOldReleases({ home }: Options): void {
  const { current, releases } = at(home);
  const live = fs.realpathSync(current);
  const inUse = new Set([live, readHistory(home).at(-1)?.from]);
  const others = fs
    .readdirSync(fs.realpathSync(releases))
    .map((name) => join(fs.realpathSync(releases), name))
    .filter((dir) => fs.existsSync(join(dir, "release.json")) && !inUse.has(dir))
    .sort((a, b) => createdAt(b).localeCompare(createdAt(a)));
  for (const dir of others.slice(KEPT_RELEASES - inUse.size)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Healthy means: it answers, the web app is there, and nobody gets in without signing in. */
async function untilHealthy(
  port: number,
  { startTimeoutMs = START_TIMEOUT_MS }: Options,
  isRunning: () => boolean,
): Promise<void> {
  const deadline = Date.now() + startTimeoutMs;
  const get = async (path: string) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      signal: AbortSignal.timeout(5_000),
    });
    return { status: response.status, body: await response.text() };
  };
  for (;;) {
    let problem = "it does not run";
    try {
      if (isRunning()) {
        problem = "it does not answer";
        const health = await get("/api/health");
        const orders = await get("/api/orders");
        const signIn = await get("/api/session/options");
        const page = await get("/");
        if (health.status !== 200) problem = "/api/health fails";
        else if (orders.status !== 401) problem = "orders are not protected by sign-in";
        else if (!hasNoDemoUsers(signIn.body)) problem = "demo accounts are not turned off";
        else if (page.status !== 200 || !/^<!doctype html/i.test(page.body))
          problem = "the web app is missing";
        else return;
      }
    } catch {
      // Not listening yet.
    }
    if (Date.now() > deadline) throw new Error(problem);
    await sleep(100);
  }
}

function hasNoDemoUsers(body: string): boolean {
  const { demoUsers } = JSON.parse(body) as { demoUsers?: unknown };
  return Array.isArray(demoUsers) && demoUsers.length === 0;
}

async function unpack(content: Buffer, dir: string): Promise<void> {
  const tar = spawn("tar", ["-xzf", "-", "--no-same-owner"], {
    cwd: dir,
    stdio: ["pipe", "ignore", "ignore"],
  });
  const code = new Promise((resolve, reject) => tar.once("error", reject).once("close", resolve));
  tar.stdin.on("error", () => undefined); // The exit code tells.
  tar.stdin.end(content);
  if ((await code) !== 0) throw new Error("The package cannot be unpacked");
}

const nodeOf = (service: Service) => service.process.argv[0] ?? "";
const databaseOf = (service: Service) => service.process.env.DATABASE_PATH ?? "";
const messageOf = (error: unknown) => (error instanceof Error ? error.message : "unknown error");
const systemEnv = () => ({ PATH: process.env.PATH, SystemRoot: process.env.SystemRoot });

function isInside(parent: string, path: string): boolean {
  const way = relative(parent, path);
  return way !== ".." && !way.startsWith(`..${sep}`) && way !== path;
}

async function copyDatabase(from: string, to: string): Promise<void> {
  const source = new DatabaseSync(from, { readOnly: true });
  try {
    await backup(source, to);
  } finally {
    source.close();
  }
}

function schemaVersion(path: string): number {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return Number(db.prepare("PRAGMA user_version").get()?.user_version);
  } finally {
    db.close();
  }
}

function readRelease(dir: string): Release | null {
  const file = join(dir, "release.json");
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Release) : null;
}
const createdAt = (dir: string) => readRelease(dir)?.createdAt ?? "";
const commitOf = (dir: string) => readRelease(dir)?.commit ?? "unknown";

function readHistory(home: string): HistoryEntry[] {
  const { history } = at(home);
  if (!fs.existsSync(history)) return [];
  const lines = fs.readFileSync(history, "utf8").split("\n").filter(Boolean);
  return lines.map((line) => JSON.parse(line) as HistoryEntry);
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer().once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(typeof address === "object" ? (address?.port ?? 0) : 0));
    });
  });
}

export const sprite: Host = {
  async service() {
    const { stdout } = await run("sprite-env", ["services", "get", "http"]);
    return (JSON.parse(stdout) as { service: Service }).service;
  },
  async geminiGateway() {
    const { stdout } = await run("sprite-env", ["connectors", "find", "gemini"]);
    const found = JSON.parse(stdout) as {
      match: string;
      connector?: { gateway_base_url?: string };
    };
    return found.match === "connected" ? (found.connector?.gateway_base_url ?? null) : null;
  },
  async installDependencies(dir, node) {
    // The npm next to the service's own Node.js, so that both versions match.
    const env = { ...process.env, PATH: dirname(node) + delimiter + (process.env.PATH ?? "") };
    const args = ["ci", "--omit=dev", "-w", "@myside/api", "--ignore-scripts", "--engine-strict"];
    await run(join(dirname(node), "npm"), [...args, "--no-audit", "--no-fund"], {
      cwd: dir,
      env,
      timeout: 5 * 60_000,
      maxBuffer: 16 * 1024 * 1024,
    }).catch(() => {
      throw new Error("npm ci failed");
    });
  },
  point(link, dir) {
    const next = `${link}.next`;
    fs.rmSync(next, { force: true });
    fs.symlinkSync(dir, next);
    fs.renameSync(next, link);
  },
  async restart() {
    await run("sprite-env", ["services", "restart", "http"]);
  },
  runningIn(argv) {
    const command = argv.join("\0") + "\0";
    return fs.readdirSync("/proc").flatMap((pid) => {
      if (!/^\d+$/.test(pid)) return [];
      try {
        if (fs.readFileSync(`/proc/${pid}/cmdline`, "utf8") !== command) return [];
        return fs.readlinkSync(`/proc/${pid}/cwd`);
      } catch {
        return []; // It ended meanwhile, or belongs to someone else.
      }
    });
  },
};

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      commit: { type: "string", default: "" },
      sha256: { type: "string", default: "" },
      archive: { type: "string", default: "" },
      "allow-schema-change": { type: "boolean", default: false },
    },
  });
  const options: Options = { home: homedir(), host: sprite };
  const [action, name] = positionals;
  if (action === "status") return status(options);
  if (action === "rollback") return rollback(name, options);
  if (action !== "deploy") throw new Error("Expected deploy, rollback or status");
  const { "allow-schema-change": allowSchemaChange, ...request } = values;
  try {
    await deploy({ ...request, allowSchemaChange }, options);
  } finally {
    fs.rmSync(request.archive, { force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(`FAILED: ${messageOf(error)}`);
    process.exitCode = 1;
  });
}
