import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { traysOfFivePreview } from "@myside/contracts/fixtures";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { openDatabase, type Database } from "../src/infrastructure/database.js";
import type { Assistant } from "../src/modules/agent/assistant.js";
import type { Transcriber } from "../src/modules/agent/transcriber.js";
import { startServer, type Client, type TestServer } from "./server.js";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const START = Date.UTC(2026, 11, 28, 9);
const OPEN_FAILURE = { kind: "failure", reason: "not_understood" } as const;

let servers: TestServer[] = [];
const interpret = vi.fn<Assistant>();
const transcribe = vi.fn<Transcriber>();
const start = async (options: Parameters<typeof startServer>[0] = {}) => {
  const server = await startServer({ interpret, transcribe, ...options });
  servers.push(server);
  return server;
};
const ask = (person: Client, request = "Show full trays") =>
  person.post("/api/agent/preview", { workspace: "orders", request, locale: "en" });
const speak = (server: TestServer, { cookie }: Client) =>
  fetch(`${server.url}/api/agent/transcribe`, {
    method: "POST",
    headers: { cookie, "content-type": "audio/ogg" },
    body: "OggS sound",
  });
/** Requests sent earlier, without waiting for them. */
const sentBefore = (db: Database, userId: string, count: number, at: number) => {
  const add = db.prepare("INSERT INTO provider_requests VALUES (?, 'model', ?)");
  for (let i = 0; i < count; i++) add.run(userId, at);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  interpret.mockReset().mockResolvedValue(OPEN_FAILURE);
  transcribe.mockReset().mockResolvedValue({ text: "Show full trays", unsure: [] });
});
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(servers.map((server) => server.stop()));
  servers = [];
  vi.restoreAllMocks();
});

test("a person can ask ten times in a minute, even at the same moment, and is told when to return", async () => {
  const server = await start();
  const [baker, owner] = [await server.signIn("baker"), await server.signIn("owner")];
  const answers = await Promise.all(Array.from({ length: 12 }, () => ask(baker)));
  expect(answers.map(({ status }) => status).sort()).toEqual([
    ...Array<number>(10).fill(200),
    ...[429, 429],
  ]);
  expect(interpret).toHaveBeenCalledTimes(10);

  vi.setSystemTime(START + 20_000);
  const refused = await ask(baker);
  expect(refused.body).toMatchObject({ error: { code: "RATE_LIMITED" } });
  expect(refused.headers.get("retry-after")).toBe("40");
  // Everything that costs nothing still works, and so does everyone else.
  expect((await baker.get("/api/orders")).status).toBe(200);
  expect((await ask(owner)).status).toBe(200);

  vi.setSystemTime(START + MINUTE);
  expect((await ask(baker)).status).toBe(200);
});

test("each person has a limit for a day, and everyone together has another", async () => {
  const server = await start({ dailyLimit: 200 });
  const [baker, owner] = [await server.signIn("baker"), await server.signIn("owner")];
  sentBefore(server.db, "user-baker", 150, START - DAY / 2);
  const refused = await ask(baker);
  expect(refused.status).toBe(429);
  expect(refused.headers.get("retry-after")).toBe(String(DAY / 2 / 1000));
  expect((await ask(owner)).status).toBe(200);

  sentBefore(server.db, "user-owner", 49, START - DAY / 2);
  expect((await ask(owner)).status).toBe(429);
  // A day later there is room again, and nothing older is kept.
  vi.setSystemTime(START + DAY / 2);
  expect((await ask(await server.signIn("owner"))).status).toBe(200);
  expect(server.db.prepare("SELECT count(*) AS n FROM provider_requests").get()).toEqual({ n: 2 });
});

test("a limit of 0 stops both providers, and nothing else", async () => {
  const server = await start({ dailyLimit: 0 });
  const baker = await server.signIn("baker");
  expect((await ask(baker)).status).toBe(429);
  expect((await speak(server, baker)).status).toBe(429);
  expect(interpret).not.toHaveBeenCalled();
  expect(transcribe).not.toHaveBeenCalled();
  expect((await baker.get("/api/view?workspace=orders")).status).toBe(200);
});

test("recordings have their own limit, and a request that failed was still counted", async () => {
  const server = await start();
  const baker = await server.signIn("baker");
  transcribe.mockRejectedValue(new Error("down"));
  for (let i = 0; i < 10; i++) expect((await speak(server, baker)).status).toBe(500);
  expect((await speak(server, baker)).status).toBe(429);
  expect((await ask(baker)).status).toBe(200);
});

test("only a request that would reach a provider is counted", async () => {
  const server = await start();
  const baker = await server.signIn("baker");
  await baker.post("/api/agent/preview", { workspace: "orders", request: "", locale: "en" });
  await server.anonymous.post("/api/agent/preview", { workspace: "orders", request: "x" });
  // Without a model, set phrases are free.
  const withoutModel = await start({ interpret: undefined, dailyLimit: 0 });
  const { body } = await ask(await withoutModel.signIn("baker"), "trays of 5");
  expect(body).toMatchObject({ requested: { view: traysOfFivePreview.requested.view } });
  for (const { db } of [server, withoutModel]) {
    expect(db.prepare("SELECT * FROM provider_requests").all()).toEqual([]);
  }
});

test("a restart does not forget, and nothing that was asked is stored", async () => {
  const dir = mkdtempSync(join(tmpdir(), "myside-limits-"));
  const path = join(dir, "myside.db");
  try {
    let db = openDatabase(path);
    let server = await start({ db });
    const baker = await server.signIn("baker");
    for (let i = 0; i < 10; i++) await ask(baker, "private words");
    expect(JSON.stringify(db.prepare("SELECT * FROM provider_requests").all())).not.toMatch(
      /private/,
    );
    await server.stop();
    servers = [];
    db.close();

    db = openDatabase(path);
    server = await start({ db });
    expect((await ask(await server.signIn("baker"))).status).toBe(429);
    await server.stop();
    servers = [];
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
