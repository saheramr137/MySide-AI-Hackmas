import type { SpokenInput, SpokenLocale } from "@myside/contracts";
import { useSyncExternalStore } from "react";

/** How a person wants to hear MySide. It depends on the device: whoever wants silence at work may not want it at home. */
export interface VoicePreferences {
  /** No sound at all, also not after a click. */
  muted: boolean;
  /** Speak without a click. Only if the person has switched it on. */
  automatic: boolean;
  /** Null: the language of the page. */
  language: SpokenLocale | null;
  /** What the person speaks into the microphone. Null until they have said. */
  speaks: SpokenInput | null;
  /** The voice for each language, as `Voice.id`. Without one, the best is taken. */
  voices: Partial<Record<SpokenLocale, string>>;
}

const STORAGE_KEY = "myside-voice";
export const SPOKEN: readonly SpokenLocale[] = ["en", "ar-EG"];
export const INPUTS: readonly SpokenInput[] = ["ar-EG", "en", "mixed"];
const DEFAULTS: VoicePreferences = {
  ...{ muted: false, automatic: false, language: null, speaks: null, voices: {} },
};

/** Somebody can have changed what is stored, so only what has a meaning is taken. */
function read(text: string | null): VoicePreferences {
  let stored: Partial<Record<keyof VoicePreferences, unknown>>;
  try {
    stored = (JSON.parse(text ?? "null") ?? {}) as typeof stored;
  } catch {
    return DEFAULTS;
  }
  const voices = (stored.voices ?? {}) as Record<string, unknown>;
  return {
    muted: stored.muted === true,
    automatic: stored.automatic === true,
    language: SPOKEN.find((one) => one === stored.language) ?? null,
    speaks: INPUTS.find((one) => one === stored.speaks) ?? null,
    voices: Object.fromEntries(
      SPOKEN.filter((one) => typeof voices[one] === "string").map((one) => [one, voices[one]]),
    ),
  };
}

let current: VoicePreferences | null = null;
const listeners = new Set<() => void>();

export function voicePreferences(): VoicePreferences {
  if (current) return current;
  try {
    current = read(localStorage.getItem(STORAGE_KEY));
  } catch {
    current = DEFAULTS;
  }
  return current;
}

export function changeVoice(change: Partial<VoicePreferences>): void {
  current = { ...voicePreferences(), ...change };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Storage can be unavailable; the choice then lasts until reload.
  }
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void) {
  // Another tab of the same person.
  const onStorage = ({ key }: StorageEvent) => {
    if (key !== STORAGE_KEY && key !== null) return;
    current = null;
    onChange();
  };
  listeners.add(onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export const useVoicePreferences = () => useSyncExternalStore(subscribe, voicePreferences);
