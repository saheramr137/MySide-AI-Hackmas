import { add, compare, divide, ofInteger, toDecimal, toText, type Decimal } from "./decimal.js";
import { fieldsOf, type Measure } from "./plan.js";
import type { DatasetProfile } from "./profile.js";
import { isCurrencyCode, keyOf } from "./read.js";

/*
 * What the person's own words say: numbers, and the names of columns. It reads small vocabularies in English, Arabic, also
 * Egyptian, and Arabic in Latin letters, and never decides what is calculated. What it does not know, it does not find, so the
 * worst result is a question that was not needed.
 */

/** Lets Arabic words match however their first letter and their marks are written. */
export const plain = (text: string) =>
  keyOf(text)
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    // The same letters on a Persian keyboard, and in what some services write down.
    .replace(/ی/g, "ي")
    .replace(/ک/g, "ك")
    .replace(/[\u064B-\u0652]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه");

export const meaningOf = <Value>(...meanings: readonly (readonly [Value, string])[]) =>
  new Map(
    meanings.flatMap(([value, words]) =>
      words.split(" ").map((word): [string, Value] => [plain(word), value]),
    ),
  );

const UNITS = meaningOf(
  [1, "one واحد واحدة wa7ed wa7da"],
  [2, "two اتنين اثنين اثنان etnen etneen itnein"],
  [3, "three تلاتة تلات ثلاثة ثلاث talata talat"],
  [4, "four اربعة اربع arba3a arba3"],
  [5, "five خمسة خمس khamsa khamas 5amsa 5amas"],
  [6, "six ستة ست setta sitta"],
  [7, "seven سبعة سبع sab3a saba3"],
  [8, "eight تمانية تمن ثمانية ثماني tamanya taman"],
  [9, "nine تسعة تسع tes3a tesa3"],
  [10, "ten عشرة عشر 3ashara 3ashra 3ashar"],
  [11, "eleven حداشر 7edashar"],
  [12, "twelve اتناشر etnashar"],
  [13, "thirteen تلتاشر تلاتاشر talatashar"],
  [14, "fourteen اربعتاشر arba3tashar"],
  [15, "fifteen خمستاشر khamastashar 5amastashar"],
  [16, "sixteen ستاشر settashar"],
  [17, "seventeen سبعتاشر saba3tashar"],
  [18, "eighteen تمنتاشر tamantashar"],
  [19, "nineteen تسعتاشر tesa3tashar"],
);
const TENS = meaningOf(
  [20, "twenty عشرين عشرون 3eshreen 3eshrin 3shreen"],
  [30, "thirty تلاتين ثلاثين ثلاثون talateen talatin tlateen"],
  [40, "forty اربعين اربعون arbe3een arbe3in arb3een"],
  [50, "fifty خمسين خمسون khamseen khamsin 5amseen"],
  [60, "sixty ستين ستون setteen settin seteen"],
  [70, "seventy سبعين سبعون sab3een sab3in"],
  [80, "eighty تمانين ثمانين ثمانون tamaneen tamanin"],
  [90, "ninety تسعين تسعون tes3een tes3in"],
);
const HUNDREDS = meaningOf(
  [100, "hundred مية ميت مئة مائة meya miya"],
  [200, "ميتين مئتين مائتين meteen miteen"],
  [300, "تلتمية ثلاثمئة ثلاثمائة تلتميت toltomeya toltomeet"],
  [400, "ربعمية اربعمية اربعمئة اربعمائة ربعميت rob3omeya rob3omeet"],
  [500, "خمسمية خمسمئة خمسمائة خمسميت khomsomeya 5omsomeya khomsomeet 5omsomeet"],
  [600, "ستمية ستمئة ستمائة ستميت sottomeya sottomeet"],
  [700, "سبعمية سبعمئة سبعمائة سبعميت sob3omeya sob3omeet"],
  [800, "تمنمية ثمانمئة ثمانمائة تمنميت tomnomeya tomnomeet"],
  [900, "تسعمية تسعمئة تسعمائة تسعميت tos3omeya tos3omeet"],
);
const MULTIPLIERS = meaningOf(
  [12, "dozen دستة dasta"],
  [1_000, "thousand الف الاف تلاف alf alaf talaf"],
  [2_000, "الفين alfeen alfen"],
  [3_000, "تلاتلاف تلتلاف"],
  [4_000, "اربعتلاف"],
  [5_000, "خمستلاف"],
  [6_000, "ستلاف"],
  [7_000, "سبعتلاف"],
  [8_000, "تمنتلاف"],
  [9_000, "تسعتلاف"],
  [10_000, "عشرتلاف"],
  [1_000_000, "million millions مليون ملايين melyon milyon"],
  [2_000_000, "مليونين melyoneen"],
  [1_000_000_000, "billion billions مليار مليارات melyar"],
);
/** Of a hundred, so that half of a thousand stays exact. */
const PARTS = meaningOf([50, "half نص نصف nos noss"], [25, "quarter quarters ربع ارباع rob3"]);
const ZERO = /^(?:zero|صفر|sefr|sifr)$/;

type Period = "second" | "minute" | "hour" | "day" | "week" | "month" | "year";
const PERIODS = meaningOf<Period>(
  ["second", "second seconds ثانية ثواني sanya sawany"],
  ["minute", "minute minutes min mins دقيقة دقايق دقائق de2ee2a de2i2a da2aye2 d2aye2"],
  ["hour", "hour hours hr hrs ساعة ساعات sa3a sa3at"],
  ["day", "day days يوم ايام yom ayam"],
  ["week", "week weeks اسبوع اسابيع esboo3 osboo3 asabee3"],
  ["month", "month months شهر شهور اشهر shahr shohoor"],
  ["year", "year years سنة سنين سنوات عام sana seneen"],
);
export const isPeriod = (word: string) => PERIODS.has(word) || TWO_PERIODS.has(word);
const TWO_PERIODS = meaningOf<Period>(
  ["minute", "دقيقتين"],
  ["hour", "ساعتين sa3teen sa3ten"],
  ["day", "يومين yomeen yomen"],
  ["week", "اسبوعين esboo3een"],
  ["month", "شهرين shahreen"],
  ["year", "سنتين santeen"],
);
/** A column can be kept in a smaller or a larger unit than the one that somebody speaks of. */
const CONVERSIONS: readonly (readonly [Period, number, Period])[] = [
  ["minute", 60, "second"],
  ["hour", 60, "minute"],
  ["day", 24, "hour"],
  ["week", 7, "day"],
  ["month", 30, "day"],
  ["year", 12, "month"],
  ["year", 365, "day"],
];

const ARTICLE = /^(?:an?|of)$/;
const AND = /^(?:and|w|we|و)$/;
/** Between two numbers that share what follows: "5 to 10 million". */
export const RANGE = /^(?:to|and|or|w|we|aw|l|le|و|او|ل|الى|لحد|-|–)$/;
/** Right after this, "one" and "an hour" are amounts. They are none in "which one" and "the hour". */
const COMPARES =
  /(?:^| )(?:than|at least|at most|exactly|over|under|above|below|فوق|تحت|الاقل|الاكتر|(?:اكتر|اكثر|اقل|اكبر|اصغر|اطول|اقصر|ازيد|اعلى) من|(?:aktar|akter|a2al+|akbar|asghar|atwal|azyad) men)$/;

export function plainNumber(text: string): string | null {
  const value = toDecimal(text.trim());
  return value && toText(value).replace(/^-/, "");
}

/** "20k", "2.5m" and "30min". Only right after the digits: "20 kilos" are no thousands. */
const SHORT_FORMS: Readonly<Record<string, string>> = { k: "thousand", m: "million", h: "hours" };
const isNumeral = (word: string) =>
  /^\d/.test(word) || [UNITS, TENS, HUNDREDS, MULTIPLIERS, PARTS].some((words) => words.has(word));

/** With the article these are also Monday, the lady, the price, the water and "per cent", and a number only when compared. */
const ALSO_ELSE = new Set(
  "اتنين اثنين اثنان تلات ثلاث اربع ست سبع تمن ميه ميت etnen etneen itnein talat arba3 taman meya miya".split(
    " ",
  ),
);
/** What Arabic joins to a number: "و50", "ل10", "ونص", "الخمسين", "للعشرين". The article goes, and the rest is a word of its own. */
function apart(word: string, isCompared: boolean): string[] {
  const [, and = "", by = "", rest = ""] = /^(و?)([بل]?)(.+)$/u.exec(word) ?? [];
  if (isNumeral(word)) return [word];
  const joints = [and, by].filter((joint) => joint !== "");
  if (isNumeral(rest)) return [...joints, rest];
  const bare = rest.replace(by === "ل" ? /^ا?ل/ : /^(?:ال|[ea]l)/, "");
  if (!isNumeral(bare) || bare === rest) return [word];
  return isCompared || !(ALSO_ELSE.has(bare) || PARTS.has(bare)) ? [...joints, bare] : [word];
}

/** Words and signs. Short forms and what Arabic joins to a number are taken apart. */
export const tokensOf = (text: string): string[] =>
  (
    plain(text)
      .replace(/ـ/g, "")
      .replace(/[,٬](?=\d{3})/g, "")
      .replace(/٫(?=\d)/g, ".")
      .match(/[\p{L}\p{N}]+(?:\.\d+\p{L}*)?|[^\p{L}\p{N}\s]/gu) ?? []
  ).flatMap((word, index, words) => {
    const [, digits, form] = /^(\d+(?:\.\d+)?)(k|m|h|hrs?|mins?)$/.exec(word) ?? [];
    if (digits && form) return [digits, SHORT_FORMS[form] ?? form];
    return apart(word, COMPARES.test(words.slice(Math.max(0, index - 2), index).join(" ")));
  });

/**
 * The digits in a word that are a number. In Arabic with Latin letters single ones are mostly letters: "3arabeya", "sa3a",
 * "saba7". So one of them counts only at the start of a short form, such as "3rd", in "Q3", or right after a currency.
 */
function digitsIn(word: string): string[] {
  const found = word.match(/\d+(?:\.\d+)?/g) ?? [];
  if (!/[a-z]/.test(word) || /^\d+(?:\.\d+)?(?:st|nd|rd|th|kg|km|cm|x|d)$|^q[1-4]$/.test(word))
    return found;
  const isMoney = /^[a-z]{3}\d$/.test(word) && isCurrencyCode(word.slice(0, 3).toUpperCase());
  return isMoney ? found : found.filter((digits) => digits.length > 1);
}

const times = ({ units, scale }: Decimal, by: number): Decimal => ({
  units: units * BigInt(by),
  scale,
});
const partOf = (value: Decimal, hundredths: number): Decimal => {
  const { units, scale } = times(value, hundredths);
  return { units, scale: scale + 2 };
};
const ONE = ofInteger(1);

interface Amount {
  value: Decimal;
  /** The place after its last word. */
  end: number;
  /** What it was multiplied with: a million in "5 million". */
  by?: number;
  /** The number itself: the five in "5 million", the three in "3 quarters". */
  count?: Decimal | undefined;
  /** "Half" or "three quarters", of what has not been said yet. */
  isPart?: boolean;
}

/** Finds amounts among the words of a text, each at the place where it begins. */
function amountsIn(tokens: readonly string[]) {
  const at = (index: number) => tokens[index] ?? "";
  const afterArticles = (index: number): number =>
    ARTICLE.test(at(index)) ? afterArticles(index + 1) : index;

  /** "And a half", "ونص". Not in "and half an hour" or "ساعتين ونص ساعة", which is another amount. */
  function andPart(index: number, isAfterPeriod = false): Amount | null {
    const place = afterArticles(index + 1);
    const part = AND.test(at(index)) ? PARTS.get(at(place)) : undefined;
    const isOwn = ARTICLE.test(at(place + 1)) || (isAfterPeriod && PERIODS.has(at(place + 1)));
    return part === undefined || isOwn ? null : { value: partOf(ONE, part), end: place + 1 };
  }

  /** "Five", "twenty five", "خمسة وعشرين". */
  function belowHundred(index: number): { value: number; end: number } | null {
    const ten = TENS.get(at(index));
    if (ten !== undefined) {
      const next = at(index + 1) === "-" ? index + 2 : index + 1;
      const unit = UNITS.get(at(next)) ?? 10;
      return unit < 10 ? { value: ten + unit, end: next + 1 } : { value: ten, end: index + 1 };
    }
    const unit = UNITS.get(at(index));
    if (unit === undefined) return null;
    // "خمسة عشر" and "خمس عشرة", but "خمسة عشرة" are two.
    const [own, next] = [at(index), at(index + 1)];
    if (unit < 10 && /^عشره?$/.test(next) && own.endsWith("ه") !== next.endsWith("ه")) {
      return { value: unit + 10, end: index + 2 };
    }
    const isJoined = /^(?:w|we|و)$/.test(at(index + 1)) && !/^(?:بين|ben)$/.test(at(index - 1));
    const tens = isJoined && unit < 10 ? TENS.get(at(index + 2)) : undefined;
    return tens === undefined
      ? { value: unit, end: index + 1 }
      : { value: unit + tens, end: index + 3 };
  }

  /** Also digits, "two hundred and fifty" and "خمسمية وعشرين". */
  function belowThousand(index: number): Amount | null {
    const digits = /^\d+(?:\.\d+)?$/.test(at(index)) ? toDecimal(at(index)) : null;
    if (digits) return { value: digits, end: index + 1 };
    const small = belowHundred(index);
    const place = small?.end ?? index;
    const hundreds = HUNDREDS.get(at(place));
    if (hundreds === undefined || (small && hundreds !== 100)) {
      return small && { value: ofInteger(small.value), end: small.end };
    }
    const rest = belowHundred(AND.test(at(place + 1)) ? place + 2 : place + 1);
    const value = (small?.value ?? 1) * hundreds + (rest?.value ?? 0);
    return { value: ofInteger(value), end: rest?.end ?? place + 1 };
  }

  /** Also "half", "three quarters", "five and a half". */
  function plainAmount(index: number): Amount | null {
    const number = belowThousand(index);
    const place = number?.end ?? index;
    const part = PARTS.get(at(place));
    if (part !== undefined) {
      const value = partOf(number?.value ?? ONE, part);
      return { value, end: place + 1, isPart: true, count: number?.value };
    }
    const more = number && andPart(number.end);
    return more ? { value: add(number.value, more.value), end: more.end } : number;
  }

  /** Also "5 million", "half a million", "مليون ونص". */
  function amount(index: number): Amount | null {
    const start = plainAmount(index);
    const place = start?.isPart ? afterArticles(start.end) : (start?.end ?? index);
    const by = MULTIPLIERS.get(at(place));
    if (by === undefined) return start;
    const more = andPart(place + 1);
    const value = add(start?.value ?? ONE, more?.value ?? ofInteger(0));
    return { value: times(value, by), end: more?.end ?? place + 1, by, count: start?.value };
  }

  return { at, afterArticles, andPart, amount };
}

/** A number in a text, with every way to write it: half an hour is 30, "5 million" also 5. */
export interface Mention {
  /** Its first word, and the one after its last. */
  start: number;
  end: number;
  values: Set<string>;
}

/**
 * Every number that somebody wrote, in digits or in words, also with "thousand" or "million", and where it stands. "Twenty five" is
 * 25, and neither 20 nor 5. A length of time is there in the units next to its own as well. With `percent`, a half is 50.
 * Words for which `isTaken` holds are read as names.
 */
export function mentionsIn(
  tokens: readonly string[],
  { percent = false, isTaken }: { percent?: boolean; isTaken?: (index: number) => boolean } = {},
): Mention[] {
  const mentions: Mention[] = [];
  const say = (value: Decimal, one = mentions.at(-1)) =>
    one?.values.add(toText(value).replace(/^-/, ""));
  const sayPeriod = (value: Decimal, period: Period, one = mentions.at(-1)) => {
    say(value, one);
    for (const [large, count, small] of CONVERSIONS) {
      if (period === large) say(times(value, count), one);
      const larger = period === small && divide(value, ofInteger(count));
      if (larger && !larger.rounded) say(larger.value, one);
    }
  };

  const { at, afterArticles, andPart, amount } = amountsIn(tokens);
  const isCompared = (index: number) => {
    const place = ARTICLE.test(at(index - 1)) ? index - 1 : index;
    return COMPARES.test(tokens.slice(Math.max(0, place - 2), place).join(" "));
  };
  /** The amount before this one, for "5 to 10 million". */
  let before: (Amount & { mention: Mention | undefined }) | null = null;
  let index = 0;
  while (index < tokens.length) {
    if (isTaken?.(index)) {
      index++;
      continue;
    }
    const found = amount(index);
    const mention: Mention = { start: index, end: found?.end ?? index + 1, values: new Set() };
    mentions.push(mention);
    if (!found) {
      const word = at(index);
      const one = PERIODS.get(word);
      const period = TWO_PERIODS.get(word) ?? one;
      const more = period && andPart(index + 1, true);
      if (period && (more || !one || isCompared(index))) {
        sayPeriod(add(ofInteger(one ? 1 : 2), more?.value ?? ofInteger(0)), period);
      }
      if (ZERO.test(word)) say(ofInteger(0));
      for (const digits of digitsIn(word)) say(toDecimal(digits) ?? ofInteger(0));
      index = more?.end ?? index + 1;
      mention.end = index;
      continue;
    }

    const { value, end, by, count, isPart } = found;
    const shares =
      before && !before.by && tokens.slice(before.end, index).every((word) => RANGE.test(word));
    const place = afterArticles(end);
    const period = PERIODS.get(at(place));
    index = end;
    // "Under 5 million" can also be about a column that is in millions.
    if (count) say(count);
    if (period) {
      const more = andPart(place + 1, true);
      sayPeriod(more ? add(value, more.value) : value, period);
      if (before && shares) sayPeriod(before.value, period, before.mention);
    } else if (isPart) {
      if (percent) say(times(value, 100));
    } else if (by !== undefined) {
      if (before && shares) say(times(before.value, by), before.mention);
      const next = amount(AND.test(at(end)) ? end + 1 : end);
      const isMore = next && !next.isPart && compare(next.value, ofInteger(by)) < 0;
      const isOne = isMore && compare(next.value, ofInteger(100)) >= 0 && !/\d/.test(at(end));
      if (isMore) say(add(value, next.value));
      // "Two thousand five hundred" is one number. "A million and three rooms" are two.
      if (isOne) index = mention.end = next.end;
      else say(value);
    } else if (toText(value) !== "1" || /^\d/.test(at(end - 1)) || isCompared(end - 1)) {
      say(value);
    }
    before = { ...found, mention };
  }
  return mentions.filter(({ values }) => values.size > 0);
}

/** Every number in these texts, wherever it stands. */
export const numbersIn = (texts: readonly string[], options: { percent?: boolean } = {}) =>
  new Set(
    texts.flatMap((text) =>
      mentionsIn(tokensOf(text), options).flatMap(({ values }) => [...values]),
    ),
  );

/** The words of a name or a sentence, without what is in brackets, such as a unit. */
export const wordsOf = (text: string) =>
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
