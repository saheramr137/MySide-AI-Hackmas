import type { SpeechProvider } from "../../modules/speech/speak.js";
import { SpeechError } from "../../modules/speech/speak.js";
import { askForSpeech } from "../speech-response.js";

export interface DeepgramSpeechOptions {
  /** Deepgram itself, or a Sprites connector, which adds the key on the way. */
  baseUrl: string;
  /** Only without a connector. */
  apiKey?: string | undefined;
}

/** Deepgram's API for reading a text aloud. It answers with MP3, which has no header that needs the length of all of it. */
export function deepgramSpeech({ baseUrl, apiKey }: DeepgramSpeechOptions): SpeechProvider {
  const address = `${baseUrl.replace(/\/+$/, "")}/v1/speak`;
  return async ({ text, voice }, signal) => {
    // `mip_opt_out` keeps the text out of training.
    const query = new URLSearchParams({ model: voice.model, encoding: "mp3", mip_opt_out: "true" });
    const response = await askForSpeech(`${address}?${query.toString()}`, {
      headers: apiKey ? { authorization: `Token ${apiKey}` } : {},
      body: { text },
      signal,
    });
    const type = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (type !== "audio/mpeg" || !response.body) {
      await response.body?.cancel();
      throw new SpeechError("invalid_audio");
    }
    return { type, chunks: response.body };
  };
}
