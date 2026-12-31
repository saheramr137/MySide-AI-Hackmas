/*
 * Making something heard. Each function ends when the sound has ended or `signal` is aborted, and throws only if there was no sound.
 */

let context: AudioContext | null = null;

/** Browsers allow sound only after somebody has pressed something, so this is called right then. */
export function prepareSound(): void {
  if (typeof AudioContext === "undefined") return;
  context ??= new AudioContext();
  if (context.state === "suspended") void context.resume();
}

/** Sound from the server. It is played from memory, and nothing keeps it. */
export async function playSound(sound: ArrayBuffer, signal: AbortSignal): Promise<void> {
  prepareSound();
  if (!context) throw new Error("This browser cannot play sound");
  const buffer = await context.decodeAudioData(sound);
  if (signal.aborted) return;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  await new Promise<void>((resolve) => {
    source.addEventListener("ended", () => resolve(), { once: true });
    signal.addEventListener("abort", () => source.stop(), { once: true });
    source.start();
  });
  source.disconnect();
}

/** A voice of the device. The caller has made sure that it is one: see `deviceVoices`. */
export async function speakOnDevice(
  text: string,
  voice: SpeechSynthesisVoice,
  signal: AbortSignal,
): Promise<void> {
  // Something can still be in line there, also from before.
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  await new Promise<void>((resolve, reject) => {
    utterance.onend = () => resolve();
    utterance.onerror = ({ error }) => {
      if (signal.aborted || error === "canceled" || error === "interrupted") resolve();
      else reject(new Error("The voice of the device failed"));
    };
    signal.addEventListener(
      "abort",
      () => {
        speechSynthesis.cancel();
        resolve();
      },
      { once: true },
    );
    speechSynthesis.speak(utterance);
  });
}
