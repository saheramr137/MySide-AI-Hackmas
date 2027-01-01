import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { findIndex } from "../src/integrations/pinecone/find-index.js";
import { openMemoryCopy } from "../src/integrations/pinecone/open-copy.js";
import type { MemoryCopy } from "../src/modules/memory/search-copy.js";

/* Where the index is, as Pinecone says. The answers have the form of the real ones, and a made-up address. */

const KEY = "pcsk_made_up_key_of_a_test";
const HOST = "a-made-up-index-abc1234.svc.aped-0000-0000.pinecone.io";
const index = (more: object = {}, field: object | null = {}) => ({
  ...{ name: "a-made-up-index", host: HOST, tags: null, deletion_protection: "disabled" },
  status: { ready: true, state: "Ready" },
  deployment: { deployment_type: "managed", region: "us-east-1", cloud: "aws" },
  schema: {
    fields: field && {
      chunk_text: {
        ...{ type: "string", description: null, store_text: false },
        embed: { model: "multilingual-e5-large", dimension: 1024, metric: "cosine" },
        ...field,
      },
    },
  },
  ...more,
});

let server: Server;
let control: string;
let answer: { status: number; body: unknown };
let asked: { path: string | undefined; key: string | string[] | undefined }[];
beforeEach(async () => {
  asked = [];
  answer = { status: 200, body: index() };
  server = createServer((request, response) => {
    asked.push({ path: request.url, key: request.headers["api-key"] });
    response.writeHead(answer.status, { "content-type": "application/json" });
    response.end(JSON.stringify(answer.body));
  }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  control = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await new Promise((resolve) => server.close(resolve));
});
const signal = () => AbortSignal.timeout(5_000);
const find = (settings: { name?: string; url?: string }) =>
  findIndex({ apiKey: KEY, ...settings }, signal(), control);

describe("finding the index", () => {
  test("by its name", async () => {
    expect(await find({ name: "a-made-up-index" })).toEqual({ url: `https://${HOST}` });
    expect(asked).toEqual([{ path: "/indexes/a-made-up-index", key: KEY }]);
  });

  test("by its address, only if it is one of the indexes of this key", async () => {
    answer.body = { indexes: [{ name: "another kind" }, index()] };
    expect(await find({ url: `https://${HOST}` })).toEqual({ url: `https://${HOST}` });
    expect(await find({ url: "https://not-yours.svc.aped-0000.pinecone.io" })).toEqual({
      problem: "PINECONE_API_KEY has no index at the address in PINECONE_INDEX_URL",
    });
  });

  test.each<[string, object, RegExp]>([
    ["another address", { host: "other.svc.aped-0000.pinecone.io" }, /two different indexes/],
    ["an address of somebody else", { host: "example.test" }, /two different indexes|no address/],
    ["no field for texts", { schema: { fields: {} } }, /no vectors from a field/],
  ])("refuses %s", async (_name, more, problem) => {
    answer.body = index(more);
    const found = await find({ name: "a-made-up-index", url: `https://${HOST}` });
    expect("problem" in found && found.problem).toMatch(problem);
  });

  test("never names an address outside of Pinecone, whoever has sent it", async () => {
    answer.body = index({ host: "pinecone.io.example.test" });
    const found = await find({ name: "a-made-up-index" });
    expect("problem" in found && found.problem).toMatch(/no address at pinecone\.io/);
  });

  test("tells an older kind and one without a model apart", async () => {
    answer.body = index({}, { type: "semantic_text", embed: undefined });
    expect(await find({ name: "a" })).toMatchObject({ problem: /older kind/ as never });
  }, 5_000);

  test.each([
    [401, /refuses PINECONE_API_KEY/],
    [403, /refuses PINECONE_API_KEY/],
    [404, /no index with the name/],
  ])("says what is wrong after %i", async (status, problem) => {
    answer = { status, body: { error: { message: KEY } } };
    const found = await find({ name: "a-made-up-index" });
    expect("problem" in found && found.problem).toMatch(problem);
    expect(JSON.stringify(found)).not.toContain(KEY);
  });

  test.each([
    ["an outage", { status: 503, body: {} }],
    ["something else", { status: 200, body: { hello: "you" } }],
    ["one that is being made", { status: 200, body: index({ status: { ready: false } }) }],
  ])("waits for %s", async (_name, wrong) => {
    answer = wrong;
    await expect(find({ name: "a-made-up-index" })).rejects.toThrow();
  });
});

describe("opening the copy", () => {
  const settled = () => new Promise((resolve) => setImmediate(resolve));
  test("holds up nobody, and tries again after an outage", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const opened: MemoryCopy[] = [];
    const finding = vi
      .fn<typeof findIndex>()
      .mockRejectedValueOnce(new Error(KEY))
      .mockRejectedValueOnce(new Error(KEY))
      .mockResolvedValue({ url: `https://${HOST}` });
    openMemoryCopy({ name: "a", apiKey: KEY }, (copy) => opened.push(copy), finding);
    await settled();
    expect(opened).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(opened).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect([opened.length, finding.mock.calls.length]).toEqual([1, 3]);
    // Said once, and without what the error holds.
    expect(warn.mock.calls.flat()).toEqual([
      "The search copy of memory has to wait (Error). Trying again",
    ]);
  });

  test("stays off after a problem, and after the end of the server", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const open = vi.fn();
    const wrong = vi.fn<typeof findIndex>().mockResolvedValue({ problem: "it is no such index" });
    openMemoryCopy({ name: "a", apiKey: KEY }, open, wrong);
    await settled();
    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
    expect(wrong).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("The search copy of memory is off: it is no such index");

    const away = vi.fn<typeof findIndex>().mockRejectedValue(new Error("away"));
    const { stop } = openMemoryCopy({ name: "a", apiKey: KEY }, open, away);
    await settled();
    stop();
    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
    expect(away).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });

  test("asks nobody about a connector, which has the key itself", () => {
    const open = vi.fn();
    const find = vi.fn<typeof findIndex>();
    openMemoryCopy({ url: "http://sprite.internal/pinecone" }, open, find);
    expect(open).toHaveBeenCalledOnce();
    expect(find).not.toHaveBeenCalled();
  });
});
