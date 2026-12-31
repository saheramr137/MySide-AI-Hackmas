import type { SpeechSubject } from "@myside/contracts";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { ListenButton, Spoken } from "@/features/speech/listen";
import { changeVoice, voicePreferences } from "@/features/speech/preferences";
import { useListen } from "@/features/speech/use-listen";
import { deviceVoices, inOrder, voicesFor } from "@/features/speech/voices";
import { I18nProvider } from "@/i18n/i18n";
import { createQueryClient } from "@/lib/queries";

/* Who reads an answer aloud, when, and what happens if nobody can. The voices are made up here. */

const voice = (name: string, lang: string, localService = true) =>
  ({ name, lang, localService, voiceURI: name, default: false }) as SpeechSynthesisVoice;
const zira = voice("Microsoft Zira - English (United States)", "en-US");
const george = voice("Microsoft George", "en-GB");
const hoda = voice("Microsoft Hoda - Arabic (Egypt)", "ar-EG");
const naayf = voice("Microsoft Naayf", "ar-SA");
const online = voice("Google US English", "en-US", false);
const server = {
  en: [{ id: "aura-2-athena-en", name: "Athena", provider: "deepgram" as const }],
  "ar-EG": [],
};
const subject: SpeechSubject = { kind: "answer", conversationId: "c1", answerId: "a1" };
const WORDS = "Alexandria has the highest number of records, at 4.";

/** What the device was given to say. Each goes on until it is stopped or `finish` is called. */
let said: { voice: string; text: string; finish: () => void }[];
function installVoices(...voices: SpeechSynthesisVoice[]) {
  said = [];
  let speaking: { onerror: (event: { error: string }) => void } | null = null;
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      constructor(readonly text: string) {}
    },
  );
  vi.stubGlobal("speechSynthesis", {
    getVoices: () => voices,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    cancel: () => {
      speaking?.onerror({ error: "canceled" });
      speaking = null;
    },
    speak: (one: {
      text: string;
      voice: SpeechSynthesisVoice;
      onend: () => void;
      onerror: () => void;
    }) => {
      speaking = one;
      said.push({ voice: one.voice.name, text: one.text, finish: () => act(() => one.onend()) });
    },
  });
}

type Reply = () => Response | Promise<Response>;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
const refusal = (status: number, code: string) => () =>
  json(status, { error: { code, message: "Refused" } });
function serve(replies: Partial<Record<"voices" | "words" | "audio", Reply>> = {}) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    const name = path.replace("/api/speech/", "") as keyof typeof replies;
    asked.push(name);
    expect((init?.body as string | undefined) ?? "").not.toContain("Alexandria");
    const reply = {
      voices: () => json(200, { en: [], "ar-EG": [] }),
      words: () => json(200, { kind: "words", locale: "en", text: WORDS }),
      audio: () => json(200, { kind: "silent", reason: "unavailable" }),
      ...replies,
    }[name];
    return Promise.resolve(reply());
  });
  return asked;
}

function Listen({ name = "Listen", trigger }: { name?: string; trigger?: "automatic" }) {
  const listening = useListen(subject);
  return (
    <section aria-label={name}>
      <ListenButton listening={listening} />
      {trigger && <button onClick={() => listening.start(trigger)}>A new answer</button>}
      <Spoken listening={listening} />
    </section>
  );
}
const show = (children = <Listen />) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <I18nProvider>{children}</I18nProvider>
    </QueryClientProvider>,
  );
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  document.documentElement.lang = "en";
  localStorage.clear();
  changeVoice({ muted: false, automatic: false, language: null, voices: {} });
});

test("only voices that work on the device count, and those of the same country come first", async () => {
  installVoices(online, george, zira, naayf, hoda);
  const device = await deviceVoices();
  expect(device).not.toContain(online);
  const names = (locale: "en" | "ar-EG") => voicesFor(locale, server, device).map((v) => v.name);
  expect(names("en")).toEqual(["Athena", "Microsoft George", "Microsoft Zira"]);
  expect(names("ar-EG")).toEqual(["Microsoft Hoda", "Microsoft Naayf"]);
});

test("whoever chose a voice of the device is never sent to a provider", () => {
  const voices = voicesFor("en", server, [zira, george]);
  const names = (chosen?: string) => inOrder(voices, chosen).map(({ name }) => name);
  expect(names()).toEqual(["Athena", "Microsoft Zira", "Microsoft George"]);
  expect(names("aura-2-athena-en")[0]).toBe("Athena");
  expect(names("device:Microsoft George")).toEqual(["Microsoft George", "Microsoft Zira"]);
  // Also if it is not installed any more.
  expect(names("device:Gone")).toEqual(["Microsoft Zira", "Microsoft George"]);
});

test("what is stored on the device is checked, and nothing speaks on its own by default", async () => {
  localStorage.setItem(
    "myside-voice",
    JSON.stringify({ muted: "yes", automatic: 1, language: "fr", voices: { en: 7, fr: "x" } }),
  );
  act(() => void window.dispatchEvent(new StorageEvent("storage", { key: "myside-voice" })));
  vi.resetModules();
  const fresh = await import("@/features/speech/preferences");
  const none = { muted: false, automatic: false, language: null, voices: {} };
  expect(fresh.voicePreferences()).toEqual(none);
});

test("if the provider does not answer, the device reads, and the page says whose voice it is", async () => {
  installVoices(zira);
  const asked = serve({ voices: () => json(200, server) });
  show();
  press("Listen");
  expect(await screen.findByText("Microsoft Zira, a voice of this device")).toBeTruthy();
  expect(asked.filter((name) => name === "audio")).toHaveLength(1);
  expect(said.map(({ text }) => text)).toEqual([WORDS]);
  expect(screen.getByText(WORDS)).toBeTruthy();
  said[0]?.finish();
  expect(await screen.findByText("What MySide said")).toBeTruthy();
  press("Close");
  expect(screen.queryByText(WORDS)).toBeNull();
});

test("without any voice for the language, the page says so and keeps the text", async () => {
  installVoices(hoda);
  serve();
  show();
  press("Listen");
  expect(await screen.findByText(/There is no English voice here/)).toBeTruthy();
  expect(said).toEqual([]);
});

test.each<[string, Reply, RegExp]>([
  [
    "private",
    () => json(200, { kind: "silent", reason: "only_on_page" }),
    /can hold something private/,
  ],
  ["changed", refusal(409, "STALE_VERSION"), /has changed since/],
  ["gone", refusal(404, "NOT_FOUND"), /has changed since/],
])("nobody reads what is %s", async (_what, words, message) => {
  installVoices(zira);
  const asked = serve({ words, voices: () => json(200, server) });
  show();
  press("Listen");
  expect(await screen.findByText(message)).toBeTruthy();
  expect(asked).not.toContain("audio");
  expect(said).toEqual([]);
});

test("access that ends while a provider is asked silences the device as well", async () => {
  installVoices(zira);
  serve({ voices: () => json(200, server), audio: refusal(409, "STALE_VERSION") });
  show();
  press("Listen");
  expect(await screen.findByText(/has changed since/)).toBeTruthy();
  expect(said).toEqual([]);
});

test("a new answer is read only if that is switched on, and never while the sound is off", async () => {
  installVoices(zira);
  const asked = serve();
  show(<Listen trigger="automatic" />);
  press("A new answer");
  act(() => changeVoice({ automatic: true, muted: true }));
  press("A new answer");
  expect(asked).toEqual([]);
  // The first press only brings the sound back.
  fireEvent.click(screen.getByRole("button", { name: /^Muted/ }));
  expect(voicePreferences().muted).toBe(false);
  expect(asked).toEqual([]);
  press("A new answer");
  await waitFor(() => expect(said).toHaveLength(1));
});

test("only one thing speaks at a time, and leaving the page ends it", async () => {
  installVoices(zira);
  serve();
  const page = show(
    <>
      <Listen name="One" />
      <Listen name="Two" />
    </>,
  );
  const [one, two] = screen.getAllByRole("button", { name: "Listen" });
  if (one) fireEvent.click(one);
  await screen.findByText("Speaking");
  if (two) fireEvent.click(two);
  await waitFor(() => expect(said).toHaveLength(2));
  expect(screen.getByRole("region", { name: "One" }).textContent).toBe("Listen");
  expect(screen.getByRole("region", { name: "Two" }).textContent).toContain(WORDS);
  const cancel = vi.spyOn(speechSynthesis, "cancel");
  page.unmount();
  expect(cancel).toHaveBeenCalled();
});
