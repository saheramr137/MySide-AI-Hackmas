import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { isDeepStrictEqual } from "node:util";
import {
  SpeechAudioRequestSchema,
  SpeechSilenceSchema,
  SpeechVoicesSchema,
  SpeechWordsRequestSchema,
  SpeechWordsSchema,
  type MeResponse,
  type SpeechSilence,
  type SpeechWords,
} from "@myside/contracts";
import { Router, type Request } from "express";
import { HttpError } from "../../middleware/errors.js";
import { personNow, personOf, type TenantOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { whileWaiting } from "../agent/agent.routes.js";
import { isReadable, maySendOut } from "./disclosure.js";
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

/**
 * What a voice may read. Whatever leaves this server for a provider is about made-up records and public columns only. What somebody has
 * imported themselves is given to nobody but the page that shows it to them already, and only if they have asked for a voice of their
 * own device. The private columns of an example stay silent everywhere.
 */
function wordsOf(
  { speech, clearance }: Utterance,
  locale: SpokenLocale,
  isForDevice = false,
): SpeechWords {
  if (!speech) return silence("only_on_page");
  const mayLeave = maySendOut(speech, clearance);
  const mayStay = isForDevice && clearance.records === "real" && isReadable(speech.text);
  if (!mayLeave && !mayStay) return silence("only_on_page");
  if (!canRead(speech.text, locale)) return silence("other_letters");
  return { kind: "words", locale, text: speech.text, ...(!mayLeave && { onlyOnDevice: true }) };
}

export function speechRoutes(
  { tenantOf, ...shared }: Omit<SpeechSources, "tenantId"> & { tenantOf: TenantOf },
  { providers, count }: SpeechServices,
): Router {
  const router = Router();
  const sourcesFor = (req: Request): SpeechSources => ({ ...shared, tenantId: tenantOf(req) });

  router.get("/speech/voices", (_req, res) => {
    const of = (locale: SpokenLocale) =>
      Object.entries(VOICES)
        .filter(([, voice]) => voice.locale === locale && providers[voice.provider])
        .map(([id, { name, provider }]) => ({ id, name, provider }));
    res.json(SpeechVoicesSchema.parse({ en: of("en"), "ar-EG": of("ar-EG") }));
  });

  router.post("/speech/words", (req, res) => {
    const { onDevice, ...request } = parseInput(SpeechWordsRequestSchema, req.body);
    const utterance = utteranceOf(sourcesFor(req), personOf(req), request);
    // The shared records of a team keep their own, stricter rule: see `subjects.ts`.
    const isForDevice = onDevice === true && request.subject.kind !== "preview";
    res.json(SpeechWordsSchema.parse(wordsOf(utterance, request.locale, isForDevice)));
  });

  router.post("/speech/audio", async (req, res) => {
    const { voice, trigger, ...request } = parseInput(SpeechAudioRequestSchema, req.body);
    const { locale } = request;
    const { data: preferences } = VoicePreferencesSchema.safeParse({
      autoplay: trigger === "automatic",
      voices: voice ? { [locale]: voice } : {},
    });
    if (!preferences) throw new HttpError("BAD_REQUEST", "There is no such voice");
    const utterance = utteranceOf(sourcesFor(req), personOf(req), request);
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
      const now = utteranceOf(sourcesFor(req), await personNow(req), request);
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
