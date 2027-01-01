import {
  SpeechSilenceSchema,
  SpeechWordsSchema,
  type SpeechSilence,
  type SpeechSubject,
  type SpokenLocale,
} from "@myside/contracts";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useI18n } from "@/i18n/i18n";
import { ApiError, apiPost, apiSound, hasCode } from "@/lib/api-client";
import { meQuery } from "@/lib/queries";
import { useVoicePreferences, voicePreferences } from "./preferences";
import { playSound, prepareSound, speakOnDevice } from "./sound";
import {
  canKeepPrivate,
  deviceVoices,
  inOrder,
  voicesFor,
  voicesQuery,
  type Voice,
} from "./voices";

type Trigger = "click" | "automatic";
export type Silence =
  | SpeechSilence["reason"]
  | "no_voice"
  /** It may be private, and this device has no voice of its own for it. */
  | "no_own_voice"
  /** It may be private, so nobody hears it without a press. */
  | "press_listen"
  | "changed"
  | "limited"
  | "failed";

export type ListenState =
  | { phase: "idle" }
  | { phase: "preparing" }
  /** With the words, for reading along. */
  | { phase: "speaking" | "said"; words: string; locale: SpokenLocale; voice: Voice }
  /** Nothing to hear, and why. */
  | { phase: "silent"; reason: Silence; locale: SpokenLocale };

export interface Listening {
  state: ListenState;
  isMuted: boolean;
  start: (trigger?: Trigger) => void;
  /** Ends the sound, or closes what is left of it. */
  stop: () => void;
}

/** Only one thing speaks at a time, wherever on the page it was started. */
let speaking: AbortController | null = null;

/** While somebody speaks to MySide, it is silent. It would talk over them, and their recording would hold its own voice. */
let isRecording = false;
const waiting = new Set<() => void>();
export function setRecording(isOn: boolean): void {
  if (isOn) speaking?.abort();
  if (isRecording === isOn) return;
  isRecording = isOn;
  for (const listener of waiting) listener();
}
const subscribe = (listener: () => void) => {
  waiting.add(listener);
  return () => void waiting.delete(listener);
};
export const useIsRecording = () => useSyncExternalStore(subscribe, () => isRecording);

/**
 * Reads something aloud that the server has calculated. The page names it and never sends a text: the server makes the words, and
 * decides which voice may get them. `spokenIn` is the language of what the page shows, which can be another one than that of the page.
 */
export function useListen(subject: SpeechSubject | null, spokenIn?: "en" | "ar"): Listening {
  const { locale: page } = useI18n();
  const client = useQueryClient();
  const { muted, language } = useVoicePreferences();
  const locale = language ?? ((spokenIn ?? page) === "ar" ? "ar-EG" : "en");
  const [state, setState] = useState<ListenState>({ phase: "idle" });
  const active = useRef<AbortController | null>(null);
  // Whoever leaves does not go on hearing about it.
  useEffect(() => () => active.current?.abort(), []);

  async function run(about: SpeechSubject, trigger: Trigger) {
    speaking?.abort();
    const controller = new AbortController();
    speaking = active.current = controller;
    const { signal } = controller;
    /** Something newer has taken its place, or somebody has stopped it. */
    const show = (next: ListenState) => {
      if (active.current === controller && !signal.aborted) setState(next);
    };
    signal.addEventListener("abort", () => {
      if (active.current === controller) setState({ phase: "idle" });
    });
    show({ phase: "preparing" });
    try {
      show(await listen({ client, about, locale, trigger, signal, show }));
    } catch (error) {
      show({ phase: "silent", reason: reasonOf(error), locale });
      // The page itself finds out whether the session has ended.
      if (hasCode(error, "UNAUTHENTICATED")) void client.invalidateQueries(meQuery);
    }
  }

  return {
    state,
    isMuted: muted,
    start: (trigger = "click") => {
      if (!subject || voicePreferences().muted || isRecording) return;
      if (trigger === "automatic" && !voicePreferences().automatic) return;
      prepareSound();
      void run(subject, trigger);
    },
    stop: () => {
      active.current?.abort();
      setState({ phase: "idle" });
    },
  };
}

interface Run {
  client: QueryClient;
  about: SpeechSubject;
  locale: SpokenLocale;
  trigger: Trigger;
  signal: AbortSignal;
  show: (state: ListenState) => void;
}

/** Speaks, and answers what is left to see when that is over. */
async function listen({ client, about, locale, trigger, signal, show }: Run): Promise<ListenState> {
  const request = { subject: about, locale };
  const device = await deviceVoices();
  /** Those that may read something private. */
  const own = canKeepPrivate() ? voicesFor(locale, undefined, device) : [];
  const onDevice = trigger === "click" && own.length > 0;
  const [words, server] = await Promise.all([
    apiPost(
      "/api/speech/words",
      { ...request, ...(onDevice && { onDevice }) },
      SpeechWordsSchema,
      signal,
    ),
    // Without them, there can still be a voice on the device.
    client.fetchQuery(voicesQuery).catch(() => undefined),
  ]);
  if (words.kind === "silent") {
    const isPrivate = words.reason === "only_on_page" && about.kind !== "preview";
    const why = !isPrivate || onDevice ? null : own.length > 0 ? "press_listen" : "no_own_voice";
    return { phase: "silent", reason: why ?? words.reason, locale };
  }
  const chosen = voicePreferences().voices[locale];
  const voices = inOrder(words.onlyOnDevice ? own : voicesFor(locale, server, device), chosen);
  let reason: Silence = "no_voice";
  // One provider that does not answer is enough. After it, only a voice of the device is tried.
  for (const voice of new Set([voices[0], voices.find(({ where }) => where === "device")])) {
    if (!voice || signal.aborted) continue;
    const speaking = { words: words.text, locale, voice };
    try {
      if (voice.where === "device") {
        show({ phase: "speaking", ...speaking });
        await speakOnDevice(words.text, voice.voice, signal);
      } else {
        const audio = { ...request, voice: voice.id, trigger };
        const sound = await apiSound("/api/speech/audio", audio, SpeechSilenceSchema, signal);
        if (!(sound instanceof ArrayBuffer)) {
          reason = sound.reason;
          continue;
        }
        show({ phase: "speaking", ...speaking });
        await playSound(sound, signal);
      }
      return { phase: "said", ...speaking };
    } catch (error) {
      // If the data or the session is the reason, no other voice may read it either.
      if (hasCode(error, "UNAUTHENTICATED", "FORBIDDEN", "NOT_FOUND", "STALE_VERSION")) throw error;
      reason = reasonOf(error);
    }
  }
  return { phase: "silent", reason, locale };
}

function reasonOf(error: unknown): Silence {
  if (hasCode(error, "STALE_VERSION", "NOT_FOUND")) return "changed";
  if (hasCode(error, "RATE_LIMITED")) return "limited";
  return error instanceof ApiError || error instanceof TypeError ? "unavailable" : "failed";
}
