import type { SpokenInput } from "@myside/contracts";
import { z } from "zod";
import { HttpError } from "../../middleware/errors.js";
import type { Transcriber } from "../../modules/agent/transcriber.js";

export interface DeepgramOptions {
  /** Deepgram itself, or a Sprites connector, which adds the key on the way. */
  baseUrl: string;
  /** Only without a connector. */
  apiKey?: string | undefined;
  /** Words to listen for. Deepgram charges extra for these. */
  keyterms?: readonly string[] | undefined;
  timeoutMs?: number;
}

export const DEEPGRAM_URL = "https://api.deepgram.com";

/**
 * Nova-3 has a model for Egyptian Arabic, and one for 55 languages at once that knows Arabic only in general. The first is for who speaks Arabic,
 * and writes down nothing that is said in another language. The second is for who mixes them, and its hints only make it prefer these two.
 * Detecting the language with `detect_language` would not work: it does not know Arabic.
 */
const LANGUAGES: Record<SpokenInput, [string, string][]> = {
  "ar-EG": [["language", "ar-EG"]],
  en: [["language", "en"]],
  mixed: [
    ["language", "multi"],
    ["language_hint", "en"],
    ["language_hint", "ar"],
  ],
};
/** `mip_opt_out` keeps recordings out of training. */
const ALWAYS: [string, string][] = [
  ["model", "nova-3"],
  ["smart_format", "true"],
  ["mip_opt_out", "true"],
];

/** Below this, a word is more likely to be something else than right. */
const SURE = 0.5;
const MAX_UNSURE = 20;

const WordSchema = z.object({
  word: z.string().optional(),
  punctuated_word: z.string().optional(),
  confidence: z.number().optional(),
});
const AlternativeSchema = z.object({
  transcript: z.string(),
  // Only a help. An answer without them, or with others, is as good as any.
  words: z.array(WordSchema).catch([]).optional(),
});
const ResponseSchema = z.object({
  results: z.object({
    channels: z.tuple(
      [z.object({ alternatives: z.tuple([AlternativeSchema], z.unknown()) })],
      z.unknown(),
    ),
  }),
});

/**
 * Arabic as people in Egypt write it. The service sometimes takes letters of Persian for the same sounds, which look alike and are found by no search.
 * Nothing is guessed: no word is changed, joined or split.
 */
const inArabicLetters = (text: string) =>
  text.normalize("NFKC").replace(/ی/g, "ي").replace(/ک/g, "ك").replace(/[ہھە]/g, "ه");

/** The words alone, each once, as they stand in the text. */
function unsureIn(words: readonly z.infer<typeof WordSchema>[], text: string): string[] {
  const doubted = words
    .filter(({ confidence }) => confidence !== undefined && confidence < SURE)
    .map(({ word = "", punctuated_word = word }) =>
      inArabicLetters(punctuated_word).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""),
    );
  return [...new Set(doubted)]
    .filter((word) => word.length > 1 && word.length <= 100 && text.includes(word))
    .slice(0, MAX_UNSURE);
}

/** Deepgram's API for recorded audio. Tries once, because the person can simply try again. */
export function deepgram(options: DeepgramOptions): Transcriber {
  const { baseUrl, apiKey, keyterms = [], timeoutMs = 20_000 } = options;
  const terms = keyterms.map((term): [string, string] => ["keyterm", term]);
  const address = `${baseUrl.replace(/\/+$/, "")}/v1/listen`;

  return async ({ audio, type, language }, signal) => {
    const query = new URLSearchParams([...ALWAYS, ...LANGUAGES[language], ...terms]);
    const url = `${address}?${query.toString()}`;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": type, ...(apiKey && { authorization: `Token ${apiKey}` }) },
        body: new Uint8Array(audio),
        // A redirect could take the recording and the key somewhere else.
        redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new StatusError(response.status);
      }
      const { results } = ResponseSchema.parse(await response.json());
      const { transcript, words = [] } = results.channels[0].alternatives[0];
      const text = inArabicLetters(transcript).trim();
      return { text, unsure: unsureIn(words, text) };
    } catch (error) {
      if (!signal.aborted) report(error);
      throw new HttpError("PROVIDER_UNAVAILABLE", "Speech cannot be turned into text right now");
    }
  };
}

class StatusError extends Error {
  constructor(readonly status: number) {
    super();
  }
}

/** Only the kind of failure: an answer can repeat what was said, and an address can name a connection. */
function report(error: unknown): void {
  const kind =
    error instanceof StatusError
      ? `status ${error.status}`
      : error instanceof Error
        ? error.name
        : typeof error;
  console.error(`Deepgram failed: ${kind}`);
}
