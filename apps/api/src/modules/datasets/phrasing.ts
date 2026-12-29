import { isContact } from "./disclosure.js";
import type { DateBucket } from "./profile.js";

/*
 * Words for what the code itself suggests, in English and Egyptian Arabic. They hold names of columns and never a
 * value. A name is quoted and never explained, because nobody has said what it means.
 */

/** What a suggestion is about. */
export type Subject = { by?: string; every?: { bucket: DateBucket; field: string } } & (
  { about: "records" } | { about: "total" | "average" | "range" | "missing" | "top"; field: string }
);

export interface Phrase {
  en: string;
  ar: string;
}

const LONGEST_NAME = 60;

/**
 * Whether a name can stand in a sentence. Not if it could pretend to be something else, looks like somebody's contact
 * details, or has no letter: the first line of a file without names of columns holds values.
 */
export const isNameable = (name: string) =>
  name.length <= LONGEST_NAME &&
  /\p{L}/u.test(name) &&
  // Invisible letters and those that turn the direction. U+200C belongs to the spelling of some languages.
  !/[\p{Cc}\p{Co}\p{Cn}\p{Zl}\p{Zp}"“”«»]|(?!\u200c)\p{Cf}/u.test(name) &&
  !isContact(name);

/** Keeps a name of another direction in one piece. */
const isolated = (name: string) => `\u2068${name}\u2069`;
const en = (name: string) => `“${isolated(name)}”`;
const ar = (name: string) => `«${isolated(name)}»`;

const EVERY: Record<DateBucket, Phrase> = {
  day: { en: "day", ar: "يوم" },
  month: { en: "month", ar: "شهر" },
  quarter: { en: "quarter", ar: "ربع سنة" },
  year: { en: "year", ar: "سنة" },
};

function division({ by, every }: Subject): Phrase {
  if (every) {
    const { bucket, field } = every;
    return {
      en: ` for each ${EVERY[bucket].en}, by ${en(field)}`,
      ar: ` في كل ${EVERY[bucket].ar}، حسب ${ar(field)}`,
    };
  }
  return by === undefined
    ? { en: "", ar: "" }
    : { en: ` for each ${en(by)}`, ar: ` لكل ${ar(by)}` };
}

export function phrase(subject: Subject): { question: Phrase; title: Phrase } {
  const each = division(subject);
  const say = (question: Phrase, title: Phrase) => ({
    question: { en: `${question.en}${each.en}?`, ar: `${question.ar}${each.ar}؟` },
    title: { en: `${title.en}${each.en}`, ar: `${title.ar}${each.ar}` },
  });
  if (subject.about === "records") {
    return say(
      { en: "How many records are there", ar: "فيه كام سجل" },
      each.en === ""
        ? { en: "Records you can see", ar: "السجلات اللي تقدر تشوفها" }
        : { en: "Records", ar: "السجلات" },
    );
  }
  const [inEn, inAr] = [en(subject.field), ar(subject.field)];
  switch (subject.about) {
    case "total":
      return say(
        { en: `What is the total ${inEn}`, ar: `إجمالي ${inAr} كام` },
        { en: `Total ${inEn}`, ar: `إجمالي ${inAr}` },
      );
    case "average":
      return say(
        { en: `What is the average ${inEn}`, ar: `متوسط ${inAr} كام` },
        { en: `Average ${inEn}`, ar: `متوسط ${inAr}` },
      );
    case "range":
      return say(
        { en: `What are the lowest and highest ${inEn}`, ar: `إيه أقل وأعلى ${inAr}` },
        { en: `Lowest and highest ${inEn}`, ar: `أقل وأعلى ${inAr}` },
      );
    case "missing":
      return say(
        { en: `How many records have no ${inEn}`, ar: `فيه كام سجل من غير ${inAr}` },
        { en: `Records without ${inEn}`, ar: `سجلات من غير ${inAr}` },
      );
    case "top":
      return say(
        { en: `Which records have the highest ${inEn}`, ar: `إيه السجلات اللي فيها أعلى ${inAr}` },
        { en: `Records with the highest ${inEn}`, ar: `السجلات اللي فيها أعلى ${inAr}` },
      );
  }
}
