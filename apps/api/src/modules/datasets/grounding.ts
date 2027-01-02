import type { FocusContent } from "@myside/contracts";
import { daysLater, periodsBeside, wholePeriod, type Span } from "./calendar.js";
import { isYesOrNo } from "./disclosure.js";
import { openExchange, type Turn } from "./evidence.js";
import type { Filter, Plan } from "./plan.js";
import { fieldsOf, type Measure } from "./plan.js";
import { isRealSum, type Level } from "./levels.js";
import type { DatasetProfile, FieldProfile } from "./profile.js";
import { agrees, flat, isSameWord, monthOf, namesCurrency, whole, wordsIn } from "./readings.js";
import { isPeriod, tokensOf } from "./said.js";
import { linesSaid, ranksSomething, type Statement } from "./thresholds.js";

/*
 * Whether the person said what a plan is about: a value of a category, a period, a currency and how many lines to show. The model
 * proposes, and this looks at the person's own words. It knows words for time and for ranking, and none of any trade.
 */

export interface Grounds {
  profile: DatasetProfile;
  turns: readonly Turn[];
  /** The plan of the answer that they go on from. What it has was said or confirmed before. */
  previousPlan: Plan | undefined;
  today: string;
  /** Whether the model knows the values of a column. What is found out here must not tell it about others. */
  isShared: (field: FieldProfile) => boolean;
  /** What the person has confirmed before. Where they have said what matters to them, "the best" is no open question any more. */
  personal?: readonly FocusContent[] | undefined;
}

/** A question that offers several things, or asks for one. Yes is no answer to it. */
const OFFERS_SEVERAL = new RegExp(
  `${whole("or|او|ولا|aw|wala").source}|(?:^|[.!?؟,،:]) *(?:what|which|how)(?!\\p{L})|(?<!\\p{L})(?:ايه|انهي|ازاي)[ ؟?]*$`,
  "u",
);
/** What the person has written, and the questions that they have said yes to. */
const said = (turns: readonly Turn[]) =>
  turns.flatMap(({ from, text }, index) => {
    if (from === "you") return [];
    const before = turns[index - 1];
    const isYes = before?.from === "you" && agrees(text) && !OFFERS_SEVERAL.test(flat(before.text));
    return isYes ? [text, before.text] : [text];
  });

/* Values of categories and texts */

/** "Delivered" and "delivery", "cancelled" and "cancel". Never for short words, where one letter is another word. */
function hasSameStem(one: string, other: string): boolean {
  let shared = 0;
  while (shared < one.length && one[shared] === other[shared]) shared++;
  const shorter = Math.min(one.length, other.length);
  return shared >= 4 && shared >= shorter - 2 && Math.max(one.length, other.length) - shared <= 4;
}
export const isWordFor = (value: string, word: string) =>
  isSameWord(value, word) || isSameWord(word, value) || hasSameStem(value, word);

/** Whether these words stand in one of the texts, next to each other and in this order. */
function standsIn(value: string, texts: readonly string[]): boolean {
  const wanted = wordsIn(flat(value));
  if (wanted.length === 0) return false;
  return texts.some((text) => {
    const words = wordsIn(flat(text));
    return words.some((_, start) =>
      wanted.every((one, index) => {
        const word = words[start + index];
        return word !== undefined && isWordFor(one, word);
      }),
    );
  });
}

/**
 * "Halima" for "Halima Fathy". Not if the word fits another value too, or is a part of the column's name. Where the model does not know
 * the values, nothing is said about others.
 */
function standsInPart(
  value: string,
  name: string,
  others: readonly string[],
  texts: readonly string[],
) {
  const wordsOf = (text: string) => wordsIn(flat(text));
  return wordsOf(value).some(
    (word) =>
      word.length >= 3 &&
      standsIn(word, texts) &&
      ![name, ...others].some((other) => wordsOf(other).some((one) => isWordFor(one, word))),
  );
}

/** The person's words that the model gives as the reason for a condition. */
export type Quotes = readonly (string | undefined)[];

/** Whether the words really are the person's, and could stand for this value. */
function isReason(
  quote: string,
  filter: Filter,
  plan: Plan,
  others: readonly string[],
  texts: readonly string[],
) {
  const key = wordsIn(flat(quote)).join(" ");
  const isQuoted = texts.some((text) => ` ${wordsIn(flat(text)).join(" ")} `.includes(` ${key} `));
  if (key === "" || !isQuoted) return false;
  // "The paid ones" is the reason for a yes in "Paid".
  if ("value" in filter && isYesOrNo(filter.value)) return true;
  // "Channel" is no reason for one channel, and "sales" none for a kind of sale.
  const used = plan.kind === "summary" ? plan.measures.flatMap(fieldsOf) : [];
  const names = [filter.field, ...used].flatMap((name) => wordsIn(flat(name)));
  if (wordsIn(key).every((word) => names.some((one) => isSameWord(one, word)))) return false;
  // Somebody who says "North" does not mean "South".
  return !others.some((value) => wordsIn(flat(value)).join(" ") === key);
}

/** The first condition on a category or a text that nobody has stated. `quotes` are in the order of the conditions. */
export function unsaidValue(
  plan: Plan,
  quotes: Quotes,
  { profile, turns, previousPlan, isShared }: Grounds,
): Filter | null {
  const texts = said(turns);
  const earlier = (previousPlan?.where ?? []).flatMap((filter) =>
    ("values" in filter ? filter.values : "value" in filter ? [filter.value] : []).map(
      (value) => `${filter.field}\n${String(value)}`,
    ),
  );
  for (const [index, filter] of plan.where.entries()) {
    const field = profile.fields.find(({ name }) => name === filter.field);
    if (!field || (field.type !== "category" && field.type !== "text")) continue;
    const values = "values" in filter ? filter.values : "value" in filter ? [filter.value] : [];
    const others = isShared(field)
      ? (field.values ?? []).filter((value) => !values.includes(value))
      : [];
    const open = values
      .map(String)
      .filter(
        (value) =>
          !earlier.includes(`${filter.field}\n${value}`) &&
          !standsIn(value, texts) &&
          !standsInPart(value, filter.field, others, texts),
      );
    if (open.length === 0) continue;
    const quote = quotes[index];
    if (quote && isReason(quote, filter, plan, others, texts)) continue;
    return filter;
  }
  return null;
}

/** Whether a value has other letters than the question, so that only somebody who knows both languages can tell. */
export const couldBeTranslated = (filter: Filter, language: "en" | "ar") => {
  const values = "values" in filter ? filter.values : "value" in filter ? [filter.value] : [];
  return values.every((value) => /\p{Script=Arabic}/u.test(String(value)) !== (language === "ar"));
};

/* Periods */

const QUARTER =
  /^(?:quarters?|half|halves|q[1-4]|h[12]|(?:ال)?(?:ربع|نص|نصف)|(?:el)?(?:rob3|noss?))$/;
/** Words that place something in time without naming a day. "Overdue" and "still" look at today. */
const IN_TIME = whole(
  "today|yesterday|tomorrow|now|tonight|so far|yet|still|recent(?:ly)?|lately|latest|newest|oldest|current(?:ly)?|last|previous|past|next|upcoming|coming|since|until|till|ago|before|after|overdue|due|late|expired|expir\\p{L}+|weekends?|" +
    "(?:mon|tues|wednes|thurs|fri|satur|sun)days?|" +
    "(?:ال)?(?:نهارده|يوم)|امبارح|بكره|دلوقتي|حاليا|لسه|لحد|لغايه|اخر|(?:ال)?اخيره?|(?:ال)?ماضيه?|(?:ال)?سابقه?|فاتت?|(?:ال)?جايه?|(?:ال)?قادمه?|قبله?ا?|بعده?ا?|منذ|من ساعه|متاخره?|متاخرات|مستحقه?|معادها?|ميعادها?|" +
    "(?:ال)?(?:سبت|حد|احد|اتنين|اثنين|تلات|ثلاثاء|اربع|اربعاء|خميس|جمعه)|" +
    "el ?naharda|embare7|bokra|delwa2ty|lessa|akher|fatet?|gay|gaya|elly fat|2?abl|ba3d|met2a5ar\\p{L}*|met2akhar\\p{L}*",
);
const YEAR = /^(?:19|20)\d{2}$/;
const bare = (word: string) => word.replace(/^(?:[وفبلك]?ال|لل|[وفب](?=\p{L}{3})|el)/u, "");

interface TimeSaid {
  months: number[];
  years: number[];
  /** Days that stand in numbers, such as 5/11/2026. In both orders, because only the column knows. */
  days: Set<string>;
  /** Numbers that could be the day of a month. */
  dates: number[];
  /** "Last week", "since", "every quarter". What exactly they mean is for the model to say. */
  isRelative: boolean;
}

function timeIn(texts: readonly string[]): TimeSaid {
  const words = texts.flatMap((text) => tokensOf(flat(text)));
  const days = new Set<string>();
  const add = (year: string, month: string, date: string) => {
    if (Number(month) <= 12) days.add(`${year}-${month.padStart(2, "0")}-${date.padStart(2, "0")}`);
  };
  const months: number[] = [];
  const years = words.filter((word) => YEAR.test(word)).map(Number);
  for (const text of texts.map(flat)) {
    for (const [, year = "", month = "", date = ""] of text.matchAll(
      /((?:19|20)\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/g,
    )) {
      add(year, month, date);
    }
    for (const [, one = "", two = "", year = ""] of text.matchAll(
      /(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.]((?:19|20)\d{2})/g,
    )) {
      add(year, two, one);
      add(year, one, two);
    }
    for (const [, month = ""] of text.matchAll(
      /(?<![\d/.-])(0?[1-9]|1[0-2])[-/.](?:19|20)\d{2}(?!\d)/g,
    )) {
      months.push(Number(month));
    }
    for (const [, month = ""] of text.matchAll(/(?:19|20)\d{2}[-/.](0[1-9]|1[0-2])(?![\d/.-])/g)) {
      months.push(Number(month));
    }
  }
  return {
    months: [...months, ...words.flatMap((word) => monthOf(word) ?? monthOf(bare(word)) ?? [])],
    years,
    days,
    dates: words.flatMap((word) => /^(\d{1,2})(?:st|nd|rd|th)?$/.exec(word)?.[1] ?? []).map(Number),
    isRelative:
      words.some((word) => isPeriod(bare(word)) || QUARTER.test(word)) ||
      texts.some((text) => IN_TIME.test(flat(text))),
  };
}

/** The months that somebody names, from 1 to 12. */
export const monthsNamed = (text: string): number[] => timeIn([text]).months;
/** Whether somebody names a day, a month or a year, or says when in another way. */
export function namesTime(texts: readonly string[]): boolean {
  const { months, years, days, isRelative } = timeIn(texts);
  return months.length > 0 || years.length > 0 || days.size > 0 || isRelative;
}

export interface UnsaidPeriod {
  field: string;
  from: string | null;
  to: string | null;
  /** The two periods of a comparison. */
  isCompared: boolean;
}

/**
 * The first condition on days that nobody has stated: a period out of nowhere, another month than the one that was named, or another
 * year. "Recently" and "last week" can mean several periods, and count as stated.
 */
export function unsaidPeriod(
  plan: Plan,
  { profile, turns, previousPlan, today }: Grounds,
): UnsaidPeriod | null {
  const isDate = (name: string) =>
    profile.fields.some((field) => field.name === name && field.type === "date");
  const wanted = periodsOf(plan, isDate);
  if (wanted.length === 0) return null;
  const time = timeIn(textsOf(turns));

  const earlier = previousPlan ? periodsOf(previousPlan, isDate) : [];
  /** The days of the answer before, and those beside them: "and the month before?". */
  const known = new Set(
    earlier.flatMap(({ from, to }) => {
      const beside = from && to ? Object.values(periodsBeside({ from, to })) : [];
      return [from, to, ...beside.flatMap((span) => [span.from, span.to])].filter(
        (day) => day !== null,
      );
    }),
  );
  const earlierYears = [...known].map((day) => Number(day.slice(0, 4)));
  const isNamed = time.months.length > 0 || time.years.length > 0 || time.days.size > 0;
  /** Every day at which a period can begin or end after what was said, also right beside it for "before March". */
  const allowed = new Set([today, ...time.days]);
  const allow = ({ from, to }: Span) => {
    for (const day of [from, to, daysLater(from, -1), daysLater(to, 1)]) allowed.add(day);
  };
  for (const month of time.months) {
    const two = String(month).padStart(2, "0");
    for (const year of time.years.length > 0 ? time.years : yearsFor(two)) {
      const span = wholePeriod(`${year}-${two}`);
      if (span) allow(span);
      for (const date of time.dates)
        allow(oneDay(`${year}-${two}-${String(date).padStart(2, "0")}`));
    }
  }
  if (time.months.length === 0) {
    for (const year of time.years) {
      const span = wholePeriod(String(year));
      if (span) allow(span);
    }
  }
  for (const one of wanted) {
    const days = [one.from, one.to].filter((day) => day !== null);
    if (days.every((day) => known.has(day) && !isNamed)) continue;
    if (isNamed && !time.isRelative ? days.every((day) => allowed.has(day)) : time.isRelative)
      continue;
    return one;
  }
  return null;

  /** The latest year in which the month has begun, those of the answer before, and those that the table has. */
  function yearsFor(month: string): number[] {
    const now = Number(today.slice(0, 4));
    const latest = `${now}-${month}-01` <= today ? now : now - 1;
    const inTable = profile.fields.flatMap(({ range }) =>
      range ? [Number(range.from.slice(0, 4)), Number(range.to.slice(0, 4))] : [],
    );
    return [...new Set([latest, ...earlierYears, ...inTable])];
  }
}

const oneDay = (day: string): Span => {
  const isReal = !Number.isNaN(Date.parse(`${day}T00:00:00Z`));
  return isReal ? { from: day, to: day } : { from: "1900-01-01", to: "1900-01-01" };
};

function periodsOf(plan: Plan, isDate: (name: string) => boolean): UnsaidPeriod[] {
  const day = (value: unknown) => (typeof value === "string" ? value : null);
  const filters = plan.where.flatMap((filter): UnsaidPeriod[] => {
    if (!isDate(filter.field) || filter.op === "is_missing" || filter.op === "is_present") {
      return [];
    }
    const about = { field: filter.field, isCompared: false };
    if ("from" in filter) return [{ ...about, from: day(filter.from), to: day(filter.to) }];
    if ("values" in filter) {
      return filter.values.map((value) => ({ ...about, from: day(value), to: day(value) }));
    }
    const isStart = filter.op === "more_than" || filter.op === "at_least";
    const isEnd = filter.op === "less_than" || filter.op === "at_most";
    const value = day(filter.value);
    return [{ ...about, from: isEnd ? null : value, to: isStart ? null : value }];
  });
  if (plan.kind !== "summary" || !plan.compare) return filters;
  const { field, current, previous } = plan.compare;
  return [...filters, ...[current, previous].map((span) => ({ field, ...span, isCompared: true }))];
}

/** Not in "more than 15 minutes", which is a limit. */
const THAN = "than(?! (?:\\d|an? |half|one|two|three|four|five|six|seven|eight|nine|ten)\\p{L}*)";
/** Somebody who speaks of a change, or of what something is compared with. Arabic has one word for "about" and "than". */
export const AGAINST_ANOTHER = whole(
  `chang\\p{L}*|gr(?:ow\\p{L}*|ew)|(?:in|de)creas\\p{L}*|declin\\p{L}*|ris(?:e|es|en|ing)|rose|f[ae]ll(?:s|en|ing)?|drop\\p{L}*|gain\\p{L}*|improv\\p{L}*|worse\\p{L}*|better|trends?|develop\\p{L}*|differ\\p{L}*|${THAN}|against|versus|vs|same|usual(?:ly)?|normal(?:ly)?|other|another|both|with (?:the |our |my )?(?:average|mean|rest|target|goal|plan|budget)|` +
    "\\p{L}{0,4}(?:تغ[يى]ر|زاد|زياد|نقص|نمو|فرق|ارتفع|انخفض|تحسن)\\p{L}*|كبرت?|قلت?|نزلت?|طلعت?|عن(?! \\d)|مقابل|ب(?:شهر|سنه)|المعتاد|العادي|نفس|" +
    "etghay\\p{L}*|zad(?:et)?|2all?(?:et)?|na2as\\p{L}*|far2|3an|mo2abel",
);

/**
 * "Compare the delays by shift in December": the shifts are what is compared. Models like to put the month before beside it, which nobody has named. Without
 * it the plan is about the one period that the person has named, and that is no guess. Who speaks of a change as well, is asked for the other period.
 */
export function withoutOtherPeriod(plan: Plan, grounds: Grounds): Plan {
  if (plan.kind !== "summary" || !plan.compare || plan.groupBy.length === 0) return plan;
  const { compare, ...single } = plan;
  const { field, current, previous } = compare;
  const unsaid = unsaidPeriod(plan, grounds);
  const isOnlyOther =
    unsaid?.isCompared === true && unsaid.from === previous.from && unsaid.to === previous.to;
  if (!isOnlyOther || textsOf(grounds.turns).some((text) => AGAINST_ANOTHER.test(flat(text))))
    return plan;
  return {
    ...single,
    // No condition on these days can be there yet: a plan that compares periods is refused with one.
    where: [...plan.where, { field, op: "between", ...current }],
    sort: plan.sort.map((one) =>
      "measure" in one ? { measure: one.measure, direction: one.direction } : one,
    ),
  };
}

/* Currencies */

/** Those whose names are no other words. "Won", "real", "yen" and "all" would be found in every other question. */
const NAMED_CURRENCIES = ["USD", "EUR", "GBP", "EGP", "SAR", "AED", "KWD", "QAR", "JOD", "INR"];

/** Other words that sound like one: "the real total" is not about riyals, and "at dinner" not about dinars. */
const NO_CURRENCY = /(?<!\p{L})(?:real|dinner|diner|dream|duller)s?(?!\p{L})/giu;

/** The person asks for a currency that these amounts are not in. */
export interface OtherCurrency {
  field: string;
  /** What the amounts are in. */
  has: readonly string[];
  wants: string;
}

/** Amounts in pounds are no answer to "in dollars", and nothing here converts them. */
export function otherCurrency(plan: Plan, { profile, turns }: Grounds): OtherCurrency | null {
  // "The Fee (USD)" names a column.
  const texts = textsOf(turns).map((text) =>
    profile.fields
      .reduce((rest, { name }) => rest.replaceAll(name, " "), text)
      .replace(NO_CURRENCY, " "),
  );
  const wants = NAMED_CURRENCIES.filter((code) => texts.some((text) => namesCurrency(text, code)));
  const [first] = wants;
  if (first === undefined) return null;
  const used = [
    ...plan.where.map(({ field }) => field),
    ...(plan.kind === "summary" ? plan.measures.flatMap(fieldsOf) : plan.select),
  ];
  for (const name of used) {
    const field = profile.fields.find((one) => one.name === name);
    const has = (field?.currencies ?? []).filter((code) => code !== null);
    if (field?.type !== "money" || has.length === 0 || openSymbol(field)) continue;
    if (!has.some((code) => wants.includes(code))) return { field: name, has, wants: first };
  }
  return null;
}
const openSymbol = ({ ambiguities }: FieldProfile) =>
  ambiguities.some(({ kind }) => kind === "currency_symbol");

/** A condition that takes one of several currencies, although nobody has said which. */
export function unsaidCurrency(
  plan: Plan,
  { profile, turns, previousPlan }: Grounds,
): Filter | null {
  const texts = said(turns);
  return (
    plan.where.find((filter) => {
      const currency = "currency" in filter ? filter.currency : undefined;
      if (currency === undefined) return false;
      const field = profile.fields.find(({ name }) => name === filter.field);
      const isBefore = previousPlan?.where.some(
        (one) => one.field === filter.field && "currency" in one && one.currency === currency,
      );
      return (
        (field?.currencies?.length ?? 0) > 1 &&
        !isBefore &&
        !texts.some((text) => namesCurrency(text, currency))
      );
    }) ?? null
  );
}

/* Totals of what does not add up */

const TOTAL = whole(
  "totals?|sum|summed|overall|altogether|(?:ال)?(?:اجمال[يى]|مجموع)|(?:el ?)?(?:[ei]gmal[iy]|magmo[ou]?3)",
);
const AVERAGE = whole(
  "averages?|avg|mean|(?:ال)?(?:متوسط|معدل)|(?:el ?)?(?:motaw?as+[ei]t|mo3ad+al)",
);

/** "متوسط", but not "معدل", which is also a word for a rate. */
const AVERAGED = whole("averages?|avg|mean|(?:ال)?متوسط|(?:el ?)?motaw?as+[ei]t");
/** "Cost per night", "لكل ليلة", "في الساعة": one amount divided by another, and no total of it. */
const FOR_EACH =
  /(?<![\p{L}\p{N}])(?:per|(?:for |of )?(?:each|every)|(?:for|of) one|لكل|لل|في كل|في ال)(?: (?:the|one|single))? ?(\p{L}+)/gu;

/** Whether the person speaks of one amount for each of something, and not of the groups that the answer has. */
function speaksOfEach(texts: readonly string[], plan: Plan): boolean {
  const groups = plan.kind === "summary" ? plan.groupBy : [];
  const names = groups.flatMap(({ field, bucket }) => [
    ...wordsIn(flat(field)),
    ...(bucket ? [bucket] : []),
  ]);
  return texts.some((text) =>
    [...text.matchAll(FOR_EACH)].some(
      ([, word = ""]) => !names.some((one) => isWordFor(one, word)),
    ),
  );
}

/** The sum of a balance or a stock over several moments, as part of a plan. `levelOf` says what is known of a column. */
export function sumOverTime(
  plan: Plan,
  { fields }: DatasetProfile,
  levelOf: (field: FieldProfile) => Level | null | undefined = ({ level }) => level,
): { field: FieldProfile; level: Level } | null {
  if (plan.kind !== "summary") return null;
  for (const name of summedIn(plan.measures)) {
    const field = fields.find((one) => one.name === name);
    const level = field && levelOf(field);
    if (!level) continue;
    const range = fields.find((one) => one.name === level.date)?.range;
    if (!isRealSum(plan, level, range)) return { field, level };
  }
  return null;
}

/**
 * What the person's own words for an amount mean, as the model understands them: all that came in, what one of something costs, or how
 * much there was at one moment. It says so for every language, and the code decides what follows from it.
 */
export const ASKED = ["whole", "for_one", "at_one_moment"] as const;
export type Asked = (typeof ASKED)[number];

/** Words for a price, in both languages and in Latin letters. Only a reason to ask the model what they mean here. */
const PRICE = whole(
  "prices?|rates?|wages?|unit|(?:ال)?(?:سعر|اسعار|اجر|اجره|معدل|وحده)|(?:el ?)?(?:se3r|as3ar|mo3ad+al)",
);

/**
 * A price that a plan leaves out, although it adds something up and the person may have asked for that price. Somebody who asks in Arabic
 * about a table with English names cannot be compared with these names, so that only a reader of both languages can tell.
 */
export function priceLeftOut(
  plan: Plan,
  { profile, turns }: Grounds,
): { field: FieldProfile; isSpokenOf: (language: "en" | "ar") => boolean } | null {
  if (plan.kind !== "summary") return null;
  const added = plan.measures.flatMap((measure) => (measure.op === "sum" ? [measure.field] : []));
  const used = new Set([
    ...plan.measures.flatMap(fieldsOf),
    ...plan.where.map(({ field }) => field),
    ...plan.groupBy.map(({ field }) => field),
  ]);
  const prices = profile.fields.filter(({ name, unadded }) => unadded && !used.has(name));
  const field =
    prices.find(({ unadded }) => added.includes(unadded?.whole ?? "")) ?? prices[0] ?? null;
  if (added.length === 0 || !field) return null;
  return {
    field,
    isSpokenOf: (language) =>
      /\p{Script=Arabic}/u.test(field.name) !== (language === "ar") &&
      textsOf(turns).some((text) => PRICE.test(flat(text))),
  };
}

/** What a plan adds up. A sum divided by the number of its values is their average, and none of these. */
export const summedIn = (measures: readonly Measure[]): string[] =>
  measures.flatMap((measure) => {
    if (measure.op === "sum") return [measure.field];
    if (measure.op === "share") return measure.of.op === "sum" ? [measure.of.field] : [];
    if (measure.op !== "ratio" || measure.per.op !== "sum") return [];
    return [measure.of, measure.per].flatMap((part) => (part.op === "sum" ? [part.field] : []));
  });

/**
 * What the person wants the total of, although its values do not add up, where the plan gives them something else: an average, or the
 * whole amount for each unit. Both are true numbers, and neither is what they asked for. Only where there is something better to offer.
 */
export function totalReplaced(plan: Plan, { profile, turns }: Grounds): FieldProfile | null {
  if (plan.kind !== "summary" || !wantsTotal(turns)) return null;
  const texts = textsOf(turns).map(flat);
  if (speaksOfEach(texts, plan)) return null;
  const replaced = plan.measures.map((measure) => {
    if (measure.op === "avg") {
      const field = profile.fields.find(({ name }) => name === measure.field);
      return (field?.unadded?.whole ?? null) !== null || field?.level ? field : undefined;
    }
    if (measure.op !== "ratio" || measure.of.op !== "sum") return undefined;
    const { field: whole } = measure.of;
    return profile.fields.find(({ unadded }) => unadded?.whole === whole);
  });
  const [first] = replaced;
  return first && replaced.every((field) => field !== undefined) ? first : null;
}
export function wantsTotal(turns: readonly Turn[]): boolean {
  const texts = textsOf(turns).map(flat);
  return texts.some((text) => TOTAL.test(text)) && !texts.some((text) => AVERAGED.test(text));
}

/** Names that are also words for any amount. "The total" does not mean the column "Total". */
const ANY_AMOUNT = whole(
  "totals?|sum|amounts?|values?|numbers?|count|average|(?:ال)?(?:اجمالي|مجموع|مبلغ|قيمه|رقم|عدد|متوسط)",
);
/** The name without what stands in brackets at its end, such as a currency. Nobody says that. */
export const spoken = (name: string) =>
  wordsIn(flat(name.replace(/\s*[([][^)\]]*[)\]]\s*$/u, "") || name));

/** Where the words of a name stand next to each other. */
export const placeOf = (name: readonly string[], text: readonly string[]) =>
  text.findIndex((_, start) =>
    name.every((one, index) => {
      const word = text[start + index];
      return word !== undefined && isWordFor(one, word);
    }),
  );
/** Whether the person has said the name of this column, without its currency. */
export const isNamed = (column: string, turns: readonly Turn[]) =>
  textsOf(turns).some((text) => placeOf(spoken(column), wordsIn(flat(text))) !== -1);

/**
 * The amount that the person names as the table does, where the plan calculates with others that they have not named: "hourly rate",
 * answered with what was invoiced for each hour. The longest name wins.
 */
export function otherAmount(plan: Plan, { profile, turns }: Grounds): FieldProfile | null {
  if (plan.kind !== "summary") return null;
  const main = plan.measures.map((measure) =>
    measure.op === "ratio" || measure.op === "share" ? measure.of.field : measure.field,
  );
  // "How many sales" counts records, whatever the column "Sales" holds.
  if (main.length === 0 || main.some((name) => name === undefined)) return null;
  const used = new Set([
    ...plan.measures.flatMap(fieldsOf),
    ...plan.where.map(({ field }) => field),
    ...plan.groupBy.map(({ field }) => field),
  ]);
  const words = textsOf(turns).map((text) => wordsIn(flat(text)));
  const named = profile.fields
    .filter(({ type, totalsOnly }) => (type === "money" || type === "number") && !totalsOnly)
    .map((field) => ({ field, name: spoken(field.name) }))
    .filter(
      ({ name }) =>
        !name.every((word) => ANY_AMOUNT.test(word)) &&
        words.some((text) => placeOf(name, text) !== -1),
    )
    .sort((one, other) => other.name.length - one.name.length);
  const [found] = named;
  if (!found || used.has(found.field.name)) return null;

  /** The texts without that name, so that "hourly" in it does not stand for the column "Hours". */
  const rest = words.map((text) => {
    const start = placeOf(found.name, text);
    return start === -1 ? text : text.toSpliced(start, found.name.length, "\u0001");
  });
  const isSpokenOf = (column: string) => {
    const name = spoken(column);
    return (
      rest.some((text) => placeOf(name, text) !== -1) ||
      name.some(
        (one) =>
          one.length >= 3 &&
          !ANY_AMOUNT.test(one) &&
          words.some((text) => text.some((word) => isSameWord(one, word) || isSameWord(word, one))),
      )
    );
  };
  return main.some((name) => name !== undefined && isSpokenOf(name)) ? null : found.field;
}

/**
 * The person asks for a total of prices or grades, and gets their average, because a sum of them says nothing. They have to be told, or
 * they would take it for the total.
 */
export function averagesInstead(plan: Plan, { profile, turns }: Grounds): boolean {
  if (plan.kind !== "summary" || plan.measures.some(({ op }) => op === "sum")) return false;
  const texts = textsOf(turns).map(flat);
  return (
    texts.some((text) => TOTAL.test(text)) &&
    !texts.some((text) => AVERAGE.test(text)) &&
    plan.measures.some(
      (measure) =>
        measure.op === "avg" &&
        profile.fields.some(({ name, unadded }) => name === measure.field && unadded),
    )
  );
}

/* What is best */

/** They praise or blame, and do not say by what. "The most" and "the highest" stand next to what they are about. */
const JUDGED = whole(
  "best|worst|(?:ال)?(?:احسن|افضل|اسوا)(?:هم|ها|هن)?|(?:el ?)?(?:a7san|ahsan|afdal|aswa2?)(?:hom|ha)?",
);
/** "Best selling" and "worst rated" say by what, in a word that the table may have in another form. */
const JUDGED_BY = /(?<!\p{L})(?:best|worst)[ -]\p{L}{3,}(?:ing|ed)(?!\p{L})/u;

export interface UnsaidMerit {
  /** What the plan ranks by. Null for a number of records. */
  field: string | null;
  isWorst: boolean;
  /** Whether the person may have said it in a way that only a reader can tell. */
  isOpen: boolean;
  /** What else one could rank by. */
  fields: readonly string[];
}

/**
 * "The best candidate", ranked by something that the person has not named. The table does not say what is good, and neither does the
 * name of a column.
 */
export function unsaidMerit(
  plan: Plan,
  { profile, turns, previousPlan, personal = [] }: Grounds,
  language: "en" | "ar",
): UnsaidMerit | null {
  const texts = textsOf(turns);
  if (!texts.some((text) => JUDGED.test(flat(text)))) return null;
  const used = rankedBy(plan);
  if (used === null) return null;
  const matters = personal.flatMap((one) => (one.kind === "metrics" ? one.measures : []));
  if (used.length > 0 && used[0] === matters[0]?.field) return null;
  const before = previousPlan && rankedBy(previousPlan);
  if (before && before.join("\n") === used.join("\n")) return null;

  // "Product" in "Product cost" is what is ranked, and not by what.
  const things = plan.kind === "summary" ? plan.groupBy.map(({ field }) => field) : [];
  const named = things.flatMap((name) => wordsIn(flat(name)));
  const isNamed = (name: string) =>
    wordsIn(flat(name)).some(
      (word) =>
        word.length >= 3 && !named.some((one) => isWordFor(one, word)) && standsIn(word, texts),
    );
  if (used.some(isNamed)) return null;
  const field = used[0] ?? null;
  const isElsewhere = field === null || /\p{Script=Arabic}/u.test(field) !== (language === "ar");
  return {
    field,
    isWorst: texts.some((text) => WORST.test(flat(text))),
    isOpen: isElsewhere || texts.some((text) => JUDGED_BY.test(flat(text))),
    fields: profile.fields
      .filter(({ type, totalsOnly }) => RANKABLE.has(type) && !totalsOnly)
      .map(({ name }) => name),
  };
}
const WORST = whole("worst|(?:ال)?اسوا(?:هم|ها|هن)?|(?:el ?)?aswa2?(?:hom|ha)?");
const RANKABLE: ReadonlySet<string> = new Set(["number", "money", "percent"]);

/** The fields behind the first thing that a plan sorts by, none for a number of records. Null if it is in the order of its groups. */
function rankedBy(plan: Plan): string[] | null {
  const [first] = plan.sort;
  if (!first) return null;
  if ("field" in first) {
    return plan.kind === "records" ? [first.field] : null;
  }
  const measure =
    plan.kind === "summary" ? plan.measures.find((one) => one.as === first.measure) : undefined;
  return measure ? fieldsOf(measure) : null;
}

/* How many lines */

/** What the person has written in what still waits for its answer. */
const textsOf = (turns: readonly Turn[]) => said(openExchange(turns));

const ONLY = whole("only|just|single|one|بس|فقط|واحده?|bas|wa7ed|wa7da");
/** "أعلى قناتين", "a7san montageen": Arabic has a form of every word for two of it. */
const TWO = /(?<!\p{L})\p{L}{3,}(?:تين|teen|tein)(?!\p{L})/u;
const TWO_OF =
  /(?:^| )(?:(?:اعل[ىي]|اقل|اكبر|اصغر|افضل|احسن|اسوا|اك[تث]ر|اول|اخر) \p{L}{3,}ين|(?:a3la|a2al+|akbar|asghar|akt[ae]?r|a7san|ahsan|aswa2?|2?awel|a5er|akher) \p{L}{3,}(?:een|ein))(?!\p{L})/u;
/** As in the schema of a plan. With fewer lines than this, something is left out that would be there without a limit. */
const USUAL = 50;

/**
 * The plan with as many lines as the person wants. A limit that nobody has asked for is taken out, because it hides groups, also
 * one that shares the first place. One that was asked for and is missing is put in. Neither is worth asking about.
 */
export function withLinesSaid(plan: Plan, grounds: Grounds): Plan {
  const { profile, turns, previousPlan } = grounds;
  const texts = textsOf(turns);
  const statements: Statement[] = texts.map((text) => ({ text, question: null }));
  const columns = { names: profile.fields.map(({ name }) => name), limited: new Set<string>() };
  const { certain, possible } = linesSaid(statements, columns);
  const words = texts.map(flat);
  const wantsTwo = words.some((text) => TWO.test(text) || TWO_OF.test(text));
  const isRanked = plan.sort.length > 0;
  const [only, ...others] = [...certain].filter((text) => /^[1-9]\d{0,2}$/.test(text)).map(Number);
  const isDivided = plan.kind === "summary" && plan.groupBy.length > 1;
  if (only !== undefined && others.length === 0 && isRanked && !isDivided && only <= 200) {
    return { ...plan, limit: only };
  }
  const { limit } = plan;
  const isSaid =
    limit >= USUAL ||
    possible.has(String(limit)) ||
    previousPlan?.limit === limit ||
    (limit === 2 && wantsTwo) ||
    // "Which one is the highest?" shows all of a few groups, and only one of many records.
    (limit === 1 &&
      texts.some(ranksSomething) &&
      (plan.kind === "records" || words.some((text) => ONLY.test(text))));
  return isSaid ? plan : { ...plan, limit: USUAL };
}
