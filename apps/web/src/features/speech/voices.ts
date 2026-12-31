import { SpeechVoicesSchema, type SpeechVoices, type SpokenLocale } from "@myside/contracts";
import { queryOptions } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";

/** Those that this server may ask for sound. */
export const voicesQuery = queryOptions({
  queryKey: ["speech-voices"],
  queryFn: ({ signal }) => apiRequest("/api/speech/voices", SpeechVoicesSchema, { signal }),
  staleTime: Infinity,
});

export type Voice =
  | { where: "server"; id: string; name: string; provider: "deepgram" | "gemini" }
  /** Installed on the person's device. Nothing leaves it. */
  | { where: "device"; id: string; name: string; voice: SpeechSynthesisVoice };

const DEVICE = "device:";

/** "Microsoft Zira - English (United States)" is "Microsoft Zira". */
const shortName = (name: string) => name.split(/ - | \(/, 1)[0]?.trim() || name;

/**
 * The voices of the device itself. A browser also lists some that send the text to its maker, and those are left out: only what says
 * that it works on the device is taken.
 */
function installed(): SpeechSynthesisVoice[] {
  if (typeof speechSynthesis === "undefined") return [];
  return speechSynthesis.getVoices().filter(({ localService }) => localService);
}

/** Browsers find their voices only after the first question for them. */
const LOOKING_MS = 1500;
export async function deviceVoices(): Promise<SpeechSynthesisVoice[]> {
  const found = installed();
  if (found.length > 0 || typeof speechSynthesis === "undefined") return found;
  await new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      speechSynthesis.removeEventListener("voiceschanged", done);
      resolve();
    };
    const timer = setTimeout(done, LOOKING_MS);
    speechSynthesis.addEventListener("voiceschanged", done);
  });
  return installed();
}

/** Null while the browser is still looking. */
export function useDeviceVoices(): SpeechSynthesisVoice[] | null {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[] | null>(null);
  useEffect(() => {
    let isHere = true;
    void deviceVoices().then((found) => {
      if (isHere) setVoices(found);
    });
    return () => {
      isHere = false;
    };
  }, []);
  return voices;
}

/** Those for one language, the best first: the server's own, and then those of the same country. */
export function voicesFor(
  locale: SpokenLocale,
  server: SpeechVoices | undefined,
  device: readonly SpeechSynthesisVoice[],
): Voice[] {
  const [language] = locale.split("-", 1);
  const tag = (voice: SpeechSynthesisVoice) => voice.lang.replace("_", "-").toLowerCase();
  const isCloser = (voice: SpeechSynthesisVoice) => tag(voice) === locale.toLowerCase();
  const own = device
    .filter((voice) => tag(voice).split("-", 1)[0] === language)
    .toSorted((a, b) => Number(isCloser(b)) - Number(isCloser(a)));
  return [
    ...(server?.[locale] ?? []).map((voice) => ({ where: "server" as const, ...voice })),
    ...own.map((voice) => ({
      ...{ where: "device" as const, id: DEVICE + voice.voiceURI, name: shortName(voice.name) },
      voice,
    })),
  ];
}

/**
 * Which voices to try, one after the other. Whoever has chosen one of the device gets no other kind, because their words would then
 * leave it; the other way round, the device can step in.
 */
export function inOrder(voices: readonly Voice[], chosen: string | undefined): Voice[] {
  const wanted = chosen?.startsWith(DEVICE)
    ? voices.filter(({ where }) => where === "device")
    : voices;
  return wanted.toSorted((a, b) => Number(b.id === chosen) - Number(a.id === chosen));
}
