import type { SpokenLocale } from "@myside/contracts";
import { z } from "zod";

/*
 * The voices of the app, what is known about each, and how one is chosen. Nothing is stored here: a person's preferences stay on
 * their device, and the page sends the voice with each request.
 */

/** Chosen by the caller, never guessed from a text: a request in Arabic with Latin letters is answered in "ar-EG". */
export type { SpokenLocale };
export type SpeechProviderId = "deepgram" | "gemini";
export type Delivery = "buffered" | "streamed";

interface VoiceEntry {
  /** For people. */
  name: string;
  locale: SpokenLocale;
  provider: SpeechProviderId;
  /** The provider's own name for it. Ours stays the same if that changes. */
  providerVoice: string;
  /** The preferred model first. How each was tried with this voice on 2026-12-28; an empty list means never. */
  models: readonly { model: string; tested: readonly Delivery[] }[];
}

const FLASH_LITE = "gemini-3.8-flash-lite-tts";
const FLASH = "gemini-3.8-flash-tts";

/** Our IDs may be stored with a person's preferences, so they never change and are never given to another voice. */
export const VOICES = {
  "ar-eg-advisor-5": {
    name: "Advisor",
    locale: "ar-EG",
    provider: "gemini",
    providerVoice: "ar-eg-advisor-5",
    models: [
      { model: FLASH_LITE, tested: ["buffered", "streamed"] },
      { model: FLASH, tested: ["buffered"] },
    ],
  },
  "ar-eg-techagent-3": {
    name: "Tech agent",
    locale: "ar-EG",
    provider: "gemini",
    providerVoice: "ar-eg-techagent-3",
    models: [
      { model: FLASH_LITE, tested: [] },
      { model: FLASH, tested: ["buffered"] },
    ],
  },
  "aura-2-athena-en": {
    name: "Athena",
    locale: "en",
    provider: "deepgram",
    providerVoice: "aura-2-athena-en",
    models: [{ model: "aura-2-athena-en", tested: ["buffered"] }],
  },
  "aura-2-neptune-en": {
    name: "Neptune",
    locale: "en",
    provider: "deepgram",
    providerVoice: "aura-2-neptune-en",
    models: [{ model: "aura-2-neptune-en", tested: ["buffered"] }],
  },
} as const satisfies Readonly<Record<string, VoiceEntry>>;
export type VoiceId = keyof typeof VOICES;

export const DEFAULT_VOICES: Readonly<Record<SpokenLocale, VoiceId>> = {
  en: "aura-2-athena-en",
  "ar-EG": "ar-eg-advisor-5",
};

const isVoiceId = (id: string): id is VoiceId => Object.hasOwn(VOICES, id);
const isSpokenLocale = (locale: string): locale is SpokenLocale =>
  Object.hasOwn(DEFAULT_VOICES, locale);

const voiceFor = (locale: SpokenLocale) =>
  z
    .string()
    .refine((id) => isVoiceId(id) && VOICES[id].locale === locale, "not a voice of this language")
    .optional();

/** A letter that the voices of a language were never tried with. The Arabic ones have read English names, but not the reverse. "ـ" is common. */
const FOREIGN: Readonly<Record<SpokenLocale, RegExp>> = {
  en: /(?=\p{L})[^\p{Script=Latin}\p{Script=Common}]/u,
  "ar-EG": /(?=\p{L})[^\p{Script=Arabic}\p{Script=Latin}\p{Script=Common}]/u,
};
export const canRead = (text: string, locale: SpokenLocale) => !FOREIGN[locale].test(text);

/** What a person can choose. Without a choice, sound plays only after a click. */
export const VoicePreferencesSchema = z.strictObject({
  /** No sound at all, also not after a click. */
  muted: z.boolean().default(false),
  /** Speak without a click. Only if the person has switched it on. */
  autoplay: z.boolean().default(false),
  voices: z.strictObject({ en: voiceFor("en"), "ar-EG": voiceFor("ar-EG") }).default({}),
});
export type VoicePreferences = z.infer<typeof VoicePreferencesSchema>;

export interface ChosenVoice {
  id: VoiceId;
  locale: SpokenLocale;
  provider: SpeechProviderId;
  providerVoice: string;
  model: string;
}

export type NoVoice = "muted" | "autoplay_off" | "unsupported_language" | "unknown_voice";

/**
 * The voice for one text. A choice that does not fit is refused and never replaced in silence. The model is the first one that
 * was tried with this voice, so an untested combination is not used by accident.
 */
export function chooseVoice(
  locale: string,
  { muted, autoplay, voices }: VoicePreferences,
  trigger: "click" | "automatic",
): ChosenVoice | NoVoice {
  if (muted) return "muted";
  if (trigger !== "click" && !autoplay) return "autoplay_off";
  if (!isSpokenLocale(locale)) return "unsupported_language";
  const id = voices[locale] ?? DEFAULT_VOICES[locale];
  if (!isVoiceId(id)) return "unknown_voice";
  const { provider, providerVoice, models, locale: spoken }: VoiceEntry = VOICES[id];
  const model = models.find(({ tested }) => tested.length > 0)?.model;
  if (spoken !== locale || model === undefined) return "unknown_voice";
  return { id, locale, provider, providerVoice, model };
}
