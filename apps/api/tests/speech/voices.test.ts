import { describe, expect, it } from "vitest";
import {
  canRead,
  chooseVoice,
  DEFAULT_VOICES,
  VoicePreferencesSchema,
  VOICES,
} from "../../src/modules/speech/voices.js";

const preferences = (input: object = {}) => VoicePreferencesSchema.parse(input);

describe("the voices", () => {
  it("has two for each language, each under its own ID", () => {
    const of = (locale: string) =>
      Object.entries(VOICES).flatMap(([id, voice]) => (voice.locale === locale ? [id] : []));
    expect(of("en")).toEqual(["aura-2-athena-en", "aura-2-neptune-en"]);
    expect(of("ar-EG")).toEqual(["ar-eg-advisor-5", "ar-eg-techagent-3"]);
    expect(DEFAULT_VOICES).toEqual({ en: "aura-2-athena-en", "ar-EG": "ar-eg-advisor-5" });
  });

  it("calls only those combinations tested that the evaluation of 2026-12-28 has sound for", () => {
    const tested = Object.entries(VOICES).flatMap(([id, { models }]) =>
      models.flatMap(({ model, tested }) => tested.map((how) => `${id} ${model} ${how}`)),
    );
    expect(tested).toEqual([
      "ar-eg-advisor-5 gemini-3.8-flash-lite-tts buffered",
      "ar-eg-advisor-5 gemini-3.8-flash-lite-tts streamed",
      "ar-eg-advisor-5 gemini-3.8-flash-tts buffered",
      "ar-eg-techagent-3 gemini-3.8-flash-tts buffered",
      "aura-2-athena-en aura-2-athena-en buffered",
      "aura-2-neptune-en aura-2-neptune-en buffered",
    ]);
  });
});

describe("choosing a voice", () => {
  it("takes the default of the language", () => {
    expect(chooseVoice("ar-EG", preferences(), "click")).toEqual({
      id: "ar-eg-advisor-5",
      locale: "ar-EG",
      provider: "gemini",
      providerVoice: "ar-eg-advisor-5",
      model: "gemini-3.8-flash-lite-tts",
    });
    expect(chooseVoice("en", preferences(), "click")).toMatchObject({
      id: "aura-2-athena-en",
      provider: "deepgram",
    });
  });

  it("uses a voice only with a model that it was tried with", () => {
    const chosen = preferences({ voices: { "ar-EG": "ar-eg-techagent-3" } });
    expect(chooseVoice("ar-EG", chosen, "click")).toMatchObject({
      id: "ar-eg-techagent-3",
      model: "gemini-3.8-flash-tts",
    });
    expect(chooseVoice("en", chosen, "click")).toMatchObject({ id: "aura-2-athena-en" });
  });

  it.each(["fr", "ar", "AR-EG", "", "toString"])("has no voice for the language %j", (locale) => {
    expect(chooseVoice(locale, preferences(), "click")).toBe("unsupported_language");
  });

  it("refuses a voice that does not exist or speaks another language, and never replaces it", () => {
    for (const id of ["aura-9", "aura-2-athena-en", "constructor"]) {
      expect(VoicePreferencesSchema.safeParse({ voices: { "ar-EG": id } }).success).toBe(false);
      // As it could be if somebody skips the schema, or if a voice is taken out later.
      const unchecked = { ...preferences(), voices: { "ar-EG": id } } as never;
      expect(chooseVoice("ar-EG", unchecked, "click")).toBe("unknown_voice");
    }
  });

  it("is silent when muted, and speaks without a click only if that was switched on", () => {
    expect(chooseVoice("en", preferences({ muted: true, autoplay: true }), "click")).toBe("muted");
    expect(chooseVoice("en", preferences(), "automatic")).toBe("autoplay_off");
    expect(chooseVoice("en", preferences({ autoplay: true }), "automatic")).toMatchObject({
      id: "aura-2-athena-en",
    });
    expect(VoicePreferencesSchema.safeParse({ autoplay: "yes" }).success).toBe(false);
  });

  it("knows which letters a voice was tried with", () => {
    expect(canRead("Total for المعادي is 5", "en")).toBe(false);
    expect(canRead("Café, 5.5 percent", "en")).toBe(true);
    expect(canRead("إجمالي الـ Spend: 5", "ar-EG")).toBe(true);
    expect(canRead("إجمالي 東京", "ar-EG")).toBe(false);
  });
});
