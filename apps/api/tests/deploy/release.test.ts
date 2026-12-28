import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createPackage } from "../../deploy/package.js";
import { deploy, rollback, sprite, status, type Host, type Service } from "../../deploy/release.js";

// Real processes, packages, links and databases. Only what a Sprite provides is replaced.

vi.setConfig({ testTimeout: 30_000 });

const GATEWAY = "http://sprite.internal/v1/gateway/gemini/test";
const SECRET = "value-that-must-not-be-logged";

/** A small server that behaves like the real one, or breaks in one way. */
const app = ({ schema = 4, broken = "" } = {}) => `
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
const { PORT, HOST, DATABASE_PATH } = process.env;
console.log("private output");
const db = new DatabaseSync(DATABASE_PATH);
const { user_version } = db.prepare("PRAGMA user_version").get();
if (user_version > ${schema}) throw new Error("newer database");
db.exec("PRAGMA user_version = ${schema}");
const isLive = PORT === process.env.LIVE_PORT;
const broken = ${JSON.stringify(broken)};
createServer((request, response) => {
  const answer = (status, body) => { response.statusCode = status; response.end(body); };
  if (request.url === "/api/health") return answer(broken === "health" || (broken === "live" && isLive) ? 500 : 200);
  if (request.url === "/api/orders") return answer(broken === "open" ? 200 : 401);
  if (request.url === "/api/session/options") return answer(200, JSON.stringify({ demoUsers: broken === "demo" ? ["x"] : [] }));
  answer(200, "<!doctype html>");
}).listen(Number(PORT), HOST);
`;

let home: string;
let database: string;
let service: Service;
let gateway: string | null;
let live: ChildProcess | undefined;
let failInstall: boolean;
let lines: string[];

const current = () => join(home, "myside-current");
const releases = () => join(home, "myside-releases");
const releaseNames = () => fs.readdirSync(releases()).filter((name) => /^[0-9a-f]{12}-/.test(name));
const commit = (digit: string) => digit.repeat(40);

async function stop(): Promise<void> {
  const child = live;
  live = undefined;
  if (!child || child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.kill();
  await exited;
}

const host: Host = {
  service: () => Promise.resolve(service),
  geminiGateway: () => Promise.resolve(gateway),
  installDependencies: () =>
    failInstall ? Promise.reject(new Error("npm ci failed")) : Promise.resolve(),
  point(link, dir) {
    // Windows cannot rename over a link to a directory. The Sprite's version is tested on Linux below.
    fs.rmSync(link, { force: true });
    fs.symlinkSync(dir, link, "junction");
  },
  async restart() {
    await stop();
    const [node = "", ...args] = service.process.argv;
    live = spawn(node, args, {
      cwd: fs.realpathSync(current()),
      env: { SystemRoot: process.env.SystemRoot, ...service.process.env },
      stdio: "ignore",
    });
  },
  runningIn: () => (live?.exitCode === null ? [fs.realpathSync(current())] : []),
};

const options = () => ({
  home,
  host,
  startTimeoutMs: 1_500,
  log: (line: string) => void lines.push(line),
});

/** Builds a package the same way as the workflow. */
function build(source: string) {
  const root = fs.mkdtempSync(join(home, "build-"));
  const files = {
    "package.json": '{"type":"module"}',
    "package-lock.json": "{}",
    "packages/contracts/package.json": "{}",
    "packages/contracts/dist/index.js": "",
    "apps/api/package.json": '{"type":"module"}',
    "apps/api/dist/server.js": source,
    "apps/web/package.json": "{}",
    "apps/web/dist/index.html": "",
  };
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(join(root, name, ".."), { recursive: true });
    fs.writeFileSync(join(root, name), content);
  }
  return { root, ...createPackage(root) };
}

function release(digit: string, source: string, change: { allowSchemaChange?: boolean } = {}) {
  const { archive, sha256 } = build(source);
  const path = join(home, `${digit}.tgz`);
  fs.writeFileSync(path, archive);
  return deploy({ commit: commit(digit), sha256, archive: path, ...change }, options());
}

const saved = () => {
  const db = new DatabaseSync(database, { readOnly: true });
  const row = db.prepare("SELECT note, (SELECT user_version FROM pragma_user_version) v FROM t");
  const result = row.get();
  db.close();
  return { note: result?.note, schema: result?.v };
};

const health = async () =>
  (await fetch(`http://127.0.0.1:${service.process.env.PORT}/api/health`)).status;

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });

/** Starts the live server and waits until it holds its port. Until then, any other test could be given the same one. */
async function startLive(): Promise<void> {
  for (;;) {
    await host.restart();
    while (live?.exitCode === null) {
      if (await health().catch(() => null)) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const port = String(await freePort());
    Object.assign(service.process.env, { PORT: port, LIVE_PORT: port });
  }
}

beforeEach(async () => {
  home = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "myside-deploy-")));
  database = join(home, "myside-data", "myside.db");
  fs.mkdirSync(releases());
  fs.mkdirSync(join(home, "myside-data"));
  const db = new DatabaseSync(database);
  db.exec("CREATE TABLE t (note TEXT); INSERT INTO t VALUES ('kept'); PRAGMA user_version = 4");
  db.close();

  // The first installation was made by hand, so it has no release.json.
  const first = join(home, "myside", "apps", "api", "dist");
  fs.mkdirSync(first, { recursive: true });
  fs.writeFileSync(join(first, "../package.json"), '{"type":"module"}');
  fs.writeFileSync(join(first, "server.js"), app());
  host.point(current(), join(home, "myside"));

  const port = await freePort();
  const flags = ["--disable-warning=ExperimentalWarning", "apps/api/dist/server.js"];
  gateway = GATEWAY;
  failInstall = false;
  lines = [];
  service = {
    exposure: "authenticated",
    process: {
      argv: [process.execPath, ...flags],
      cwd: current(),
      env: {
        NODE_ENV: "production",
        HOST: "0.0.0.0",
        PORT: String(port),
        LIVE_PORT: String(port),
        DATABASE_PATH: database,
        GEMINI_API_KEY: SECRET,
        GOOGLE_GEMINI_BASE_URL: GATEWAY,
      },
    },
  };
  await startLive();
});

afterEach(async () => {
  await stop();
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const liveDir = () => fs.realpathSync(current());
const isFirst = () => liveDir() === join(home, "myside");

it("puts a release live, records it and leaves the data and the service definition alone", async () => {
  const before = structuredClone(service);
  await release("a", app());

  expect(await health()).toBe(200);
  expect(liveDir()).toContain("aaaaaaaaaaaa-");
  expect(saved()).toEqual({ note: "kept", schema: 4 });
  expect(service).toEqual(before);
  lines = [];
  status(options());
  expect(lines[0]).toContain(commit("a"));
  expect(lines[1]).toMatch(/^\d{4}-.*Z deploy a{40}$/);
});

it.each([
  ["does not become healthy", "health", "/api/health fails"],
  ["shows orders without sign-in", "open", "orders are not protected"],
  ["offers demo accounts", "demo", "demo accounts are not turned off"],
])("keeps the live release if the new one %s", async (_name, broken, reason) => {
  await expect(release("b", app({ broken }))).rejects.toThrow(reason);
  expect(isFirst()).toBe(true);
  expect(releaseNames()).toEqual([]);
  expect(live?.exitCode).toBeNull(); // It was not even restarted.
});

it("keeps the live release if the package is damaged or the installation fails", async () => {
  const path = join(home, "x.tgz");
  fs.writeFileSync(path, "damaged");
  const request = { commit: commit("b"), archive: path };
  await expect(deploy({ ...request, sha256: "0".repeat(64) }, options())).rejects.toThrow("SHA");
  const sha256 = createHash("sha256").update("damaged").digest("hex");
  await expect(deploy({ ...request, sha256 }, options())).rejects.toThrow("cannot be unpacked");
  failInstall = true;
  await expect(release("b", app())).rejects.toThrow("npm ci failed");
  expect(isFirst()).toBe(true);
  expect(releaseNames()).toEqual([]);
});

it("returns to the earlier release if the new one fails after the switch", async () => {
  await expect(release("c", app({ broken: "live" }))).rejects.toThrow(
    "The earlier release is live again",
  );
  expect(isFirst()).toBe(true);
  expect(await health()).toBe(200);
  expect(saved()).toEqual({ note: "kept", schema: 4 });
});

it("needs approval for a schema change, and tries it on a copy only", async () => {
  await expect(release("d", app({ schema: 5 }))).rejects.toThrow("needs approval");
  expect(saved()).toEqual({ note: "kept", schema: 4 });
  expect(isFirst()).toBe(true);
});

it("backs up before an approved schema change, and never rolls back over one", async () => {
  await expect(
    release("d", app({ schema: 5, broken: "live" }), { allowSchemaChange: true }),
  ).rejects.toThrow("nothing was rolled back");
  expect(saved()).toEqual({ note: "kept", schema: 5 });
  const backups = join(home, "myside-data", "backups");
  const [backup = ""] = fs.readdirSync(backups);
  const db = new DatabaseSync(join(backups, backup), { readOnly: true });
  expect(db.prepare("PRAGMA user_version").get()).toEqual({ user_version: 4 });
  db.close();
});

it("rolls back by hand, but not to a release that cannot read the database", async () => {
  await release("a", app());
  await rollback(undefined, options());
  expect(isFirst()).toBe(true);
  expect(await health()).toBe(200);

  await release("d", app({ schema: 5 }), { allowSchemaChange: true });
  await expect(rollback(undefined, options())).rejects.toThrow("refused before going live");
  expect(liveDir()).toContain("dddddddddddd-");
  expect(await health()).toBe(200);
  expect(saved()).toEqual({ note: "kept", schema: 5 });
});

it("keeps three releases at most, and never deletes the live one, the one before it or data", async () => {
  for (const digit of ["1", "2", "3", "4", "5"]) await release(digit, app());
  expect(releaseNames().map((name) => name[0])).toEqual(["3", "4", "5"]);
  expect(liveDir()).toContain("555555555555-");
  expect(fs.existsSync(join(home, "myside"))).toBe(true);
  expect(saved()).toEqual({ note: "kept", schema: 4 });
});

it.each<[string, () => void]>([
  ["not private", () => (service.exposure = "public")],
  ["myside-current", () => (service.process.cwd = join(home, "myside"))],
  ["NODE_ENV", () => (service.process.env.NODE_ENV = "development")],
  ["does not exist", () => (service.process.env.DATABASE_PATH = join(home, "other.db"))],
  ["connector is not connected", () => (gateway = null)],
  ["does not use the connector", () => delete service.process.env.GOOGLE_GEMINI_BASE_URL],
])("does nothing if the service is wrong: %s", async (reason, change) => {
  change();
  await expect(release("a", app())).rejects.toThrow(reason);
  expect(releaseNames()).toEqual([]);
});

it("refuses a database inside a release, where it would be deleted one day", async () => {
  const inside = join(home, "myside", "myside.db");
  fs.copyFileSync(database, inside);
  service.process.env.DATABASE_PATH = inside;
  await expect(release("a", app())).rejects.toThrow("inside a release");
});

it("prints neither variables nor output of the app, not even when it fails", async () => {
  await release("a", app());
  const error = await release("b", app({ broken: "health" })).catch(String);
  const printed = [...lines, error].join("\n");
  for (const text of [SECRET, GATEWAY, "private output"]) expect(printed).not.toContain(text);
  expect(fs.readFileSync(join(releases(), "last-failure.log"), "utf8")).toContain("private output");
});

it.skipIf(process.platform !== "linux")(
  "on Linux, moves the link in one step and finds the server that runs there",
  async () => {
    const other = join(home, "other");
    fs.mkdirSync(other);
    const { argv } = service.process;
    expect(sprite.runningIn(argv)).toEqual([join(home, "myside")]);
    sprite.point(current(), other);
    expect(liveDir()).toBe(other);
    expect(sprite.runningIn(argv)).toEqual([join(home, "myside")]); // Until the restart.
    await stop();
    expect(sprite.runningIn(argv)).toEqual([]);
  },
);

it("does not package local files that must stay local", () => {
  const { root } = build(app());
  fs.writeFileSync(join(root, ".env"), SECRET); // Beside the listed paths: left out.
  expect(createPackage(root).archive.length).toBeGreaterThan(0);
  for (const name of [".env", "data.db", "node_modules"]) {
    const path = join(root, "apps/api/dist", name);
    fs.writeFileSync(path, SECRET);
    expect(() => createPackage(root)).toThrow("Must not be deployed");
    fs.rmSync(path);
  }
});
