import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { buffer } from "node:stream/consumers";
import { inspect } from "node:util";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, test, vi, type Mock } from "vitest";
import { deepgram } from "../src/integrations/deepgram/transcribe.js";
import { startServer, type TestServer } from "./server.js";

// Stands in for Deepgram, so nothing leaves this machine. It is not proof that Deepgram agrees.
interface Call {
  url: URL;
  headers: IncomingMessage["headers"];
  method: string | undefined;
  body: Buffer;
}
let provider: Server;
let calls: Call[];
let answer: { status: number; body: string; location?: string } | "nothing";
let hungUp: Mock<() => void>;
let server: TestServer;
let cookie: string;

const heard = (transcript: unknown) => ({
  status: 200,
  body: JSON.stringify({ results: { channels: [{ alternatives: [{ transcript }] }] } }),
});
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from("private sound")]);
const OGG = Buffer.from("OggS private sound");
const MP4 = Buffer.from("\0\0\0\x18ftypmp42 private sound");
const providerUrl = () => `http://127.0.0.1:${(provider.address() as AddressInfo).port}`;

const send = (audio: Buffer, type = "audio/webm;codecs=opus", init: RequestInit = {}) =>
  fetch(`${server.url}/api/agent/transcribe`, {
    method: "POST",
    headers: { cookie, "content-type": type },
    body: new Uint8Array(audio),
    ...init,
  });
const result = async (response: Response) => ({
  status: response.status,
  body: await response.json(),
});
const failure = (status: number, code: string) => ({ status, body: { error: { code } } });

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  calls = [];
  answer = heard("Only show full trays");
  hungUp = vi.fn<() => void>();
  provider = createServer((req, res) => {
    req.once("error", () => undefined);
    void buffer(req).then((body) => {
      const { headers, method } = req;
      calls.push({ url: new URL(req.url ?? "", "http://x"), headers, method, body });
      if (answer === "nothing") {
        res.once("close", hungUp);
        return;
      }
      const { status, body: text, location } = answer;
      res.writeHead(status, { "content-type": "application/json", ...(location && { location }) });
      res.end(text);
    });
  });
  await new Promise<void>((resolve) => provider.listen(0, "127.0.0.1", resolve));
  const gateway = `${providerUrl()}/v1/gateway/deepgram/conn_1/`;
  server = await startServer({ transcribe: deepgram({ baseUrl: gateway, timeoutMs: 300 }) });
  cookie = (await server.signIn("baker")).cookie;
});
afterEach(async () => {
  provider.closeAllConnections();
  provider.close();
  await server.stop();
  vi.restoreAllMocks();
});

describe("a recording", () => {
  test.each([
    ["audio/webm;codecs=opus", WEBM],
    ["audio/ogg; codecs=opus", OGG],
    ["AUDIO/MP4", MP4],
  ])("%s becomes text, through a connector that adds the key", async (type, audio) => {
    answer = heard("  اعرض الصواني trays \n");
    expect(await result(await send(audio, type))).toEqual({
      status: 200,
      body: { text: "اعرض الصواني trays" },
    });
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.method).toBe("POST");
    expect(call?.body).toEqual(audio);
    expect(call?.url.pathname).toBe("/v1/gateway/deepgram/conn_1/v1/listen");
    expect(Object.fromEntries(call?.url.searchParams ?? [])).toMatchObject({
      model: "nova-3",
      language: "multi",
      mip_opt_out: "true",
    });
    expect(call?.url.searchParams.getAll("language_hint")).toEqual(["en", "ar"]);
    // These cost extra, so they are sent only if somebody has set them.
    expect(call?.url.searchParams.has("keyterm")).toBe(false);
    // The person's own cookie must not leave this server either.
    expect(call?.headers).not.toHaveProperty("authorization");
    expect(call?.headers).not.toHaveProperty("cookie");
  });

  test.each([
    ["ar-EG", { language: "ar-EG" }],
    ["en", { language: "en" }],
    ["mixed", { language: "multi" }],
  ])("in %s is heard by the model for that, with one request", async (language, expected) => {
    const response = await fetch(`${server.url}/api/agent/transcribe?language=${language}`, {
      method: "POST",
      headers: { cookie, "content-type": "audio/webm" },
      body: new Uint8Array(WEBM),
    });
    expect(response.status).toBe(200);
    expect(calls).toHaveLength(1);
    const query = calls[0]?.url.searchParams;
    expect(Object.fromEntries(query ?? [])).toMatchObject({
      ...{ ...expected, model: "nova-3", smart_format: "true", mip_opt_out: "true" },
    });
    // Hints are for the model of many languages only, and cost nothing. The words to listen for do.
    expect(query?.has("language_hint")).toBe(language === "mixed");
    expect(query?.has("keyterm")).toBe(false);
  });

  test("in a language that nobody offers is refused before it is paid for", async () => {
    for (const query of ["language=fr", "language=multi", "model=nova-2", "language="]) {
      const response = await fetch(`${server.url}/api/agent/transcribe?${query}`, {
        method: "POST",
        headers: { cookie, "content-type": "audio/webm" },
        body: new Uint8Array(WEBM),
      });
      expect(await result(response)).toMatchObject(failure(400, "BAD_REQUEST"));
    }
    expect(calls).toEqual([]);
  });

  test("is written in Arabic letters, and nothing else in it is changed", async () => {
    answer = heard("قناطبیع و کل صنف ۲۰۲۶ naïve");
    expect(await result(await send(WEBM))).toEqual({
      ...{ status: 200, body: { text: "قناطبيع و كل صنف ۲۰۲۶ naïve" } },
    });
  });

  test("says which words were hard to hear, as they stand in the text", async () => {
    const words = [
      { word: "اجمالي", punctuated_word: "اجمالي", confidence: 0.97 },
      { word: "قناطبیع", punctuated_word: "قناطبیع،", confidence: 0.31 },
      { word: "قناطبیع", punctuated_word: "قناطبیع،", confidence: 0.2 },
      { word: "و", confidence: 0.1 },
      { word: "elsewhere", confidence: 0.1 },
      { word: "رتبهم", confidence: 0.5 },
    ];
    const transcript = "اجمالي قناطبیع، و رتبهم";
    answer = {
      status: 200,
      body: JSON.stringify({ results: { channels: [{ alternatives: [{ transcript, words }] }] } }),
    };
    expect(await result(await send(WEBM))).toEqual({
      ...{ status: 200, body: { text: "اجمالي قناطبيع، و رتبهم", unsure: ["قناطبيع"] } },
    });
  });

  test.each([[{ words: "none" }], [{ words: [{ word: 1 }] }], [{ words: [{}] }], [{}]])(
    "is as good without that help: %j",
    async (more) => {
      const alternatives = [{ transcript: "Only show full trays", ...more }];
      answer = { status: 200, body: JSON.stringify({ results: { channels: [{ alternatives }] } }) };
      expect(await result(await send(WEBM))).toEqual({
        ...{ status: 200, body: { text: "Only show full trays" } },
      });
    },
  );

  test("words to listen for are sent as they are, in any language", async () => {
    const transcribe = deepgram({ baseUrl: providerUrl(), keyterms: ["صواني", "full trays"] });
    await transcribe(
      { audio: WEBM, type: "audio/webm", language: "mixed" },
      new AbortController().signal,
    );
    expect(calls[0]?.url.searchParams.getAll("keyterm")).toEqual(["صواني", "full trays"]);
    expect(calls[0]?.url.searchParams.get("model")).toBe("nova-3");
  });

  test("without a connector, the key goes to Deepgram and nowhere else", async () => {
    const transcribe = deepgram({ baseUrl: providerUrl(), apiKey: "secret-key" });
    const signal = new AbortController().signal;
    expect(
      await transcribe({ audio: WEBM, type: "audio/webm", language: "mixed" }, signal),
    ).toMatchObject({ text: "Only show full trays" });
    expect(calls[0]?.headers.authorization).toBe("Token secret-key");
    answer = { status: 307, body: "", location: `${providerUrl()}/elsewhere` };
    await expect(
      transcribe({ audio: WEBM, type: "audio/webm", language: "mixed" }, signal),
    ).rejects.toMatchObject({
      code: "PROVIDER_UNAVAILABLE",
    });
    expect(calls).toHaveLength(2);
  });
});

describe("what is refused before anything is paid for", () => {
  test("a request without a session, or from another site", async () => {
    const anonymous = await send(WEBM, undefined, { headers: { "content-type": "audio/webm" } });
    expect(await result(anonymous)).toMatchObject(failure(401, "UNAUTHENTICATED"));
    const foreign = { cookie, "content-type": "audio/webm", "sec-fetch-site": "cross-site" };
    const other = await send(WEBM, undefined, { headers: foreign });
    expect(await result(other)).toMatchObject(failure(403, "FORBIDDEN"));
    expect(calls).toEqual([]);
  });

  test.each<[string, string, Buffer, number]>([
    ["an empty file", "audio/webm", Buffer.alloc(0), 400],
    ["a file that is not what it says", "audio/webm", OGG, 400],
    ["a page", "audio/webm", Buffer.from("<html>"), 400],
    ["an unsupported kind", "audio/midi", WEBM, 400],
    ["a name from the language itself", "constructor", WEBM, 400],
    ["JSON", "application/json", Buffer.from("{}"), 400],
    ["one that is too large", "audio/webm", Buffer.concat([WEBM, Buffer.alloc(4_194_304)]), 413],
  ])("%s", async (_name, type, audio, status) => {
    expect(await result(await send(audio, type))).toMatchObject(failure(status, "BAD_REQUEST"));
    expect(calls).toEqual([]);
  });

  test("a compressed one, which could grow without limit", async () => {
    const headers = { cookie, "content-type": "audio/webm", "content-encoding": "gzip" };
    const res = await send(gzipSync(WEBM), undefined, { headers });
    expect(await result(res)).toMatchObject(failure(415, "BAD_REQUEST"));
    expect(calls).toEqual([]);
  });
});

describe("when Deepgram does not help", () => {
  test.each<[string, typeof answer]>([
    ["refuses the key", { status: 401, body: "secret detail" }],
    ["denies this Sprite", { status: 403, body: "secret detail" }],
    ["has too much to do", { status: 429, body: "secret detail" }],
    ["breaks", { status: 500, body: "secret detail" }],
    ["answers with a page", { status: 200, body: "<html>secret detail" }],
    ["leaves the text out", { status: 200, body: '{"results":{"channels":[]}}' }],
    ["answers something else", heard({ secret: "detail" })],
    ["never answers", "nothing"],
  ])("%s: a safe error, one attempt, and nothing private in the log", async (_name, reply) => {
    answer = reply;
    const res = await result(await send(WEBM));
    expect(res).toMatchObject(failure(503, "PROVIDER_UNAVAILABLE"));
    expect(calls).toHaveLength(1);
    expect(inspect([res, vi.mocked(console.error).mock.calls], { depth: 9 })).not.toMatch(
      /secret|private sound|conn_1|127\.0\.0\.1/,
    );
    expect(console.error).toHaveBeenCalledOnce();
  });

  test("hears nothing: the person is told, and nothing is logged", async () => {
    answer = heard("  ");
    expect(await result(await send(WEBM))).toMatchObject(failure(400, "BAD_REQUEST"));
    expect(console.error).not.toHaveBeenCalled();
  });
});

test("cancelling in the browser stops the request to Deepgram", async () => {
  await server.stop();
  server = await startServer({ transcribe: deepgram({ baseUrl: providerUrl() }) });
  cookie = (await server.signIn("baker")).cookie;
  answer = "nothing";
  const controller = new AbortController();
  const sending = send(WEBM, undefined, { signal: controller.signal });
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  controller.abort();
  await expect(sending).rejects.toThrow();
  await vi.waitFor(() => expect(hungUp).toHaveBeenCalled());
  expect(console.error).not.toHaveBeenCalled();
});

test("neither the recording nor the text is stored", async () => {
  await send(WEBM);
  const tables = server.db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all();
  const everything = tables.map(({ name }) =>
    server.db.prepare(`SELECT * FROM "${String(name)}"`).all(),
  );
  expect(inspect(everything, { depth: 9 })).not.toMatch(/full trays|private sound/);
});

test("without a provider there is no such endpoint, so the app offers typing", async () => {
  await server.stop();
  server = await startServer();
  cookie = (await server.signIn("baker")).cookie;
  expect(await result(await send(WEBM))).toMatchObject(failure(404, "NOT_FOUND"));
});
