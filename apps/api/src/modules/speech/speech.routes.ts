import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { isDeepStrictEqual } from "node:util";
import {
  SpeechAudioRequestSchema,
  SpeechRequestSchema,
  SpeechSilenceSchema,
  SpeechVoicesSchema,
  SpeechWordsSchema,
  type MeResponse,
  type SpeechSilence,
  type SpeechWords,
} from "@myside/contracts";
import { Router } from "express";
import { HttpError } from "../../middleware/errors.js";
import { personNow, personOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { whileWaiting } from "../agent/agent.routes.js";
import { maySendOut } from "./disclosure.js";
import { speak, type SpeakOptions } from "./speak.js";
import { utteranceOf, type SpeechSources, type Utterance } from "./subjects.js";
import {
  canRead,
  chooseVoice,
  VoicePreferencesSchema,
  VOICES,
  type SpokenLocale,
} from "./voices.js";

export interface SpeechServices {
  /** Those that this server may ask. Without any, there are still the words, for a voice of the person's own device. */
  providers: SpeakOptions["providers"];
  /** Counts a request before it reaches a provider, or refuses it. */
  count: (person: MeResponse) => void;
}

const silence = (reason: SpeechSilence["reason"]) =>
  SpeechSilenceSchema.parse({ kind: "silent", reason });

/** The same rule for every voice, also for one on the person's device: made-up records and public columns only. */
function wordsOf({ speech, clearance }: Utterance, locale: SpokenLocale): SpeechWords {
  if (!speech || !maySendOut(speech, clearance)) return silence("only_on_page");
  if (!canRead(speech.text, locale)) return silence("other_letters");
  return { kind: "words", locale, text: speech.text };
}

export function speechRoutes(sources: SpeechSources, { providers, count }: SpeechServices): Router {
  const router = Router();

  router.get("/speech/voices", (_req, res) => {
    const of = (locale: SpokenLocale) =>
      Object.entries(VOICES)
        .filter(([, voice]) => voice.locale === locale && providers[voice.provider])
        .map(([id, { name, provider }]) => ({ id, name, provider }));
    res.json(SpeechVoicesSchema.parse({ en: of("en"), "ar-EG": of("ar-EG") }));
  });

  router.post("/speech/words", (req, res) => {
    const request = parseInput(SpeechRequestSchema, req.body);
    const utterance = utteranceOf(sources, personOf(req), request);
    res.json(SpeechWordsSchema.parse(wordsOf(utterance, request.locale)));
  });

  router.post("/speech/audio", async (req, res) => {
    const { voice, trigger, ...request } = parseInput(SpeechAudioRequestSchema, req.body);
    const { locale } = request;
    const { data: preferences } = VoicePreferencesSchema.safeParse({
      autoplay: trigger === "automatic",
      voices: voice ? { [locale]: voice } : {},
    });
    if (!preferences) throw new HttpError("BAD_REQUEST", "There is no such voice");
    const utterance = utteranceOf(sources, personOf(req), request);
    const { speech, clearance } = utterance;
    const words = wordsOf(utterance, locale);
    if (words.kind === "silent" || !speech) {
      res.json(words);
      return;
    }
    const chosen = chooseVoice(locale, preferences, trigger);
    if (typeof chosen === "string" || !providers[chosen.provider]) {
      res.json(silence("unavailable"));
      return;
    }
    count(personOf(req));
    const signal = whileWaiting(res);
    const result = await speak(speech, { clearance, preferences, trigger, providers, signal });
    if (result.kind === "text_only") {
      // Only the kind of failure: what a provider answers can repeat the words.
      if (result.reason !== "cancelled") console.error(`Speech failed: ${result.reason}`);
      res.json(silence("unavailable"));
      return;
    }
    const { type, chunks } = result.audio;
    const sound = Readable.from(chunks, { objectMode: false });
    try {
      // While the provider was working, the session can have ended and the data, its columns or who may see them can have changed.
      const now = utteranceOf(sources, await personNow(req), request);
      if (!isDeepStrictEqual(now, utterance)) {
        throw new HttpError("STALE_VERSION", "This has changed since");
      }
    } catch (error) {
      sound.destroy();
      throw error;
    }
    res.set("Content-Type", type);
    // Whoever stops listening closes the connection, and that ends the request to the provider. The page keeps the text.
    await pipeline(sound, res).catch(() => undefined);
  });
  return router;
}
