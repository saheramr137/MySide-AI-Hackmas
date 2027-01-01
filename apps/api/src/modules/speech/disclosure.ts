import type { SpokenLocale } from "./voices.js";

/** A finished text with what can be heard in it, by field. The summaries of dataset answers (#60) have this shape too. */
export interface Speech {
  /** The only part that may ever go to a provider. */
  text: string;
  locale: SpokenLocale;
  discloses: {
    /** At least one value of a record can be heard, or might be. */
    values: readonly string[];
    /** Only totals of several values can be heard. */
    totals: readonly string[];
    /** Only the name of the field can be heard. */
    names: readonly string[];
  };
}

/** What the server knows about the records behind a text. It never comes from the browser, a model or a file. */
export interface Clearance {
  /** "synthetic" only for records that the server made up itself. */
  records: "synthetic" | "real";
  /** Who may know each field. One that nobody has classified is private. */
  classes: Readonly<Record<string, string>>;
}

/** Longer texts are for the eye. */
const MAX_LENGTH = 1000;
/** Markup, directions for a voice such as "[whispering]", and characters that nobody can see. */
const NOT_SPOKEN = /[<>[\]{}\p{Cc}\p{Cf}\p{Co}\p{Cn}]/u;

/** Whether a voice can read this at all, also one on the person's own device: not too long, and without markup or directions. */
export const isReadable = (text: unknown): text is string =>
  typeof text === "string" &&
  text.trim() !== "" &&
  text.length <= MAX_LENGTH &&
  !NOT_SPOKEN.test(text);

/**
 * Whether a provider outside this server may get this text: only made-up records, and only public fields. Anything that cannot be
 * verified is a no. It answers with nothing else, because a reason could name a hidden field.
 */
export function maySendOut(speech: Speech, clearance: Clearance): boolean {
  const { text, discloses } = speech as Partial<Speech>;
  const { records, classes } = clearance as Partial<Clearance>;
  if (!isReadable(text) || records !== "synthetic" || !classes || !discloses) return false;
  const lists: unknown[] = [discloses.values, discloses.totals, discloses.names];
  return lists.every(
    (fields) =>
      Array.isArray(fields) &&
      fields.every(
        (field) =>
          typeof field === "string" && Object.hasOwn(classes, field) && classes[field] === "public",
      ),
  );
}
