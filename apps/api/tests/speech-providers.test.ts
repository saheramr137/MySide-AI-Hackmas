import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { buffer, json } from "node:stream/consumers";
import { afterEach, beforeEach, expect, test } from "vitest";
import { deepgramSpeech } from "../src/integrations/deepgram/speak.js";
import { geminiSpeech } from "../src/integrations/gemini/speak.js";
import { SpeechError, type SpeechAudio, type SpeechProvider } from "../src/modules/speech/speak.js";
import {
  DEFAULT_VOICES,
  chooseVoice,
  VoicePreferencesSchema,
} from "../src/modules/speech/voices.js";

/*
 * What is sent to Deepgram and to Google, as their documentation described it on 2026-12-30, and what is made of the answers. A
 * local server stands in for both, so nothing leaves this machine, and it is no proof that a provider agrees.
 */

const TEXT = "Alexandria has 4 shipments.";
const WAVE = Buffer.concat([Buffer.from("RIFF\0\0\0\0WAVEfmt "), Buffer.from("made-up sound")]);

interface Call {
  method: string | undefined;
  url: URL;
  headers: IncomingMessage["headers"];
  body: unknown;
}
let provider: Server;
let base: string;
let calls: Call[];
let answer: { status: number; type?: string; body?: string | Buffer; location?: string };

beforeEach(async () => {
  calls = [];
  provider = createServer((req, res) => {
    void json(req).then((body) => {
      const { method, headers } = req;
      calls.push({ method, headers, url: new URL(req.url ?? "", "http://x"), body });
      const { status, type = "application/json", body: reply = "", location } = answer;
      res.writeHead(status, { "content-type": type, ...(location && { location }) });
      res.end(reply);
    });
  });
  await new Promise<void>((resolve) => provider.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(provider.address() as AddressInfo).port}`;
});
afterEach(() => {
  provider.close();
  provider.closeAllConnections();
});

const voiceOf = (locale: keyof typeof DEFAULT_VOICES) => {
  const voice = chooseVoice(locale, VoicePreferencesSchema.parse({}), "click");
  if (typeof voice === "string") throw new Error(voice);
  return voice;
};
const deepgram = (apiKey?: string) => deepgramSpeech({ baseUrl: `${base}/`, apiKey });
const gemini = () => geminiSpeech({ apiKey: "a-key", baseUrl: base });
const ask = (voice: SpeechProvider, locale: "en" | "ar-EG") =>
  voice({ text: TEXT, voice: voiceOf(locale) }, new AbortController().signal);
const allOf = async ({ chunks }: SpeechAudio) => {
  const parts: Uint8Array[] = [];
  for await (const part of chunks) parts.push(part);
  return Buffer.concat(parts);
};
const kindOf = async (promise: Promise<unknown>) => {
  const error: unknown = await promise.then(
    () => "no failure",
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SpeechError);
  // Neither the text, the key nor the provider's own words.
  expect(String(error)).not.toMatch(/Alexandria|a-key|secret/);
  return (error as SpeechError).kind;
};
const spoken = (content: object) => ({
  status: 200,
  body: JSON.stringify({ id: "x", steps: [{ type: "model_output", content: [content] }] }),
});

test("Deepgram gets the text, the voice and nothing else, and its sound comes through as it is", async () => {
  answer = { status: 200, type: "audio/mpeg", body: Buffer.from("ID3 sound") };
  const sound = await ask(deepgram("deepgram-key"), "en");
  expect(sound.type).toBe("audio/mpeg");
  expect((await allOf(sound)).toString()).toBe("ID3 sound");
  const [call] = calls;
  expect(call).toMatchObject({ method: "POST", body: { text: TEXT } });
  expect(call?.url.pathname).toBe("/v1/speak");
  expect(Object.fromEntries(call?.url.searchParams ?? [])).toEqual({
    ...{ model: "aura-2-athena-en", encoding: "mp3", mip_opt_out: "true" },
  });
  expect(call?.headers.authorization).toBe("Token deepgram-key");

  // A connector adds the key itself.
  await ask(deepgram(), "en");
  expect(calls[1]?.headers.authorization).toBeUndefined();
});

test("Gemini gets the text as a transcript, and is told to keep nothing", async () => {
  answer = spoken({ type: "audio", mime_type: "audio/wav", data: WAVE.toString("base64") });
  const sound = await ask(gemini(), "ar-EG");
  expect(sound.type).toBe("audio/wav");
  expect(await allOf(sound)).toEqual(WAVE);
  const [call] = calls;
  expect(call?.url.pathname).toBe("/v1beta/interactions");
  expect(call?.url.search).toBe("");
  expect(call?.headers["x-goog-api-key"]).toBe("a-key");
  expect(call?.body).toEqual({
    model: "gemini-3.8-flash-lite-tts",
    input: [{ type: "user_input", content: [{ type: "text", text: TEXT }] }],
    response_format: { type: "audio", mime_type: "audio/wav" },
    generation_config: { speech_config: [{ voice: "ar-eg-advisor-5" }] },
    store: false,
  });
});

test("each refusal is told apart, asked once, and nothing of its words is used", async () => {
  for (const [status, kind] of [
    [400, "rejected"],
    [401, "authentication"],
    [403, "authentication"],
    [402, "quota_exhausted"],
    [413, "rejected"],
    [429, "rate_limited"],
    [500, "unavailable"],
    [504, "timed_out"],
  ] as const) {
    answer = { status, body: `secret ${TEXT}` };
    calls = [];
    expect(await kindOf(ask(deepgram("a-key-of-deepgram"), "en")), String(status)).toBe(kind);
    expect(await kindOf(ask(gemini(), "ar-EG")), String(status)).toBe(kind);
    expect(calls).toHaveLength(2);
  }
});

test("a redirect, which could take the text and the key elsewhere, is not followed", async () => {
  answer = { status: 307, location: `${base}/elsewhere` };
  expect(await kindOf(ask(deepgram("a-key-of-deepgram"), "en"))).toBe("unavailable");
  expect(await kindOf(ask(gemini(), "ar-EG"))).toBe("unavailable");
  expect(calls.map(({ url }) => url.pathname)).toEqual(["/v1/speak", "/v1beta/interactions"]);
});

test("an answer without sound is a failure, not silence", async () => {
  answer = { status: 200, type: "application/json", body: "{}" };
  expect(await kindOf(ask(deepgram(), "en"))).toBe("invalid_audio");
  for (const wrong of [
    { status: 200, body: "not JSON" },
    { status: 200, body: "{}" },
    { status: 200, body: JSON.stringify({ steps: [] }) },
    spoken({ type: "text", text: TEXT }),
    spoken({ type: "audio", mime_type: "audio/wav" }),
    spoken({ type: "audio", mime_type: "audio/wav", data: Buffer.from("no").toString("base64") }),
    spoken({ type: "audio", mime_type: "audio/ogg", data: WAVE.toString("base64") }),
  ]) {
    answer = wrong;
    expect(await kindOf(ask(gemini(), "ar-EG")), JSON.stringify(wrong)).toBe("invalid_audio");
  }
});

test("a provider that cannot be reached is a failure, and stopping ends the request", async () => {
  provider.close();
  provider.closeAllConnections();
  expect(await kindOf(ask(deepgram(), "en"))).toBe("unavailable");
  expect(await kindOf(ask(gemini(), "ar-EG"))).toBe("unavailable");

  const stop = new AbortController();
  const silent = createServer((req) => void buffer(req).then(() => stop.abort()));
  await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
  const { port } = silent.address() as AddressInfo;
  const voice = deepgramSpeech({ baseUrl: `http://127.0.0.1:${port}` });
  const asked = voice({ text: TEXT, voice: voiceOf("en") }, stop.signal);
  expect(await kindOf(asked)).toBe("unavailable");
  silent.close();
  silent.closeAllConnections();
});
