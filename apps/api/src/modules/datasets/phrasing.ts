import { periodWords } from "../speech/wording.js";
import { isContact } from "./disclosure.js";
import type { OtherCurrency, UnsaidPeriod } from "./grounding.js";
import type { Level } from "./levels.js";
import type { Measure, Plan } from "./plan.js";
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
  /** What the model may not see in it. */
  hidden?: readonly string[];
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

const YES_NO = {
  en: { yes: "Yes", no: "No, leave that out" },
  ar: { yes: "أيوه", no: "لأ، من غير الشرط ده" },
} as const;
const list = (parts: readonly string[], comma: string, last: string) =>
  parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(comma)}${last}${parts.at(-1)}`;

/** Asks whether a condition on a category or a text is meant that nobody has stated. Its values are the model's own. */
export function askCondition(filter: Plan["where"][number], language: Language): Asking | null {
  if (filter.op === "is_missing" || filter.op === "is_present" || filter.op === "between")
    return null;
  const values = ("values" in filter ? filter.values : [filter.value]).map(String);
  if (!isNameable(filter.field) || !values.every(isNameable) || values.length > 5) return null;
  const isWithout = filter.op === "not_equals";
  const { yes, no } = YES_NO[language];
  const question =
    language === "en"
      ? `Should I ${isWithout ? "leave out" : "use only"} records where ${en(filter.field)} ${filter.op === "contains" ? "contains" : values.length > 1 ? "is one of" : "is"} ${values.map(en).join(", ")}? You did not say that.`
      : `${isWithout ? "أشيل" : "آخد بس"} السجلات اللي ${ar(filter.field)} فيها ${values.length > 1 ? "واحد من دول: " : ""}${values.map(ar).join("، ")}؟ إنت ما قلتش كده.`;
  return { question, choices: [yes, no] };
}

/** Asks whether a period is meant that nobody has stated. */
export function askPeriod(
  { field, from, to, isCompared }: UnsaidPeriod,
  language: Language,
): Asking | null {
  if (!isNameable(field)) return null;
  if (isCompared) {
    return language === "en"
      ? {
          question: "Which two periods should I compare?",
          choices: ["This month and last month", "This year and last year"],
        }
      : {
          question: "أقارن بين أنهي فترتين؟",
          choices: ["الشهر ده والشهر اللي فات", "السنة دي والسنة اللي فاتت"],
        };
  }
  const { yes, no } = YES_NO[language];
  const locale = language === "en" ? "en" : "ar-EG";
  const day = (one: string) => periodWords({ from: one, to: one }, locale);
  if (language === "en") {
    const when =
      from && to
        ? `in ${periodWords({ from, to }, locale)}`
        : from
          ? `from ${day(from)} on`
          : to
            ? `up to ${day(to)}`
            : null;
    return when === null
      ? null
      : {
          question: `Should I use only records where ${en(field)} is ${when}? You did not say that.`,
          choices: [yes, no],
        };
  }
  const when =
    from && to
      ? `في ${periodWords({ from, to }, locale)}`
      : from
        ? `من أول ${day(from)}`
        : to
          ? `لحد ${day(to)}`
          : null;
  return when === null
    ? null
    : {
        question: `آخد بس السجلات اللي ${ar(field)} فيها ${when}؟ إنت ما قلتش كده.`,
        choices: [yes, no],
      };
}

/** Asks which of the currencies of a column is meant. */
export function askCurrency(
  name: string,
  currencies: readonly (string | null)[],
  language: Language,
): Asking | null {
  const codes = currencies.filter((code) => code !== null);
  if (!isNameable(name) || codes.length < 2) return null;
  return {
    question:
      language === "en"
        ? `${en(name)} has amounts in several currencies. Which one do you mean?`
        : `${ar(name)} فيه مبالغ بأكتر من عملة. تقصد أنهي واحدة؟`,
    choices: codes.slice(0, 4),
  };
}

/** Says that amounts are not in the currency that somebody asks for, and offers them as they are. */
export function askOtherCurrency(
  { field, has, wants }: OtherCurrency,
  language: Language,
): Asking | null {
  if (!isNameable(field)) return null;
  const codes = has.slice(0, 3);
  return language === "en"
    ? {
        question: `${en(field)} is in ${list(codes, ", ", " and ")}, not in ${wants}, and I can't convert currencies. Should I show it in ${list(codes, ", ", " and ")}?`,
        choices: [`Yes, in ${codes.join(", ")}`, "No, never mind"],
      }
    : {
        question: `${ar(field)} بالـ ${list(codes, "، ", " و")} مش بالـ ${wants}، وأنا مابحوّلش عملات. أعرضه بالـ ${list(codes, "، ", " و")}؟`,
        choices: [`أيوه، بالـ ${codes.join("، ")}`, "لأ، خلاص"],
      };
}

/** Says that the values of a column are for one unit each, and asks what is wanted in place of their sum. */
export function askSum(
  name: string,
  { whole, count }: { whole: string | null; count?: string },
  language: Language,
): Asking | null {
  if (!isNameable(name)) return null;
  const isWhole = whole !== null && isNameable(whole);
  const divided = isWhole && count !== undefined && isNameable(count);
  return language === "en"
    ? {
        question: `Each value of ${en(name)} is for one unit, so adding them up gives no real total. What would you like to see?`,
        choices: [
          ...(isWhole ? [`The total of ${isolated(whole)}`] : []),
          `The average ${isolated(name)}`,
          ...(divided ? [`${isolated(whole)} divided by ${isolated(count)}`] : []),
          "Add them up anyway",
        ],
      }
    : {
        question: `كل قيمة في ${ar(name)} لوحدة واحدة، فجمعهم مش هيطلع إجمالي حقيقي. تحب تشوف إيه؟`,
        choices: [
          ...(isWhole ? [`إجمالي ${isolated(whole)}`] : []),
          `متوسط ${isolated(name)}`,
          ...(divided ? [`${isolated(whole)} على ${isolated(count)}`] : []),
          "اجمعهم برضه",
        ],
      };
}

/**
 * Says that the values of a column are how much there was at one moment, and asks what is wanted in place of their sum. `last` is the
 * last period that has some, such as "2026-12".
 */
export function askLevel(
  name: string,
  { every }: Level,
  last: string | null,
  isLastShared: boolean,
  language: Language,
): Asking | null {
  if (!isNameable(name)) return null;
  const [it, add] = [isolated(name), language === "en" ? "Add them up anyway" : "اجمعهم برضه"];
  const choices =
    language === "en"
      ? every
        ? [
            ...(last ? [`The total of ${it} in ${last}`] : []),
            `The total of ${it} for each ${EVERY[every].en}`,
            `The average ${it}`,
          ]
        : [`The latest ${it}`, `The average ${it}`, `The lowest and highest ${it}`]
      : every
        ? [
            ...(last ? [`إجمالي ${it} في ${last}`] : []),
            `إجمالي ${it} في كل ${EVERY[every].ar}`,
            `متوسط ${it}`,
          ]
        : [`آخر ${it}`, `متوسط ${it}`, `أقل وأعلى ${it}`];
  return {
    question:
      language === "en"
        ? `Each value of ${en(name)} is how much there was at one moment, so adding up several moments gives no real total. What would you like to see?`
        : `كل قيمة في ${ar(name)} بتقول كان فيه كام في لحظة معيّنة، فجمع كذا لحظة مش هيطلع إجمالي حقيقي. تحب تشوف إيه؟`,
    choices: [...choices, add],
    ...(last && every && !isLastShared && { hidden: [last] }),
  };
}

/** Asks what "that amount" or "that month" is, where no answer stands before it. */
export function askReference(period: { from: string; to: string }, language: Language): Asking {
  return language === "en"
    ? {
        question:
          "I have no earlier answer that this could be about. Which dates should I look at?",
        choices: [periodWords(period, "en"), "All dates"],
      }
    : {
        question: "مفيش إجابة قبل كده ممكن تكون تقصدها. أبص على أنهي تواريخ؟",
        choices: [periodWords(period, "ar-EG"), "كل التواريخ"],
      };
}

/** Says that the person has named another column than the one that would be calculated with, and offers both. */
export function askOther(
  name: string,
  instead: readonly Measure[],
  language: Language,
): Asking | null {
  const used = instead.flatMap((measure) =>
    measure.op === "ratio" || measure.op === "share"
      ? (measure.of.field ?? [])
      : (measure.field ?? []),
  );
  if (![name, ...used].every(isNameable)) return null;
  const others = [...new Set(used)];
  const choices = instead.flatMap((measure) => {
    if (measure.op === "ratio") {
      const [of, per] = [measure.of.field, measure.per.field];
      if (of === undefined || per === undefined || !isNameable(per)) return [];
      const [one, other] = [isolated(of), isolated(per)];
      return [language === "en" ? `${one} divided by ${other}` : `${one} على ${other}`];
    }
    if (measure.op !== "sum" || measure.field === undefined) return [];
    const it = isolated(measure.field);
    return [language === "en" ? `The total of ${it}` : `إجمالي ${it}`];
  });
  const it = isolated(name);
  return language === "en"
    ? {
        question: `You asked about ${en(name)}, and ${list(others.map(en), ", ", " and ")} ${others.length > 1 ? "are" : "is"} something else. What would you like to see?`,
        choices: [`The average ${it}`, `The lowest and highest ${it}`, ...choices].slice(0, 4),
      }
    : {
        question: `إنت سألت عن ${ar(name)}، و${list(others.map(ar), "، ", " و")} حاجة تانية. تحب تشوف إيه؟`,
        choices: [`متوسط ${it}`, `أقل وأعلى ${it}`, ...choices].slice(0, 4),
      };
}

/** Asks by what an answer is to be divided, with the columns that there are. `said` are the person's own words, if they have some. */
export function askDivision(
  said: string | null,
  fields: readonly string[],
  language: Language,
): Asking | null {
  const choices = fields.filter(isNameable).slice(0, MAX_DIVISIONS);
  if (choices.length === 0) return null;
  const word = said !== null && isNameable(said) ? said : null;
  return language === "en"
    ? {
        question: `${word ? `I'm not sure what ${en(word)} means here. ` : ""}What should I split the result by?`,
        choices: choices.map((name) => `By ${isolated(name)}`),
      }
    : {
        question: `${word ? `مش متأكد تقصد إيه بـ ${ar(word)}. ` : ""}تحب أقسّم النتيجة حسب إيه؟`,
        choices: choices.map((name) => `حسب ${isolated(name)}`),
      };
}
/** One more than elsewhere, because the right one has to be among them. */
const MAX_DIVISIONS = 5;

/** "Best" can mean many things. The person says which, and the names of the columns are what there is to choose from. */
export function askMerit(isWorst: boolean, fields: readonly string[], language: Language): Asking {
  const choices = fields.filter(isNameable).slice(0, 4);
  return language === "en"
    ? {
        question: `${isWorst ? "Worst" : "Best"} by what? Nothing in this data says what counts as ${isWorst ? "bad" : "good"}, so I need you to choose.`,
        choices: choices.map((name) => `By ${isolated(name)}`),
      }
    : {
        question: `${isWorst ? "الأسوأ" : "الأحسن"} من ناحية إيه؟ البيانات مش بتقول إيه اللي يعتبر ${isWorst ? "وحش" : "كويس"}، فمحتاجك تختار.`,
        choices: choices.map((name) => `حسب ${isolated(name)}`),
      };
}

/** Somebody points at a line that the answer does not have. */
export const askLine = (line: number, language: Language): Asking => ({
  question:
    language === "en"
      ? `There is no line ${line} in the answer you see. Which one do you mean?`
      : `مفيش سطر رقم ${line} في الإجابة اللي قدامك. تقصد أنهي واحد؟`,
  choices: [],
});
