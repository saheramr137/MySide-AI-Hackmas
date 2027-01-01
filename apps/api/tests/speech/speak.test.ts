import { fullTraysPreview, urgentTasksPreview } from "@myside/contracts/fixtures";
import { afterEach, describe, expect, it, vi } from "vitest";
import { maySendOut, type Clearance, type Speech } from "../../src/modules/speech/disclosure.js";
import {
  speak,
  SpeechError,
  type SpeakOptions,
  type SpeechProvider,
} from "../../src/modules/speech/speak.js";
import { spokenPreview } from "../../src/modules/speech/spoken-preview.js";
import { VoicePreferencesSchema } from "../../src/modules/speech/voices.js";

const preview = spokenPreview(urgentTasksPreview, "en");
const TASKS: Clearance = { records: "synthetic", classes: { "tasks.id": "public" } };
const speech = (more: Partial<Speech> = {}): Speech => ({
  text: "Total Cost: 5 euros.",
  locale: "en",
  discloses: { values: [], totals: ["Cost"], names: ["Region"] },
  ...more,
});
const COST: Clearance = { records: "synthetic", classes: { Cost: "public", Region: "public" } };

const bytes = (...sizes: number[]) => sizes.map((size) => new Uint8Array(size).fill(size % 256));
/** A provider that needs no network: it sends these parts, and fails after them if told to. */
const fake = (parts: Uint8Array[], error?: unknown) => {
  const seen: { request?: Parameters<SpeechProvider>[0]; signal?: AbortSignal; ended: boolean } = {
    ended: false,
  };
  const provider: SpeechProvider = (request, signal) => {
    Object.assign(seen, { request, signal });
    async function* chunks() {
      try {
        for (const part of parts) yield await Promise.resolve(part);
        if (error !== undefined) throw error as Error;
      } finally {
        seen.ended = true;
      }
    }
    return Promise.resolve({ type: "audio/wav", chunks: chunks() });
  };
  return { provider, seen };
};
const options = (deepgram: SpeechProvider, more: Partial<SpeakOptions> = {}): SpeakOptions => ({
  clearance: TASKS,
  preferences: VoicePreferencesSchema.parse({}),
  trigger: "click",
  providers: { deepgram },
  signal: new AbortController().signal,
  ...more,
});
const heard = async (result: Awaited<ReturnType<typeof speak>>) => {
  if (result.kind !== "audio") throw new Error(`silent: ${result.reason}`);
  const sizes: number[] = [];
  for await (const chunk of result.audio.chunks) sizes.push(chunk.byteLength);
  return sizes;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("what may leave the server", () => {
  it("is a text about made-up records with public fields only", () => {
    expect(maySendOut(speech(), COST)).toBe(true);
  });

  it.each<[string, Speech, unknown]>([
    ["real records", speech(), { ...COST, records: "real" }],
    ["records that nobody vouches for", speech(), { classes: COST.classes }],
    [
      "a total that is internal",
      speech(),
      { ...COST, classes: { Cost: "internal", Region: "public" } },
    ],
    ["a name that nobody has classified", speech(), { ...COST, classes: { Cost: "public" } }],
    [
      "a class that does not exist",
      speech(),
      { ...COST, classes: { Cost: "Public", Region: "public" } },
    ],
    ["no classes", speech(), { records: "synthetic" }],
    [
      "a class that the list only inherits",
      speech(),
      { ...COST, classes: Object.create(COST.classes) as Clearance["classes"] },
    ],
    ["nothing known", speech(), {}],
    [
      "a field with the name of a built-in one",
      speech({ discloses: { values: ["constructor"], totals: [], names: [] } }),
      COST,
    ],
    ["no list of what is heard", { text: "5", locale: "en" } as never, COST],
    ["half a list", speech({ discloses: { values: [] } as never }), COST],
    ["no text", speech({ text: " " }), COST],
    ["a long text", speech({ text: "a".repeat(1001) }), COST],
    ["a direction for the voice", speech({ text: "[whispers] 5 euros" }), COST],
    ["markup", speech({ text: "<break/> 5 euros" }), COST],
    ["an invisible character", speech({ text: "5\u200b euros" }), COST],
  ])("is not %s", async (_name, one, clearance) => {
    expect(maySendOut(one, clearance as Clearance)).toBe(false);
    const { provider, seen } = fake(bytes(4));
    const result = await speak(one, options(provider, { clearance: clearance as Clearance }));
    expect(result).toEqual({ kind: "text_only", reason: "not_cleared" });
    expect(seen.request).toBeUndefined();
  });

  it("is no count of real tasks or orders, unless somebody has classified them", () => {
    if (preview.kind !== "speech") throw new Error("nothing to say");
    expect(maySendOut(preview, TASKS)).toBe(true);
    expect(maySendOut(preview, { ...TASKS, records: "real" })).toBe(false);
    expect(maySendOut(preview, { ...TASKS, classes: {} })).toBe(false);
  });
});

describe("speaking", () => {
  it("gives the provider the text and the voice, and nothing else", async () => {
    const { provider, seen } = fake(bytes(3, 0, 5));
    expect(await heard(await speak(preview, options(provider)))).toEqual([3, 5]);
    expect(seen.request).toEqual({
      text: "The preview is ready. It would show all 3 tasks. Nothing has changed yet.",
      voice: expect.objectContaining({ id: "aura-2-athena-en" }) as unknown,
    });
    expect(Object.keys(seen.request ?? {})).toEqual(["text", "voice"]);
  });

  it("uses the provider of the language", async () => {
    const [deepgram, gemini] = [fake(bytes(1)), fake(bytes(2))];
    const arabic = spokenPreview(urgentTasksPreview, "ar-EG");
    const providers = { deepgram: deepgram.provider, gemini: gemini.provider };
    const result = await speak(arabic, options(deepgram.provider, { providers }));
    expect(await heard(result)).toEqual([2]);
    expect(deepgram.seen.request).toBeUndefined();
    expect(await speak(arabic, options(deepgram.provider))).toEqual({
      kind: "text_only",
      reason: "no_provider",
    });
  });

  it("stays silent before any request when it should", async () => {
    const { provider, seen } = fake(bytes(1));
    const cases: [Parameters<typeof speak>[0], Partial<SpeakOptions>, string][] = [
      [{ kind: "text_only", reason: "model_text" }, {}, "model_text"],
      [preview, { preferences: VoicePreferencesSchema.parse({ muted: true }) }, "muted"],
      [preview, { trigger: "automatic" }, "autoplay_off"],
      [speech({ locale: "fr" as never }), { clearance: COST }, "unsupported_language"],
      [speech({ text: "Total for المعادي" }), { clearance: COST }, "unsupported_language"],
      [preview, { signal: AbortSignal.abort() }, "cancelled"],
      [spokenPreview(fullTraysPreview, "en"), {}, "not_cleared"],
    ];
    for (const [spoken, more, reason] of cases) {
      expect(await speak(spoken, options(provider, more))).toEqual({ kind: "text_only", reason });
    }
    expect(seen.request).toBeUndefined();
  });

  it("falls back to the text when a provider fails, without a word of what it said", async () => {
    const logs = (["log", "info", "warn", "error"] as const).map((one) => vi.spyOn(console, one));
    const secret = new Error("key abc123 refused for: The preview is ready");
    for (const [error, reason] of [
      [new SpeechError("rate_limited"), "rate_limited"],
      [new SpeechError("authentication"), "authentication"],
      [secret, "unavailable"],
      ["odd", "unavailable"],
    ] as const) {
      const refused: SpeechProvider = () => Promise.reject(error as Error);
      expect(await speak(preview, options(refused))).toEqual({ kind: "text_only", reason });
      const { provider } = fake([], error);
      expect(await speak(preview, options(provider))).toEqual({ kind: "text_only", reason });
      const throwing: SpeechProvider = () => {
        throw error as Error;
      };
      expect(await speak(preview, options(throwing))).toEqual({ kind: "text_only", reason });
    }
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });

  it("takes an answer without sound, or with far too much, for a failure", async () => {
    const invalid = { kind: "text_only", reason: "invalid_audio" };
    expect(await speak(preview, options(fake([]).provider))).toEqual(invalid);
    expect(await speak(preview, options(fake(bytes(0, 0)).provider))).toEqual(invalid);
    const endless = fake(bytes(1, 5_000_000, 5_000_000));
    const result = await speak(preview, options(endless.provider));
    await expect(heard(result)).rejects.toThrow("speech error: invalid_audio");
    expect(endless.seen.signal?.aborted).toBe(true);
  });

  it("reports a failure in the middle by its kind only", async () => {
    const { provider } = fake(bytes(1, 2), new Error("The preview is ready"));
    const failed = heard(await speak(preview, options(provider)));
    await expect(failed).rejects.toEqual(new SpeechError("unavailable"));
  });

  it("does not wait for a provider that hangs, also if it ignores the signal", async () => {
    const hanging: SpeechProvider = () => new Promise(() => undefined);
    expect(await speak(preview, options(hanging, { maxWaitMs: 20 }))).toEqual({
      kind: "text_only",
      reason: "timed_out",
    });
    const stuck: SpeechProvider = () =>
      Promise.resolve({
        type: "audio/wav",
        chunks: {
          [Symbol.asyncIterator]: () => {
            let count = 0;
            return {
              next: () =>
                count++ === 0
                  ? Promise.resolve({ done: false, value: new Uint8Array(1) })
                  : new Promise(() => undefined),
            };
          },
        },
      });
    const result = await speak(preview, options(stuck, { maxWaitMs: 20 }));
    await expect(heard(result)).rejects.toEqual(new SpeechError("timed_out"));
  });

  /** Each part takes 10 ms. */
  const slow =
    (parts: number): SpeechProvider =>
    () => {
      async function* chunks() {
        for (let part = 0; part < parts; part += 1) {
          await new Promise((resolve) => setTimeout(resolve, 10));
          yield new Uint8Array(1);
        }
      }
      return Promise.resolve({ type: "audio/wav", chunks: chunks() });
    };

  it("does not count the time that the listener takes", async () => {
    const result = await speak(preview, options(slow(3), { maxWaitMs: 300 }));
    if (result.kind !== "audio") throw new Error("silent");
    let size = 0;
    for await (const chunk of result.audio.chunks) {
      size += chunk.byteLength;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    expect(size).toBe(3);
  });

  it("limits the waiting in all, not for each part", async () => {
    const result = await speak(preview, options(slow(1000), { maxWaitMs: 150 }));
    await expect(heard(result)).rejects.toEqual(new SpeechError("timed_out"));
  });

  it("stops the provider when the person cancels, before the sound and during it", async () => {
    const before = new AbortController();
    let signalled: AbortSignal | undefined;
    const waiting: SpeechProvider = (_request, signal) => {
      signalled = signal;
      return new Promise(() => undefined);
    };
    const pending = speak(preview, options(waiting, { signal: before.signal }));
    before.abort();
    expect(await pending).toEqual({ kind: "text_only", reason: "cancelled" });
    expect(signalled?.aborted).toBe(true);

    const during = new AbortController();
    const { provider, seen } = fake(bytes(1, 2, 3));
    const result = await speak(preview, options(provider, { signal: during.signal }));
    during.abort();
    await expect(heard(result)).rejects.toBeInstanceOf(SpeechError);
    expect(seen.signal?.aborted).toBe(true);
  });

  it("ends the request when the listener stops early, and when the sound is over", async () => {
    for (const stopsEarly of [true, false]) {
      const { provider, seen } = fake(bytes(1, 2, 3));
      const result = await speak(preview, options(provider));
      if (result.kind !== "audio") throw new Error("silent");
      for await (const { byteLength } of result.audio.chunks) if (stopsEarly && byteLength) break;
      await vi.waitFor(() => {
        expect(seen.ended).toBe(true);
      });
      expect(seen.signal?.aborted).toBe(true);
    }
  });
});
