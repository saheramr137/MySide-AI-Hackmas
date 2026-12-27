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

// Detecting the language with `detect_language` would not work: it does not know Arabic. The multilingual
// model does, and the hints only make it prefer these two. `mip_opt_out` keeps recordings out of training.
const QUERY = new URLSearchParams([
  ["model", "nova-3"],
  ["language", "multi"],
  ["language_hint", "en"],
  ["language_hint", "ar"],
  ["smart_format", "true"],
  ["mip_opt_out", "true"],
]);

const ResponseSchema = z.object({
  results: z.object({
    channels: z.tuple(
      [z.object({ alternatives: z.tuple([z.object({ transcript: z.string() })], z.unknown()) })],
      z.unknown(),
    ),
  }),
});

/** Deepgram's API for recorded audio. Tries once, because the person can simply try again. */
export function deepgram(options: DeepgramOptions): Transcriber {
  const { baseUrl, apiKey, keyterms = [], timeoutMs = 20_000 } = options;
  const query = new URLSearchParams(QUERY);
  for (const term of keyterms) query.append("keyterm", term);
  const url = `${baseUrl.replace(/\/+$/, "")}/v1/listen?${query.toString()}`;

  return async ({ audio, type }, signal) => {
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
      return results.channels[0].alternatives[0].transcript.trim();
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
