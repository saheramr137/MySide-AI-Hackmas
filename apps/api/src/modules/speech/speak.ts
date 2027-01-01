import { maySendOut, type Clearance, type Speech } from "./disclosure.js";
import type { TextOnlyReason } from "./spoken-outcome.js";
import {
  canRead,
  chooseVoice,
  type ChosenVoice,
  type NoVoice,
  type SpeechProviderId,
  type VoicePreferences,
} from "./voices.js";

/*
 * Turns a text into sound with whichever provider its voice needs. Every refusal and failure leaves the visible text, which the page
 * has already. Nothing is stored, and nothing is logged here.
 */

export type SpeechFailure =
  /** The key or connector is refused. */
  | "authentication"
  | "rate_limited"
  | "quota_exhausted"
  /** The provider refuses this voice, model or text. */
  | "rejected"
  | "timed_out"
  | "unavailable"
  /** No sound, or more than a text of this length can need. */
  | "invalid_audio";

/** Safe to log: it holds nothing that the provider said. */
export class SpeechError extends Error {
  constructor(readonly kind: SpeechFailure) {
    super(`speech error: ${kind}`);
  }
}

export interface SpeechAudio {
  /** The media type, such as "audio/wav", or "audio/l16;rate=24000" for sound without a header. */
  type: string;
  /** The parts as they arrive. A provider that answers all at once has one. */
  chunks: AsyncIterable<Uint8Array>;
}

/**
 * One provider. It reads `text` aloud as a transcript, never as an instruction, and throws a `SpeechError`. It must stop its request when
 * `signal` is aborted, tries once, and stores and logs neither the text nor the sound.
 */
export type SpeechProvider = (
  request: { text: string; voice: ChosenVoice },
  signal: AbortSignal,
) => Promise<SpeechAudio>;

export type SilentReason =
  TextOnlyReason | NoVoice | SpeechFailure | "not_cleared" | "no_provider" | "cancelled";

export type SpeechResult =
  /** After this, `chunks` can still throw a `SpeechError`. The page then stops the sound and keeps the text. */
  { kind: "audio"; audio: SpeechAudio } | { kind: "text_only"; reason: SilentReason };

export interface SpeakOptions {
  clearance: Clearance;
  preferences: VoicePreferences;
  trigger: "click" | "automatic";
  /** Only those that this server has. */
  providers: Readonly<Partial<Record<SpeechProviderId, SpeechProvider>>>;
  /** Aborted when the person leaves, stops the sound or asks something else. */
  signal: AbortSignal;
  /** How long to wait for the provider in all. The slowest answer of the evaluation took 17.4 seconds. */
  maxWaitMs?: number;
}

/** About three minutes of 16-bit sound at 24 kHz. */
const MAX_BYTES = 8_000_000;

/** Accepts what `spokenPreview` and `spokenOutcome` answer, and the summaries of dataset answers (#60). */
export async function speak(
  spoken: Speech | { kind: "text_only"; reason: TextOnlyReason },
  options: SpeakOptions,
): Promise<SpeechResult> {
  const { clearance, preferences, trigger, providers, signal, maxWaitMs = 30_000 } = options;
  if (!("text" in spoken)) return silent(spoken.reason);
  const voice = chooseVoice(spoken.locale, preferences, trigger);
  if (typeof voice === "string") return silent(voice);
  if (!canRead(spoken.text, voice.locale)) return silent("unsupported_language");
  if (!maySendOut(spoken, clearance)) return silent("not_cleared");
  const provider = providers[voice.provider];
  if (!provider) return silent("no_provider");
  if (signal.aborted) return silent("cancelled");

  const request = new AbortController();
  const wait = waiter(signal, maxWaitMs);
  try {
    const cancelled = AbortSignal.any([signal, request.signal]);
    const { type, chunks } = await wait(provider({ text: spoken.text, voice }, cancelled));
    const parts = limited(chunks, wait, request);
    // The first sound decides, so that a failure before it can still fall back to the text.
    const first = await parts.next();
    if (first.done) throw new SpeechError("invalid_audio");
    return { kind: "audio", audio: { type, chunks: startingWith(first.value, parts, request) } };
  } catch (error) {
    request.abort();
    return silent(signal.aborted ? "cancelled" : failureOf(error).kind);
  }
}

const silent = (reason: SilentReason): SpeechResult => ({ kind: "text_only", reason });

/** Whatever else a provider throws could repeat the text or an address, so only its kind goes on. */
const failureOf = (error: unknown) =>
  error instanceof SpeechError ? error : new SpeechError("unavailable");

type Wait = <Value>(promise: Promise<Value>) => Promise<Value>;

/** Waits for a provider, also for one that ignores its signal. Time that the listener takes does not count. */
function waiter(signal: AbortSignal, maxWaitMs: number): Wait {
  let left = maxWaitMs;
  return async (promise) => {
    const start = performance.now();
    const stop = new AbortController();
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_resolve, reject) => {
          const fail = () => {
            reject(new SpeechError(signal.aborted ? "unavailable" : "timed_out"));
          };
          const timer = setTimeout(fail, Math.max(left, 0));
          stop.signal.addEventListener("abort", () => {
            clearTimeout(timer);
          });
          if (signal.aborted) fail();
          else signal.addEventListener("abort", fail, { signal: stop.signal });
        }),
      ]);
    } finally {
      stop.abort();
      left -= performance.now() - start;
    }
  };
}

/** The parts that hold sound, up to a limit. The provider's request ends whenever this does. */
async function* limited(
  chunks: AsyncIterable<Uint8Array>,
  wait: Wait,
  request: AbortController,
): AsyncGenerator<Uint8Array, void> {
  const source = chunks[Symbol.asyncIterator]();
  let size = 0;
  try {
    for (;;) {
      const next = await wait(source.next());
      if (next.done) return;
      size += next.value.byteLength;
      if (size > MAX_BYTES) throw new SpeechError("invalid_audio");
      if (next.value.byteLength > 0) yield next.value;
    }
  } catch (error) {
    throw failureOf(error);
  } finally {
    request.abort();
    // Not awaited: a provider that hangs would hold the person's request. What it still throws concerns nobody.
    Promise.resolve(source.return?.()).catch(() => undefined);
  }
}

async function* startingWith(
  first: Uint8Array,
  rest: AsyncGenerator<Uint8Array, void>,
  request: AbortController,
): AsyncGenerator<Uint8Array, void> {
  try {
    yield first;
    yield* rest;
  } finally {
    request.abort();
    await rest.return();
  }
}
