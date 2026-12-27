/** Kinds of recording that browsers make, and how each begins. */
const FORMATS: Record<string, (audio: Buffer) => boolean> = {
  "audio/webm": (audio) => audio.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])),
  "audio/ogg": (audio) => audio.subarray(0, 4).toString("latin1") === "OggS",
  "audio/mp4": (audio) => audio.subarray(4, 8).toString("latin1") === "ftyp",
};

/** A recorder adds the codec, as in "audio/webm;codecs=opus". Null for anything unsupported. */
export function recordingType(contentType = ""): string | null {
  const type = contentType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  return Object.hasOwn(FORMATS, type) ? type : null;
}

/** False for an empty file, and for one that is not what it says it is. */
export const looksLike = (type: string, audio: Buffer): boolean => FORMATS[type]?.(audio) ?? false;

/**
 * Turns speech in English or Arabic into text, which is empty if nothing was said. Throws an `HttpError`
 * if it cannot. Neither the recording nor the text may be stored or logged.
 */
export type Transcriber = (
  recording: { audio: Buffer; type: string },
  signal: AbortSignal,
) => Promise<string>;
