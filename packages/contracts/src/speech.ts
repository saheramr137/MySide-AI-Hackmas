import { z } from "zod";

/** The languages that can be read aloud. Arabic is Egyptian. The person chooses it; it is never guessed from a text. */
export const SpokenLocaleSchema = z.enum(["en", "ar-EG"]);
export type SpokenLocale = z.infer<typeof SpokenLocaleSchema>;

/** What somebody speaks into the microphone. They choose it, because a service that has to guess the language understands it worse. */
export const SpokenInputSchema = z.enum(["ar-EG", "en", "mixed"]);
export type SpokenInput = z.infer<typeof SpokenInputSchema>;
/** POST /api/agent/transcribe?language=… The body is the recording. Without a language it is "mixed". */
export const TranscribeQuerySchema = z.strictObject({
  language: SpokenInputSchema.default("mixed"),
});

const Id = z.string().min(1).max(200);

/** Something that the server has calculated and still holds. It never has a text: the server makes the words itself. */
export const SpeechSubjectSchema = z.discriminatedUnion("kind", [
  /** An answer about a dataset. */
  z.strictObject({ kind: z.literal("answer"), conversationId: Id, answerId: Id }),
  /** A kept view, with the version of the data that the page shows, so that nobody hears other figures than they see. */
  z.strictObject({ kind: z.literal("view"), viewId: Id, datasetVersion: z.int().positive() }),
  /** The preview of a view of the shared records. */
  z.strictObject({ kind: z.literal("preview"), previewId: Id }),
]);
export type SpeechSubject = z.infer<typeof SpeechSubjectSchema>;

export const SpeechRequestSchema = z.strictObject({
  subject: SpeechSubjectSchema,
  locale: SpokenLocaleSchema,
});
export type SpeechRequest = z.infer<typeof SpeechRequestSchema>;

/** POST /api/speech/words. For reading along, and for a voice of the person's own device. */
export const SpeechWordsRequestSchema = SpeechRequestSchema.extend({
  /**
   * The person has pressed Listen, and the page has a voice that works on their device without a network. Only then does the answer have
   * words about data that the person has imported, which no provider may get. Never sent for something that speaks without a press.
   */
  onDevice: z.literal(true).optional(),
});
export type SpeechWordsRequest = z.infer<typeof SpeechWordsRequestSchema>;

/** POST /api/speech/audio. The answer is the sound itself, or a `SpeechSilence` as JSON. */
export const SpeechAudioRequestSchema = SpeechRequestSchema.extend({
  /** One of `SpeechVoices`. Without it, the usual one of the language. */
  voice: Id.optional(),
  /** "automatic" only if the person has switched that on. */
  trigger: z.enum(["click", "automatic"]),
});
export type SpeechAudioRequest = z.infer<typeof SpeechAudioRequestSchema>;

/** Why there is nothing to hear. The page has the text in any case. */
export const SpeechSilenceSchema = z.strictObject({
  kind: z.literal("silent"),
  reason: z.enum([
    /** It may hold something that no voice may get. What that is, is not said. */
    "only_on_page",
    /** It has names in letters that a voice of this language cannot read. */
    "other_letters",
    /** This server has no voice for the language, or its provider does not answer now. */
    "unavailable",
  ]),
});
export type SpeechSilence = z.infer<typeof SpeechSilenceSchema>;

export const SpeechWordsSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("words"),
    locale: SpokenLocaleSchema,
    text: z.string().min(1).max(1_000),
    /** These words may hold something private. Only a voice of the device may read them, and they are sent nowhere. */
    onlyOnDevice: z.literal(true).optional(),
  }),
  SpeechSilenceSchema,
]);
export type SpeechWords = z.infer<typeof SpeechWordsSchema>;

const Voices = z.array(
  z.strictObject({ id: Id, name: z.string().min(1), provider: z.enum(["deepgram", "gemini"]) }),
);
/** GET /api/speech/voices. Only those that this server may ask for sound. Empty for a language without one. */
export const SpeechVoicesSchema = z.strictObject({ en: Voices, "ar-EG": Voices });
export type SpeechVoices = z.infer<typeof SpeechVoicesSchema>;
