import { z } from "zod";
import { GEMINI_URL } from "../../config/env.js";
import { SpeechError, type SpeechProvider } from "../../modules/speech/speak.js";
import { askForSpeech } from "../speech-response.js";

export interface GeminiSpeechOptions {
  apiKey: string;
  /** Google itself, or a Sprites connector, which adds the key on the way. Checked by `loadEnv`. */
  baseUrl?: string | undefined;
}

/** What an interaction answers, as far as it is used. */
const InteractionSchema = z.object({
  steps: z.array(
    z.object({
      type: z.string(),
      content: z
        .array(
          z.object({
            type: z.string(),
            mime_type: z.string().optional(),
            data: z.string().optional(),
          }),
        )
        .optional(),
    }),
  ),
});

/** Three minutes of sound as text, and more than any answer here needs. */
const MAX_ANSWER = 12_000_000;

/**
 * Gemini reading a text aloud, through its API for interactions: https://ai.google.dev/gemini-api/docs/speech-generation.
 * The model takes the text as a transcript. It is not kept: `store` would be true without saying so.
 */
export function geminiSpeech({
  apiKey,
  baseUrl = GEMINI_URL,
}: GeminiSpeechOptions): SpeechProvider {
  const url = `${baseUrl}/v1beta/interactions`;
  return async ({ text, voice }, signal) => {
    const response = await askForSpeech(url, {
      headers: { "x-goog-api-key": apiKey },
      body: {
        model: voice.model,
        input: [{ type: "user_input", content: [{ type: "text", text }] }],
        response_format: { type: "audio", mime_type: "audio/wav" },
        generation_config: { speech_config: [{ voice: voice.providerVoice }] },
        store: false,
      },
      signal,
    });
    const sound = soundOf(await readAll(response));
    return { type: "audio/wav", chunks: once(sound) };
  };
}

/** The whole answer, unless it is longer than any sound that was asked for. */
async function readAll(response: Response): Promise<string> {
  const decoder = new TextDecoder();
  let text = "";
  try {
    for await (const part of response.body ?? []) {
      text += decoder.decode(part as Uint8Array, { stream: true });
      if (text.length > MAX_ANSWER) throw new SpeechError("invalid_audio");
    }
  } catch (error) {
    throw error instanceof SpeechError ? error : new SpeechError("unavailable");
  }
  return text;
}

function soundOf(text: string): Uint8Array {
  let answer: unknown;
  try {
    answer = JSON.parse(text);
  } catch {
    throw new SpeechError("invalid_audio");
  }
  const { data: interaction } = InteractionSchema.safeParse(answer);
  const audio = interaction?.steps
    .filter(({ type }) => type === "model_output")
    .flatMap(({ content = [] }) => content)
    .find(({ type }) => type === "audio");
  const sound = Buffer.from(audio?.data ?? "", "base64");
  const isWave =
    audio?.mime_type === "audio/wav" &&
    sound.subarray(0, 4).toString("latin1") === "RIFF" &&
    sound.subarray(8, 12).toString("latin1") === "WAVE";
  if (!isWave) throw new SpeechError("invalid_audio");
  return sound;
}

async function* once(sound: Uint8Array): AsyncGenerator<Uint8Array, void> {
  yield await Promise.resolve(sound);
}
