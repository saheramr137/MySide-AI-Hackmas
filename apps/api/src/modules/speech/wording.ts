/*
 * Turns the parts of an answer into words that can be read aloud: numbers, units, days and names. Nothing here knows
 * what a table is about.
 */

/** Chosen by the person, never guessed: a question in Arabic with Latin letters is answered in "ar-EG". */
export type SpokenLocale = "en" | "ar-EG";

/** Warnings of an answer that are always read aloud. */
export type SpokenWarningCode =
  | "missing_values"
  | "conflicting_values"
  | "assumed_interpretation"
  | "average_of_percentages"
  | "sum_of_unit_values"
  | "sum_over_time"
  | "value_not_found";

const MONTHS: Readonly<Record<SpokenLocale, readonly string[]>> = {
  en: "January February March April May June July August September October November December".split(
    " ",
  ),
  "ar-EG": "يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر".split(" "),
};

const CURRENCIES: Readonly<Record<string, { one: string; many: string; ar: string }>> = {
  EGP: { one: "Egyptian pound", many: "Egyptian pounds", ar: "جنيه مصري" },
  USD: { one: "US dollar", many: "US dollars", ar: "دولار أمريكي" },
  EUR: { one: "euro", many: "euros", ar: "يورو" },
  GBP: { one: "British pound", many: "British pounds", ar: "جنيه إسترليني" },
  SAR: { one: "Saudi riyal", many: "Saudi riyals", ar: "ريال سعودي" },
  AED: { one: "UAE dirham", many: "UAE dirhams", ar: "درهم إماراتي" },
  KWD: { one: "Kuwaiti dinar", many: "Kuwaiti dinars", ar: "دينار كويتي" },
  QAR: { one: "Qatari riyal", many: "Qatari riyals", ar: "ريال قطري" },
  JOD: { one: "Jordanian dinar", many: "Jordanian dinars", ar: "دينار أردني" },
  INR: { one: "Indian rupee", many: "Indian rupees", ar: "روبية هندية" },
};

/** Digits after the point that a listener can follow. Smaller numbers keep two digits that are not zero. */
const PLACES = 2;

export interface SpokenNumber {
  /** Without a sign. */
  text: string;
  isNegative: boolean;
  isZero: boolean;
  /** Whether it was shortened for listening. Then the exact value is only on the page. */
  isShortened: boolean;
}

/** Writes an exact decimal number for listening, without ever going through a floating-point number. */
export function numberOf(value: string, locale: SpokenLocale, isMoney = false): SpokenNumber {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) throw new Error("not a decimal number");
  const [, sign, whole = "0", rest = ""] = match;
  const fraction = rest.replace(/0+$/, "");
  const isSmall = /^0+$/.test(whole);
  const places = isSmall ? Math.max(PLACES, fraction.search(/[1-9]/) + PLACES) : PLACES;
  let digits = BigInt(whole + fraction.slice(0, places).padEnd(places, "0"));
  if ((fraction[places] ?? "0") >= "5") digits += 1n;
  const padded = digits.toString().padStart(places + 1, "0");
  const units = padded.slice(0, -places);
  const decimals = padded.slice(-places);
  const isZero = isSmall && fraction === "";
  return {
    text: compact(units, isMoney ? decimals : decimals.replace(/0+$/, ""), locale),
    isNegative: sign === "-" && !isZero,
    isZero,
    isShortened: fraction.length > places,
  };
}

/** "9.75 million" is easier to hear than "9,750,000". Only where not a single digit is lost. */
function compact(units: string, decimals: string, locale: SpokenLocale): string {
  const hasCents = !/^0*$/.test(decimals);
  for (const [zeros, en, ar] of [
    [9, "billion", "مليار"],
    [6, "million", "مليون"],
  ] as const) {
    if (hasCents || units.length <= zeros || !/^0+$/.test(units.slice(2 - zeros))) continue;
    const part = units.slice(-zeros).replace(/0+$/, "");
    const count = grouped(units.slice(0, -zeros)) + (part && `.${part}`);
    if (locale === "en") return `${count} ${en}`;
    const isFew = /^([3-9]|10)$/.test(count);
    if (count === "1") return ar;
    if (count === "2") return `2 ${ar}`;
    return `${count} ${isFew ? (zeros === 6 ? "ملايين" : "مليارات") : ar}`;
  }
  // "5.00" is "5", but "1,250.10" stays an amount of money.
  return grouped(units) + (hasCents ? `.${decimals}` : "");
}

const grouped = (units: string) => units.replace(/\B(?=(\d{3})+$)/g, ",");

/** Words for a unit after a number. "%" is not here, because a change in it is in points and not in percent. */
export function unitWords(unit: string, isOne: boolean, locale: SpokenLocale): string {
  const [, per, code = unit] = /^(1\/)?(.*)$/s.exec(unit) ?? [];
  const known = Object.hasOwn(CURRENCIES, code) ? CURRENCIES[code] : undefined;
  if (locale === "en") {
    const name = known ? (isOne && !per ? known.one : per ? known.one : known.many) : code;
    return per ? `per ${name}` : name;
  }
  return per ? `لكل ${known?.ar ?? code}` : (known?.ar ?? code);
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
export const isDay = (text: string) => DAY.test(text);

/** A day, a month, a quarter or a year, as the engine names them. Null for anything else. */
export function dayWords(text: string, locale: SpokenLocale): string | null {
  const month = (number: string | undefined) => MONTHS[locale][Number(number) - 1];
  const day = DAY.exec(text);
  if (day) {
    const name = month(day[2]);
    return name ? `${Number(day[3])} ${name} ${day[1]}` : null;
  }
  const short = /^(\d{4})-(\d{2})$/.exec(text);
  if (short) {
    const name = month(short[2]);
    return name ? `${name} ${short[1]}` : null;
  }
  const quarter = /^(\d{4})-Q([1-4])$/.exec(text);
  if (quarter) {
    const [, year, number = "1"] = quarter;
    if (locale === "en") return `the ${ORDINALS.en[Number(number) - 1]} quarter of ${year}`;
    return `الربع ${ORDINALS["ar-EG"][Number(number) - 1]} من ${year}`;
  }
  return /^\d{4}$/.test(text) ? text : null;
}
const ORDINALS = {
  en: ["first", "second", "third", "fourth"],
  "ar-EG": ["الأول", "التاني", "التالت", "الرابع"],
} as const;

/** "November 2026" for a whole month, a quarter or a year, and both days for anything else. */
export function periodWords(
  { from, to }: { from: string; to: string },
  locale: SpokenLocale,
): string {
  if (from === to) return say(from);
  const [year, first, last] = [from.slice(0, 4), Number(from.slice(5, 7)), Number(to.slice(5, 7))];
  const isWhole =
    from.endsWith("-01") &&
    to.slice(0, 4) === year &&
    Number(to.slice(8)) === new Date(Date.UTC(Number(year), last, 0)).getUTCDate();
  if (isWhole) {
    if (first === last) return say(from.slice(0, 7));
    if (first === 1 && last === 12) return say(year);
    if (last - first === 2 && last % 3 === 0) return say(`${year}-Q${last / 3}`);
  }
  return locale === "en" ? `${say(from)} to ${say(to)}` : `${say(from)} لحد ${say(to)}`;

  function say(text: string): string {
    const words = dayWords(text, locale);
    if (words === null) throw new Error("not a day");
    return words;
  }
}

const LABEL = { length: 40, words: 6 } as const;
/** An email address or a link. */
const ADDRESS = /@|:\/\/|\bwww\./i;
/** Eight digits or more, such as a phone or a card, whatever stands between them except letters. */
const LONG_NUMBER = /\p{Nd}(?:[^\p{L}\p{Nd}]*\p{Nd}){7,}/gu;
/** Long too, but no contact: "1,250,000.50", "10,000-50,000", "12.50%-17.50%" and "2025/2026". */
const AMOUNT = String.raw`(?:[1-9]\d{0,2}(?:,\d{3}){1,3}(?:\.\d{1,2})?|(?:0|[1-9]\d{0,2})(?:\.\d{1,2})?)%?`;
const YEAR = String.raw`(?:19|20)\d{2}`;
const FIGURES = new RegExp(`^(?:${AMOUNT}(?:-${AMOUNT})?|${YEAR}[-/]${YEAR})$`);

const isContact = (text: string) =>
  ADDRESS.test(text) ||
  (inLatinDigits(text).match(LONG_NUMBER) ?? []).some((run) => !FIGURES.test(run));

/** Arabic and Persian digits and marks, only to recognize what a number is. */
const inLatinDigits = (text: string) =>
  text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replaceAll("٬", ",")
    .replaceAll("٫", ".");

/**
 * A name or value that somebody else wrote, as plain words. It cannot hold markup, commands for a voice, or a second
 * sentence. Null if it is not fit to be read aloud: then the page shows it, and the voice says so.
 */
export function labelWords(text: string): string | null {
  const plain = text
    .normalize("NFKC")
    // Invisible characters first, so that they cannot hide or join anything.
    .replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "")
    .replace(/(?<=[\p{Nd}%])\s*[-–—]\s*(?=\p{Nd})/gu, "-");
  // Without its sign or currency, a number would be another one.
  if (isContact(plain) || /\p{Sc}|(?<![\p{L}\p{N}%])[-−]\p{Nd}/u.test(plain)) return null;
  const words = plain
    // A point or a comma stays only inside a number, a hyphen or an apostrophe only inside a word.
    .replace(/(?<=[\p{L}\p{N}])[&/](?=[\p{L}\p{N}])/gu, " $& ")
    .replace(/(?<!\p{Nd})[.,٫٬%]|[.,٫٬](?!\p{Nd})/gu, " ")
    .replace(/[^\p{L}\p{M}\p{N}\s.,٫٬%'’\-&/]/gu, " ")
    .replace(/(?<![\p{L}\p{N}%\s])['’\-&/]+|['’-](?![\p{L}\p{N}])|(?<![\p{L}\p{N}%])['’-]/gu, " ")
    .split(/\s+/)
    .filter((word) => word !== "");
  const label = words.join(" ");
  if (!/[\p{L}\p{N}]/u.test(label)) return null;
  return label.length > LABEL.length || words.length > LABEL.words ? null : label;
}

/** Whether a text needs a voice that also reads another script than that of its language. */
export const hasOtherScript = (text: string, locale: SpokenLocale) =>
  (locale === "en" ? /\p{Script=Arabic}/u : /\p{Script=Latin}/u).test(text);
