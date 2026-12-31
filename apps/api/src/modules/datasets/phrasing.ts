import { isContact } from "./disclosure.js";
import type { Plan } from "./plan.js";
import type { DateBucket } from "./profile.js";
import type { Ambiguity } from "./read.js";

/*
 * Words for what the code itself suggests or asks, in English and Egyptian Arabic. They hold names of columns and never a
 * value from the table. A name is quoted and never explained, because nobody has said what it means.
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

/** A question that the code asks, with answers that the person can send as they are. */
export interface Asking {
  question: string;
  choices: readonly string[];
}
type Language = keyof Phrase;

/** Offered first if the symbol can mean them. Any other code can be written as the answer. */
const COMMON_CURRENCIES = ["USD", "EUR", "GBP", "EGP", "CAD", "AUD"];

/** Asks how to read a column. The day in it is the same for every table, and never one of its values. */
export function askReading(
  name: string,
  { kind, options }: Pick<Ambiguity, "kind" | "options">,
  language: Language,
): Asking | null {
  if (!isNameable(name)) return null;
  const isEnglish = language === "en";
  switch (kind) {
    case "date_order":
      return isEnglish
        ? {
            question: `How are the days in ${en(name)} written? 03/04/2026 can be 3 April, with the day first, or 4 March, with the month first.`,
            choices: ["Day first", "Month first"],
          }
        : {
            question: `الأيام في ${ar(name)} مكتوبة إزاي؟ 03/04/2026 ممكن تبقى 3 أبريل، يعني اليوم الأول، أو 4 مارس، يعني الشهر الأول.`,
            choices: ["اليوم الأول", "الشهر الأول"],
          };
    case "currency_symbol": {
      const common = COMMON_CURRENCIES.filter((code) => options.includes(code));
      return {
        question: isEnglish ? `Which currency is ${en(name)} in?` : `${ar(name)} بأنهي عملة؟`,
        choices: [...new Set([...common, ...options])].slice(0, 4),
      };
    }
    case "quantity_or_identifier":
      return isEnglish
        ? {
            question: `Are the numbers in ${en(name)} quantities to calculate with, or codes that only name something?`,
            choices: ["Quantities", "Codes"],
          }
        : {
            question: `الأرقام في ${ar(name)} كميات نحسب بيها، ولا أكواد بتسمّي حاجة وبس؟`,
            choices: ["كميات", "أكواد"],
          };
    default:
      return null;
  }
}

type NumberFilter = Exclude<Plan["where"][number], { op: "is_missing" | "is_present" }>;

/** 5000000 as 5,000,000. */
const digits = (value: unknown) =>
  String(value).replace(/^-?\d+/, (whole) => whole.replace(/\B(?=(?:\d{3})+$)/g, ","));

function condition(filter: NumberFilter): Phrase {
  const unit = "currency" in filter && filter.currency ? ` ${filter.currency}` : "";
  if ("from" in filter) {
    const [from, to] = [digits(filter.from), `${digits(filter.to)}${unit}`];
    return { en: `between ${from} and ${to}`, ar: `بين ${from} و${to}` };
  }
  if ("values" in filter) {
    const list = filter.values.map(digits);
    return { en: `one of ${list.join(", ")}${unit}`, ar: `واحد من ${list.join("، ")}${unit}` };
  }
  const value = `${digits(filter.value)}${unit}`;
  const phrases: Partial<Record<NumberFilter["op"], Phrase>> = {
    not_equals: { en: `anything but ${value}`, ar: `أي رقم غير ${value}` },
    less_than: { en: `less than ${value}`, ar: `أقل من ${value}` },
    at_most: { en: `at most ${value}`, ar: `${value} على الأكتر` },
    more_than: { en: `more than ${value}`, ar: `أكتر من ${value}` },
    at_least: { en: `at least ${value}`, ar: `${value} على الأقل` },
  };
  return phrases[filter.op] ?? { en: value, ar: value };
}

/** Asks whether a condition is meant that has a number nobody said. Only the first answer has the number in it. */
export function askNumber(
  filter: Plan["where"][number],
  language: Language,
  isElsewhere = false,
): Asking | null {
  if (filter.op === "is_missing" || filter.op === "is_present") return null;
  if (!isNameable(filter.field)) return null;
  const said = condition(filter);
  return language === "en"
    ? {
        question: `Should I use only records where ${en(filter.field)} is ${said.en}?${isElsewhere ? "" : " You did not say this number."}`,
        choices: [`Yes, ${said.en}`, "No, leave that out"],
      }
    : {
        question: `آخد بس السجلات اللي ${ar(filter.field)} فيها ${said.ar}؟${isElsewhere ? "" : " الرقم ده ما اتقالش."}`,
        choices: [`أيوه، ${said.ar}`, "لأ، من غير الشرط ده"],
      };
}
