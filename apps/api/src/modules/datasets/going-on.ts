import { daysLater, wholePeriod, type Span } from "./calendar.js";
import { openExchange, type Turn } from "./evidence.js";
import { AGAINST_ANOTHER, monthsNamed, namesTime, type Grounds } from "./grounding.js";
import { questionsIn } from "./parts.js";
import type { DatasetProfile } from "./profile.js";
import type { Filter, Plan } from "./plan.js";
import { shownPeriod } from "./pointing.js";
import { even as flat, whole } from "./readings.js";

/*
 * "What did I spend most of that on?" is about what the answer before was about: its month, and its records. A model that leaves this out answers
 * another question with numbers that are all right, and nobody sees it. So whatever somebody points back at stays, unless they say otherwise. No word
 * of any trade is known here, and nothing is added that the answer before did not have.
 */

/** An amount or records that were spoken of: everything that made them what they were. */
const THOSE = whole(
  "(?:that|this|the same|same) (?:amount|total|sum|number|figure|money|result|answer|value|part|group)|(?:those|these|the same) (?:\\p{L}+ )?\\p{L}+s|(?:of|from|in|among|within|out of|behind) (?:that|them|those|these|it)|" +
    "(?:ال)?(?:مبلغ|رقم|اجمالي|مجموع|نتيجه|فلوس|قيمه|عدد) (?:ده|دا|دي|هذا|هذه|ذلك|نفسه|نفسها)|نفس (?:ال)?(?:مبلغ|رقم|سجلات|نتيجه|حاجات)|(?:ال)?\\p{L}{2,}(?:ات|ين) (?:دي|دول|هذه|نفسها)|(?:من|في|ضمن|ورا) (?:ده|دول|دي)(?= *(?:$|[?؟.!،,]))|منه|منها|منهم|فيهم|" +
    "el ?(?:mablagh|rakam|magmoo?3) (?:da|dah|di)|menho|menha|menhom",
);
/** A time that was spoken of. In English "this month" is the one of today. */
const THEN = whole(
  "(?:that|the same|same) (?:\\p{L}+ )?(?:day|week|month|quarter|year|period|time)|(?:this|these) periods?|then|at that time|" +
    "(?:ال)?(?:يوم|اسبوع|شهر|ربع|سنه|فتره|مده|وقت) (?:ده|دا|دي|هذا|هذه|نفسه|نفسها)|نفس (?:ال)?(?:يوم|اسبوع|شهر|ربع|سنه|فتره|مده|وقت)|ساعتها|وقتها|" +
    "el ?(?:shahr|fatra|sana) (?:da|dah|di)|nafs el ?\\p{L}+",
);
/** Somebody who goes on speaking of the same. */
const GOES_ON =
  /^\s*(?:and|what about|how about|ok(?:ay)?[ ,]+(?:and|so|now)|so|also|then|طب|طيب|كمان|tab|tayeb|we)(?![\p{L}\p{N}])|^\s*و(?:ايه|انهي|اي|كام|هل|مين|فين|اكتر|اكثر|اكبر|اعلي|اقل|اصغر|حسب|كمان|لو|ده|دي|دول|في|بالنسبه|ليه|شهر|سنه|يوم|اسبوع)(?![\p{L}\p{N}])|^\s*وال\p{L}{2}/u;
/** They want more than that, and say so. */
const WIDENS = whole(
  "all time|of all times?|ever|so far|always|overall|in total since|since the (?:start|beginning)|all (?:the |my |our )?(?:months|periods|quarters|years|data|records|dates|days)|every (?:month|period|quarter|year)|each (?:month|period|quarter|year)|whole (?:table|file|data\\p{L}*|year)|any (?:month|period|time)|regardless|month by month|by (?:month|quarter|year)|monthly|over time|(?:without|no) (?:the )?(?:date|time|period|month) (?:filter|condition|limit)|" +
    "كل (?:ال)?(?:شهور|اشهر|تواريخ|فترات|سنين|سنوات|بيانات|سجلات|مدد|ايام)|كل (?:شهر|فتره|ربع|سنه)|شهر بشهر|شهريا|طول (?:ال)?(?:وقت|سنه|مده)|علي طول|من (?:الاول|البدايه)|في (?:ال)?(?:عموم|مجمل)|عموما|علي مدار|" +
    "kol el ?(?:shohoor|fatrat)|3ala tool",
);
/** The one right before or after what was spoken of. "Last month" is the one before today. */
const BEFORE = whole(
  "(?:the )?(?:previous|preceding|prior) (?:one|day|week|month|quarter|year|period)|(?:the )?(?:one|day|week|month|quarter|year|period) before(?: (?:that|it|this|then))?|" +
    "و?(?:ال)?(?:يوم|اسبوع|شهر|ربع|سنه|فتره)? ?و?(?:اللي|الي|ال) ?قبل(?:ه|ها|يه|يها|كده)|و?(?:ال)?(?:يوم|اسبوع|شهر|ربع|سنه|فتره) (?:ال)?(?:سابقه?)|" +
    "elly? 2?abl(?:o|aha|eeh)?",
);
const AFTER = whole(
  "(?:the )?following (?:one|day|week|month|quarter|year|period)|(?:the )?(?:one|day|week|month|quarter|year|period) after(?: (?:that|it|this))?|" +
    "و?(?:ال)?(?:يوم|اسبوع|شهر|ربع|سنه|فتره)? ?و?(?:اللي|الي|ال) ?بعد(?:ه|ها|يه|يها|كده)",
);
const LENGTHS: readonly (readonly [RegExp, min: number, max: number])[] = [
  [whole("day|(?:ال)?يوم"), 1, 1],
  [whole("week|(?:ال)?اسبوع"), 7, 7],
  [whole("month|(?:ال)?شهر"), 28, 31],
  [whole("quarter|(?:ال)?ربع"), 89, 92],
  [whole("year|(?:ال)?سنه"), 365, 366],
];

const COMPARES = whole(
  "compar\\p{L}*|versus|vs|against|differen\\p{L}*|\\p{L}{0,3}قارن\\p{L}*|(?:ال)?(?:مقارنه|فرق)|مقابل",
);
/** Words that mean nothing at all unless something was said before. */
const NEEDS_MORE = whole(
  "(?:that|this) (?:amount|total|sum|figure|money|result|value)|(?:that|the same) (?:day|week|month|quarter|year|period)|(?:one|day|week|month|quarter|year|period) (?:before|after) (?:that|it)|" +
    "(?:ال)?(?:مبلغ|رقم|اجمالي|مجموع|نتيجه|قيمه) (?:ده|دا|دي|هذا|هذه|ذلك)|نفس (?:ال)?(?:مبلغ|رقم|نتيجه|يوم|اسبوع|شهر|ربع|سنه|فتره|مده)|(?:ال)?(?:يوم|اسبوع|شهر|ربع|سنه|فتره) (?:اللي|الي) (?:قبل|بعد)(?:ه|ها|يه|يها)|" +
    "el ?(?:mablagh|magmoo?3) (?:da|dah)|nafs el ?(?:mablagh|shahr|fatra)",
  "gu",
);
const ANY_BACK = new RegExp(
  `${THOSE.source}|${THEN.source}|${BEFORE.source}|${AFTER.source}`,
  "gu",
);

/**
 * Whether the person points at something that is not there: nothing was answered before, or the last question had no answer. What they point at in the same
 * text is there, and a time that they name needs nothing else. Once they were asked, their reply says it.
 */
export function pointsAtNothing(turns: readonly Turn[], hasBefore: boolean): boolean {
  const exchange = openExchange(turns);
  if (exchange.some(({ from }) => from === "you")) return false;
  const text = flat(exchange.at(-1)?.text ?? "");
  const words = hasBefore ? ANY_BACK : NEEDS_MORE;
  const place = text.search(words);
  if (place === -1 || WIDENS.test(text) || namesTime([text.replace(words, " ")])) return false;
  const before = questionsIn(text.slice(0, place));
  return before.length < 2;
}
/** Whether any of it points back, also where they were asked about it since. */
export const pointsBack = (turns: readonly Turn[]) =>
  wordsOf(turns).some((text) => text.search(ANY_BACK) !== -1);

/** The month that the last record is from, to offer where no time is known. */
export function latestMonth({ fields }: DatasetProfile): Span | null {
  const range = fields.find(({ type, range: days }) => type === "date" && days)?.range;
  return range ? wholePeriod(range.to.slice(0, 7)) : null;
}

/** A condition on days that only repeats one of two periods that are compared. With it the plan would be refused, and without it nothing is lost. */
export function withoutRepeatedPeriod<
  One extends { field: string; op: string; from?: unknown; to?: unknown },
>(where: readonly One[], compare: { field: string; current: Span; previous: Span } | undefined) {
  if (!compare) return [...where];
  const { field, current, previous } = compare;
  return where.filter(
    (one) =>
      one.field !== field ||
      one.op !== "between" ||
      ![current, previous].some(({ from, to }) => one.from === from && one.to === to),
  );
}

/**
 * "Compare December with November", planned as two months side by side. The same months as two periods have their difference as well, which was asked for.
 */
export function asComparison(plan: Plan, { profile, turns }: Grounds): Plan {
  if (plan.kind !== "summary" || plan.compare) return plan;
  const division = plan.groupBy.find(({ bucket }) => bucket === "month");
  const [days, ...others] = plan.where.filter(({ field }) => field === division?.field);
  if (!division || !days || others.length > 0 || days.op !== "between") return plan;
  if (!profile.fields.some(({ name, type }) => name === division.field && type === "date"))
    return plan;
  if (
    !wordsOf(turns).some(
      (text) => COMPARES.test(text) && (AGAINST_ANOTHER.test(text) || monthsNamed(text).length > 1),
    )
  )
    return plan;
  const [from, to] = [String(days.from), String(days.to)];
  const [previous, current] = [wholePeriod(from.slice(0, 7)), wholePeriod(to.slice(0, 7))];
  const isTwo =
    previous?.from === from && current?.to === to && daysLater(previous.to, 1) === current.from;
  if (!isTwo) return plan;
  return {
    ...plan,
    where: plan.where.filter((one) => one !== days),
    groupBy: plan.groupBy.filter((one) => one !== division),
    compare: { field: division.field, current, previous },
    sort: plan.sort.filter((one) => !("field" in one) || one.field !== division.field),
  };
}
const wordsOf = (turns: readonly Turn[]) =>
  openExchange(turns).flatMap(({ from, text }) => (from === "person" ? [flat(text)] : []));

/** The days that a plan is about, and nothing else. Null if it is about all of them. */
export function scopeOf(plan: Plan, isDate: (name: string) => boolean): Filter[] {
  const days = plan.where.filter(({ field }) => isDate(field));
  return plan.kind === "summary" && plan.compare
    ? [...days, { field: plan.compare.field, op: "between", ...plan.compare.current }]
    : days;
}

/** The plan with what the person has pointed back at, or the period beside it. */
export function goingOn(plan: Plan, grounds: Grounds): Plan {
  const { profile, turns, previousPlan } = grounds;
  const texts = wordsOf(turns);
  if (!previousPlan || texts.length === 0) return plan;
  const isDate = (name: string) =>
    profile.fields.some((field) => field.name === name && field.type === "date");
  const says = (words: RegExp) => texts.some((text) => words.test(text));
  const isCompared = plan.kind === "summary" && plan.compare !== undefined;
  const period = shownPeriod(previousPlan, profile);

  const beside = says(BEFORE) ? "before" : says(AFTER) ? "after" : null;
  // "And the month before?" wants that one. Beside another only if they speak of a change.
  const speaksOfBoth = says(AGAINST_ANOTHER) || says(COMPARES);
  const isOnlyBeside = !isCompared || !speaksOfBoth;
  if (beside && period && isOnlyBeside && isAsLong(period, texts)) {
    const { from, to } = period[beside];
    const where: Filter[] = [
      ...plan.where.filter(({ field }) => field !== period.field),
      { field: period.field, op: "between", from, to },
    ];
    if (plan.kind === "records" || !plan.compare) return { ...plan, where };
    const { compare, ...single } = plan;
    void compare;
    const sort = plan.sort.map((one) =>
      "measure" in one ? { measure: one.measure, direction: one.direction } : one,
    );
    return { ...single, where, sort };
  }
  if (says(WIDENS)) return plan;
  const isThose = says(THOSE);
  const isThen = isThose || says(THEN);
  const goesOn = isThen || says(GOES_ON);
  if (!goesOn) return plan;

  const added: Filter[] = [];
  const hasDays =
    isCompared ||
    plan.where.some(({ field }) => isDate(field)) ||
    // "That month, day by day" stays in it. By month, there would be one line.
    (plan.kind === "summary" &&
      plan.groupBy.some(({ field, bucket }) => isDate(field) && (!isThen || bucket !== "day")));
  const isNamed = namesTime(texts.map((text) => text.replace(ANY_BACK, " ")));
  if (!hasDays && !isNamed) added.push(...scopeOf(previousPlan, isDate));
  if (isThose) {
    const isOpen = (name: string) =>
      !plan.where.some(({ field }) => field === name) &&
      !(plan.kind === "summary" && plan.groupBy.some(({ field }) => field === name));
    added.push(...previousPlan.where.filter(({ field }) => !isDate(field) && isOpen(field)));
  }
  return added.length > 0 ? { ...plan, where: [...plan.where, ...added] } : plan;
}

/** "The month before" a quarter is not the quarter before it. */
function isAsLong({ from, to }: Span, texts: readonly string[]): boolean {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  const named = LENGTHS.filter(([word]) => texts.some((text) => word.test(text)));
  return named.length === 0 || named.some(([, min, max]) => days >= min && days <= max);
}
