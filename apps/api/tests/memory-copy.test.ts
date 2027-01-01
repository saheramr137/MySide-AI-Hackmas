import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";
import { loadEnv } from "../src/config/env.js";
import { openDatabase, type Database } from "../src/infrastructure/database.js";
import { pineconeMemory } from "../src/integrations/pinecone/memory-index.js";
import type { Memory } from "../src/modules/memory/memory.js";
import { sqliteMemories } from "../src/modules/memory/memory.store.js";
import { namespaceOf, recall } from "../src/modules/memory/recall.js";
import { copyStatus, copyWorker, indexFor, setConsent } from "../src/modules/memory/search-copy.js";
import { startFakePinecone, type FakePinecone } from "./fake-pinecone.js";
import { startProgram } from "./program.js";
import { startServer } from "./server.js";

/*
 * The search copy of conditions, through the real adapter and a stand-in for the service. It shows what leaves the server, when, and that an answer can
 * only ever choose among what SQLite still has. How well the real service finds a meaning is not shown here.
 */

const owner = { tenantId: "demo", userId: "user-owner" };
const other = { tenantId: "demo", userId: "user-baker" };
const KEY = "pcsk_made_up_key_of_a_test";

let db: Database;
let pinecone: FakePinecone;
let copy: ReturnType<typeof pineconeMemory>;
let worker: ReturnType<typeof copyWorker>;
let log: MockInstance<typeof console.warn>;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T08:00:00Z") });
  log = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  db = openDatabase(":memory:");
  pinecone = await startFakePinecone();
  copy = pineconeMemory({ baseUrl: `${pinecone.url}/`, apiKey: KEY });
  worker = copyWorker(db, copy);
});
afterEach(async () => {
  await pinecone.stop();
  db.close();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const LAYOUTS = ["table", "cards"] as const;
/** One condition for each place: the workspace, or everywhere. */
const memory = (index: number, when: string | null, more: Partial<Memory> = {}): Memory => ({
  ...{ id: `m-${index}`, version: 1, ...owner, workspace: null, when },
  preference: { key: "layout", layout: LAYOUTS[index % 2] ?? "table" },
  ...{ origin: "stated", confirmedAt: `2026-12-${String(index + 1).padStart(2, "0")}T10:00:00Z` },
  ...more,
});
const WHENS = [
  "when I prepare the weekly delivery plan",
  "while I am on the phone with a client",
  "on Monday mornings",
  "when somebody is ill",
  "before a holiday",
  "at the end of the month",
];
const store = () => sqliteMemories(db);
const keep = (...memories: Memory[]) => {
  for (const one of memories) expect(store().replace(owner, null, one)).toBe(true);
};
const jobs = () =>
  db.prepare("SELECT memory_id AS id, kind FROM memory_copy_jobs ORDER BY id").all();
const copied = () => pinecone.entries().map(({ _id, chunk_text }) => [_id, chunk_text]);
const ids = (memories: readonly Memory[]) => memories.map(({ id }) => id);
const ask = (request: string, isWithCopy = true) =>
  recall(
    store(),
    owner,
    { workspace: "tasks", request },
    isWithCopy ? indexFor(db, owner, copy.search) : undefined,
  );
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

describe("what is copied", () => {
  test("is nothing at all before the person has allowed it", async () => {
    keep(
      memory(0, WHENS[0] ?? null),
      memory(1, null, { preference: { key: "batchCapacity", capacity: 6 } as never }),
    );
    await worker.run();
    expect([jobs(), pinecone.sent]).toEqual([[], []]);
  });

  test("are only the texts of conditions, under a hash, and with no name or number of a person", async () => {
    keep(...WHENS.slice(0, 2).map((when, index) => memory(index, when)));
    setConsent(db, owner, true);
    keep(memory(2, WHENS[2] ?? null));
    await worker.run();
    expect(copied()).toEqual(WHENS.slice(0, 3).map((when, index) => [`m-${index}`, when]));
    expect(pinecone.namespaces()).toEqual([namespaceOf(owner)]);
    const everything = pinecone.sent.map(({ path, body }) => path + body).join("\n");
    expect(everything).not.toMatch(/user-owner|demo|Mona|layout|cards|stated/);
    expect(pinecone.sent[0]?.headers).toMatchObject({
      ...{ "api-key": KEY, "x-pinecone-api-version": "2026-10" },
      "content-type": "application/json",
    });
    expect(jobs()).toEqual([]);
  });

  test("is noted with the change, and is gone with it if the change is taken back", () => {
    setConsent(db, owner, true);
    db.exec("BEGIN");
    keep(memory(0, WHENS[0] ?? null));
    expect(jobs()).toHaveLength(1);
    db.exec("ROLLBACK");
    expect([jobs(), store().list(owner)]).toEqual([[], []]);
  });
});

describe("searching", () => {
  test("is not needed for five conditions, and finds an older one among six", async () => {
    keep(...WHENS.slice(1).map((when, index) => memory(index + 1, when)));
    setConsent(db, owner, true);
    await worker.run();
    const before = pinecone.sent.length;
    expect((await ask("Show the delivery plan")).search).toBe("not_needed");
    expect(pinecone.sent).toHaveLength(before);

    keep(memory(0, WHENS[0] ?? null));
    await worker.run();
    const request = "Show me Salma Adel's delivery plan for 14 January, please";
    const found = await ask(request);
    expect(found.search).toBe("used");
    expect(ids(found.memories)[0]).toBe("m-0");
    // Without the copy it is the one that is left out, because it is the oldest.
    const without = await ask(request, false);
    expect([without.search, ids(without.memories)]).toEqual([
      "not_needed",
      ["m-5", "m-4", "m-3", "m-2", "m-1"],
    ]);
    // Of the request only words have left that stand in the conditions.
    const { body = "", path } = pinecone.sent.at(-1) ?? {};
    expect(path).toBe(`/namespaces/${namespaceOf(owner)}/documents/search`);
    expect(JSON.parse(body)).toEqual({
      ...{ top_k: 5, include_fields: ["version"] },
      score_by: [{ type: "embed", fields: ["chunk_text"], query: "delivery, plan" }],
      filter: { scope: { $in: ["tasks", "global"] } },
    });
    expect(body).not.toMatch(/Salma|Adel|14|January|please/);
  });

  test("never brings back what SQLite does not have: old versions, other people, other places, unknown ones", async () => {
    keep(...WHENS.map((when, index) => memory(index, when)));
    setConsent(db, owner, true);
    await worker.run();
    store().replace(
      other,
      null,
      memory(9, "when I prepare the delivery", { ...other, id: "theirs" }),
    );
    const hit = (id: string, version = 1) => ({ _id: id, _score: 1, version });
    pinecone.state.answer = {
      status: 200,
      body: JSON.stringify({
        matches: [hit("theirs"), hit("m-0", 7), hit("nobody"), hit("m-3")],
      }),
    };
    expect(ids((await ask("the delivery plan")).memories)).toEqual(["m-3"]);
  });

  test.each([
    ["an empty answer", { status: 200, body: '{"matches":[]}' }, "used", 0],
    ["something else", { status: 200, body: "<html>" }, "failed", 5],
    ["an error", { status: 500, body: "delivery plan" }, "failed", 5],
  ])("goes on with what is here after %s", async (_name, answer, search, count) => {
    keep(...WHENS.map((when, index) => memory(index, when)));
    setConsent(db, owner, true);
    await worker.run();
    pinecone.state.answer = answer;
    const found = await ask("the delivery plan");
    expect([found.search, found.memories.length]).toEqual([search, count]);
  });

  test("does not wait for a service that does not answer", async () => {
    keep(...WHENS.map((when, index) => memory(index, when)));
    setConsent(db, owner, true);
    await worker.run();
    pinecone.state.beforeSearch = () => new Promise(() => undefined);
    const begun = performance.now();
    expect((await ask("the delivery plan")).search).toBe("failed");
    expect(performance.now() - begun).toBeLessThan(2_500);
  });
});

describe("taking something back", () => {
  test("a corrected condition replaces the old one, and a forgotten one goes", async () => {
    setConsent(db, owner, true);
    const [first, second] = [memory(0, WHENS[0] ?? null), memory(1, WHENS[1] ?? null)];
    keep(first, second);
    await worker.run();
    const next = { ...first, version: 2, when: "when I prepare the monthly plan" };
    expect(store().replace(owner, first, next)).toBe(true);
    expect(store().replace(owner, second, null)).toBe(true);
    await worker.run();
    expect(pinecone.entries()).toMatchObject([
      { _id: "m-0", version: 2, chunk_text: "when I prepare the monthly plan" },
    ]);
  });

  test("a try that failed never brings back what was forgotten meanwhile", async () => {
    setConsent(db, owner, true);
    const first = memory(0, WHENS[0] ?? null);
    keep(first);
    pinecone.state.answer = { status: 503, body: WHENS[0] ?? "" };
    await worker.run();
    expect(jobs()).toEqual([{ id: "m-0", kind: "put" }]);
    store().replace(owner, first, null);
    pinecone.state.answer = null;
    // The removal waits for its turn behind the copy, which has to wait a little longer.
    await worker.run();
    expect(jobs()).toHaveLength(2);
    later(60_000);
    await worker.run();
    expect([jobs(), copied()]).toEqual([[], []]);
    expect(pinecone.sent.at(-1)?.path).toMatch(/\/documents\/delete$/);
    // Only what kind of failure it was, and nothing that somebody remembers.
    expect(log.mock.calls.flat().join()).toMatch(/Memory copy failed \(put, attempt 1\)/);
    expect(log.mock.calls.flat().join()).not.toMatch(/delivery|user-owner|pcsk/);
  });

  test("without consent the searching ends at once, and the copies are removed until it has worked", async () => {
    keep(...WHENS.map((when, index) => memory(index, when)));
    setConsent(db, owner, true);
    await worker.run();
    expect(pinecone.entries()).toHaveLength(6);
    keep(memory(7, "after lunch", { workspace: "tasks" }));
    setConsent(db, owner, false);
    expect(indexFor(db, owner, copy.search)).toBeUndefined();
    const before = pinecone.sent.length;
    expect((await ask("the delivery plan")).search).toBe("not_needed");
    expect(pinecone.sent).toHaveLength(before);
    expect(copyStatus(db, owner, true)).toEqual({
      ...{ isOffered: true, isAllowed: false, removing: 7 },
    });

    // The service is away for days. A copy would be given up, and a removal is not.
    pinecone.state.answer = { status: 500, body: "" };
    for (let day = 0; day < 12; day++) {
      await worker.run();
      later(24 * 60 * 60 * 1_000);
    }
    expect(copyStatus(db, owner, true).removing).toBe(7);
    pinecone.state.answer = null;
    await worker.run();
    expect([pinecone.entries(), jobs()]).toEqual([[], []]);
    // What is kept afterwards stays here.
    keep(memory(8, "before breakfast", { workspace: "orders" }));
    expect(jobs()).toEqual([]);
  });

  test("an answer that comes after the consent was taken back does not count", async () => {
    keep(...WHENS.map((when, index) => memory(index, when)));
    setConsent(db, owner, true);
    await worker.run();
    pinecone.state.beforeSearch = () => {
      setConsent(db, owner, false);
      return Promise.resolve();
    };
    const found = await ask("the delivery plan");
    expect([found.search, ids(found.memories)]).toEqual([
      "failed",
      ["m-5", "m-4", "m-3", "m-2", "m-1"],
    ]);
  });
});

test("somebody can allow it and take it back, and only where there is such a service", async () => {
  const withCopy = await startServer({ memoryIndex: () => copy.search });
  const without = await startServer();
  try {
    const [one, two] = [await withCopy.signIn("owner"), await without.signIn("owner")];
    expect((await one.get("/api/memory/copy")).body).toEqual({
      ...{ isOffered: true, isAllowed: false, removing: 0 },
    });
    expect((await one.put("/api/memory/copy", { isAllowed: true })).body).toMatchObject({
      isAllowed: true,
    });
    // Somebody else has not allowed it.
    const second = await withCopy.signIn("baker");
    expect((await second.get("/api/memory/copy")).body).toMatchObject({ isAllowed: false });
    expect((await one.put("/api/memory/copy", { isAllowed: false })).body).toMatchObject({
      isAllowed: false,
    });
    expect((await two.put("/api/memory/copy", { isAllowed: true })).body).toEqual({
      ...{ isOffered: false, isAllowed: false, removing: 0 },
    });
  } finally {
    await Promise.all([withCopy.stop(), without.stop()]);
  }
});

describe("the settings", () => {
  const url = "https://memory-made-up.svc.aped-0000-0000.pinecone.io";
  const INDEX = "a-made-up-index";

  test("switch the copy on only if they are complete", () => {
    for (const [given, memoryCopy] of [
      [{ PINECONE_INDEX_URL: url }, { url, apiKey: KEY }],
      // The name alone is enough: Pinecone says where it is.
      [{ PINECONE_INDEX: INDEX }, { name: INDEX, apiKey: KEY }],
      [
        { PINECONE_INDEX: INDEX, PINECONE_INDEX_URL: url },
        { name: INDEX, url, apiKey: KEY },
      ],
    ] as const)
      expect(loadEnv({ ...given, PINECONE_API_KEY: KEY })).toMatchObject({
        ...{ memoryCopy, memoryCopyProblem: null },
      });
    // A connector holds the key. One that is set here as well goes nowhere.
    const connector = "http://sprite.internal/pinecone";
    for (const more of [{}, { PINECONE_API_KEY: KEY }])
      expect(loadEnv({ PINECONE_CONNECTOR_URL: connector, ...more })).toMatchObject({
        ...{ memoryCopy: { url: connector }, memoryCopyProblem: null },
      });
    for (const nothing of [{}, { PINECONE_API_KEY: "", PINECONE_INDEX: " " }])
      expect(loadEnv(nothing)).toMatchObject({ memoryCopy: null, memoryCopyProblem: null });
  });

  test.each<[string, Record<string, string>, RegExp]>([
    ["a key alone", { PINECONE_API_KEY: KEY }, /PINECONE_INDEX is missing/],
    ["a name alone", { PINECONE_INDEX: INDEX }, /PINECONE_API_KEY is missing/],
    [
      "something else as a name",
      { PINECONE_API_KEY: KEY, PINECONE_INDEX: "../indexes?to=elsewhere" },
      /not the name of an index/,
    ],
    ["an address alone", { PINECONE_INDEX_URL: url }, /PINECONE_API_KEY is missing/],
    ["half a key", { PINECONE_INDEX_URL: url, PINECONE_API_KEY: "pcsk_1" }, /no.* complete key/],
    [
      "two addresses",
      { PINECONE_INDEX_URL: url, PINECONE_API_KEY: KEY, PINECONE_CONNECTOR_URL: url },
      /not both/,
    ],
    ["a connector on the open net", { PINECONE_CONNECTOR_URL: "http://elsewhere.test" }, /private/],
  ])("with %s, leave everything else as it is and say what is wrong", (_, wrong, problem) => {
    const env = loadEnv({ GEMINI_API_KEY: "g", ...wrong });
    expect(env).toMatchObject({ GEMINI_API_KEY: "g", memoryCopy: null });
    expect(env.memoryCopyProblem).toMatch(problem);
    for (const value of Object.values(wrong)) expect(env.memoryCopyProblem).not.toContain(value);
  });

  test.each([
    "https://pinecone.io.example.test",
    "https://memory-pinecone.io",
    "https://example.test/memory.pinecone.io",
    "https://memory.pinecone.io@example.test",
    "https://example.test#.pinecone.io",
    "http://memory.svc.aped-0000.pinecone.io",
    "https://memory.svc.aped-0000.pinecone.io:8443",
    "https://memory.svc.aped-0000.pinecone.io/records",
    "http://127.0.0.1:9999/?to=pinecone.io",
    "memory.svc.aped-0000.pinecone.io",
    "not an address",
  ])("never send the key to %s", (address) => {
    const env = loadEnv({ PINECONE_INDEX_URL: address, PINECONE_API_KEY: KEY });
    expect(env.memoryCopy).toBeNull();
    expect(env.memoryCopyProblem).toMatch(/PINECONE_INDEX_URL/);
    expect(env.memoryCopyProblem).not.toContain(KEY);
  });

  test("allow a stand-in on this machine, and never in production", () => {
    const standIn = { PINECONE_INDEX_URL: "http://127.0.0.1:9999", PINECONE_API_KEY: KEY };
    expect(loadEnv(standIn).memoryCopy).toMatchObject({ url: "http://127.0.0.1:9999" });
    for (const more of [{ NODE_ENV: "production" }, { HOST: "0.0.0.0" }])
      expect(loadEnv({ ...standIn, ...more }).memoryCopy).toBeNull();
  });

  test("of the other providers are as strict as before", () => {
    const half = { PINECONE_API_KEY: KEY };
    for (const [wrong, name] of [
      [{ DEEPGRAM_API_KEY: "short" }, "DEEPGRAM_API_KEY"],
      [{ SPEECH_OUTPUT: "deepgram" }, "SPEECH_OUTPUT"],
      [{ WORKOS_API_KEY: "sk_test_made_up" }, "WORKOS_CLIENT_ID"],
      [{ BOX_CONNECTOR_URL: "http://sprite.internal/box" }, "Box needs sign-in"],
      [{ GEMINI_API_KEY: "g", GOOGLE_GEMINI_BASE_URL: "http://elsewhere.test" }, "GEMINI"],
    ] as const)
      expect(() => loadEnv({ ...half, ...wrong })).toThrow(name);
  });
});

test.each([
  ["half of the settings", {}, /The search copy of memory is off: PINECONE_INDEX is missing/],
  // The network is closed in this test, so that Pinecone cannot be asked where the index is.
  ["Pinecone away", { PINECONE_INDEX: "a-made-up-index" }, /The search copy of memory has to wait/],
])(
  "the server starts with %s, says so, and keeps what has to be removed",
  async (_, more, said) => {
    const dir = mkdtempSync(join(tmpdir(), "half-a-copy-"));
    const path = join(dir, "accounts.db");
    const before = openDatabase(path, undefined, "accounts");
    before
      .prepare(
        `INSERT INTO memory_copy_jobs (tenant_id, user_id, namespace, memory_id, version, kind, next_at)
       VALUES ('t', 'u', 'n', 'm-1', 1, 'remove', 0)`,
      )
      .run();
    before.close();
    const server = await startProgram({
      ...{ DATABASE_PATH: path, PINECONE_API_KEY: KEY, ...more },
      ...{ APP_URL: "https://myside.example", WORKOS_API_KEY: "sk_test_not_real" },
      ...{ WORKOS_CLIENT_ID: "client_not_real", WORKOS_COOKIE_PASSWORD: "x".repeat(32) },
      ...{ WORKOS_ORGANIZATION_ID: "org_not_real", WORKOS_SIGN_UP: "open" },
    });
    try {
      expect(server.outcome, server.said()).toBe("listening");
      expect((await fetch(`${server.url}/api/health`)).status).toBe(200);
      expect(server.said()).toMatch(said);
      expect(server.said()).not.toContain(KEY);
      expect(server.said()).not.toMatch(/a-made-up-index/);
      // The only place that is ever asked is the fixed address of Pinecone itself.
      expect(server.left()).toEqual("PINECONE_INDEX" in more ? ["api.pinecone.io"] : []);
    } finally {
      await server.stop();
    }
    const after = openDatabase(path, undefined, "accounts");
    // Without the service nobody can remove it, so it waits.
    expect(after.prepare("SELECT memory_id AS id, kind FROM memory_copy_jobs").all()).toEqual([
      { id: "m-1", kind: "remove" },
    ]);
    after.close();
    rmSync(dir, { recursive: true, force: true });
  },
  30_000,
);
