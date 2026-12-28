import { toDecimal, toText } from "./decimal.js";
import { fieldsOf, type Measure } from "./plan.js";
import type { DatasetProfile } from "./profile.js";
import { keyOf } from "./read.js";

/*
 * What the person's own words settle. It only decides whether the model has to think again, never what is calculated.
 */

/** Lets Arabic words match however their first letter and their marks are written. */
const plain = (text: string) =>
  keyOf(text)
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u064B-\u0652]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه");

/** Without "one" and its Arabic words, because they rarely mean a number: "which one". */
const NUMBER_WORDS: Readonly<Record<string, number>> = Object.fromEntries(
  (
    [
      [2, "two اتنين اثنين اثنان etnen itnein"],
      [3, "three تلاتة تلات ثلاثة ثلاث talata talat"],
      [4, "four اربعة اربع arba3a arba3"],
      [5, "five خمسة خمس khamsa khamas 5amsa 5amas"],
      [6, "six ستة ست setta sitta"],
      [7, "seven سبعة سبع sab3a saba3"],
      [8, "eight تمانية تمن ثمانية ثماني tamanya taman"],
      [9, "nine تسعة تسع tes3a tesa3"],
      [10, "ten عشرة عشر 3ashara 3ashar"],
      [20, "twenty عشرين 3eshreen"],
      [30, "thirty تلاتين ثلاثين talateen"],
      [40, "forty اربعين arbe3een"],
      [50, "fifty خمسين khamseen 5amseen"],
      [100, "hundred مية ميه مئة مائة meya"],
    ] as const
  ).flatMap(([value, words]) => words.split(" ").map((word) => [plain(word), value])),
);

/** "5 million" and "a million". The short forms count only right after the digits. */
const MULTIPLIERS: Readonly<Record<string, number>> = {
  ...toEach("thousand الف الاف alf", 1_000),
  ...toEach("million millions مليون ملايين melyon milyon", 1_000_000),
  ...toEach("billion billions مليار مليارات melyar", 1_000_000_000),
};
const SHORT_MULTIPLIERS: Readonly<Record<string, number>> = { k: 1_000, m: 1_000_000 };

function toEach(words: string, value: number): Record<string, number> {
  return Object.fromEntries(words.split(" ").map((word) => [word, value]));
}

export function plainNumber(text: string): string | null {
  const value = toDecimal(text.trim());
  return value && toText(value).replace(/^-/, "");
}

/** Every number that somebody wrote, in digits or in a word, also with "thousand" or "million". */
export function numbersIn(texts: readonly string[]): Set<string> {
  const stated = new Set<string>();
  const say = (digits: string, times = 1) => {
    const value = toDecimal(digits);
    if (value) stated.add(toText({ units: value.units * BigInt(times), scale: value.scale }));
  };
  for (const text of texts) {
    const words = plain(text)
      .replace(/[,٬](?=\d{3})/g, "")
      .replace(/٫(?=\d)/g, ".")
      .match(/[\p{L}\p{N}]+(?:\.\d+\p{L}*)?/gu);
    let before: string | null = null;
    for (const word of words ?? []) {
      const short = /^(\d+(?:\.\d+)?)([km])$/.exec(word);
      const times = Object.hasOwn(MULTIPLIERS, word) ? MULTIPLIERS[word] : undefined;
      const named = Object.hasOwn(NUMBER_WORDS, word) ? NUMBER_WORDS[word] : undefined;
      for (const digits of word.match(/\d+(?:\.\d+)?/g) ?? []) say(digits);
      if (short?.[1] && short[2]) say(short[1], SHORT_MULTIPLIERS[short[2]]);
      if (times !== undefined) say(before ?? "1", times);
      if (named !== undefined) say(String(named));
      before = named !== undefined ? String(named) : /^\d+(?:\.\d+)?$/.test(word) ? word : null;
    }
  }
  return stated;
}

/** The words of a name or a sentence, without what is in brackets, such as a unit. */
const wordsOf = (text: string) =>
  new Set(
    (plain(text.replace(/\([^)]*\)/g, " ")).match(/[\p{L}\p{N}]{3,}/gu) ?? []).map((word) =>
      word.length > 4 ? word.replace(/^ال/, "") : word,
    ),
  );

/**
 * Finds a field that was chosen although the person's word is in the names of several, such as "price" for a list price
 * and a sale price, and nothing they said tells them apart.
 */
export function findRival(
  measures: readonly Measure[],
  profile: DatasetProfile,
  said: readonly string[],
): [chosen: string, rival: string] | null {
  const spoken = wordsOf(said.join("\n"));
  const used = measures.flatMap(fieldsOf);
  for (const name of used) {
    const field = profile.fields.find((one) => one.name === name);
    const own = [...wordsOf(name)];
    for (const rival of profile.fields) {
      if (rival.type !== field?.type || used.includes(rival.name)) continue;
      if (!rival.can.measure.includes("sum")) continue;
      const others = wordsOf(rival.name);
      const isShared = own.some((word) => others.has(word) && spoken.has(word));
      const distinct = own.filter((word) => !others.has(word));
      if (isShared && distinct.length > 0 && !distinct.some((word) => spoken.has(word))) {
        return [name, rival.name];
      }
    }
  }
  return null;
}
