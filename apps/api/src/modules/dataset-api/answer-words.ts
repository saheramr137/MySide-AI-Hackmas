import { roundTo, toDecimal, toText, type Decimal } from "../datasets/decimal.js";
import type { Measure } from "../datasets/plan.js";
import type { FieldProfile } from "../datasets/profile.js";
import { dayWords, periodWords, unitWords } from "../speech/wording.js";

/*
 * The sentences of `answer-text.ts` in English and Egyptian Arabic. They know numbers, units and days, and nothing about what a table
 * is about. Digits are Latin in both. The page writes those outside of names in the way of its own language.
 */

export type Span = { from: string; to: string };
export type Direction = "up" | "down" | "same";
/** A name with a value, both in words already. */
export interface Line {
  /** "⁨Store⁩" or "November 2026". */
  name: string;
  /** "for ⁨Store⁩" or "in November 2026". */
  at: string;
  value: string;
}
/** What all lines come to. */
export interface Whole {
  direction: Direction;
  size: string;
  percent: string | null;
  from: string;
  to: string;
}
export interface Driving {
  /** Of the whole change, if every line went the same way. */
  share: string | null;
  /** The first one is larger than what went against it. */
  isLarger: boolean;
  /** Somebody has asked for those that went against the whole, such as "which fell most". */
  isOther: boolean;
}
/** One line that moved, or several that moved by the same. */
export interface Mover {
  names: readonly string[];
  direction: Direction;
  size: string;
  percent: string | null;
}
/** What stands on a line of the answer: the value of one or two fields. */
export type Label = readonly {
  field: string;
  /** Null for records without a value. */
  value: string | boolean | null;
  isPeriod: boolean;
}[];

/** Words by others, held apart from the sentence, so that no Arabic name can turn an English sentence around. */
const NAME = { length: 60 } as const;
export const isolated = (text: string) => {
  const plain = text.replace(/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\s]+/gu, " ").trim();
  const short =
    plain.length > NAME.length ? `${plain.slice(0, NAME.length - 1).trimEnd()}…` : plain;
  return `\u2068${short || "–"}\u2069`;
};

/** A number as a sentence has it, with at most two digits after the point. The table has the exact one. */
export function asSaid(exact: Decimal): Decimal {
  const size = toText(exact).replace(/^-/, "");
  // Of 0.00042 something has to be left.
  const isSmall = /^0\.0/.test(size);
  return roundTo(exact, isSmall ? Math.max(2, size.slice(2).search(/[1-9]/) + 2) : 2);
}
/** The same with its thousands apart. */
export function digits(value: string, isMoney: boolean): string {
  const exact = toDecimal(value);
  if (!exact) return value;
  const text = toText(asSaid(exact));
  const [, sign = "", whole = "0", fraction = ""] = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text) ?? [];
  const cents = isMoney && fraction.length === 1 ? `${fraction}0` : fraction;
  return `${sign}${whole.replace(/\B(?=(\d{3})+$)/g, ",")}${cents && `.${cents}`}`;
}
/** A share or a change, with one digit after the point. */
export const percent = (value: string) => {
  const exact = toDecimal(value);
  return `${exact ? toText(roundTo(exact, 1)) : value}%`;
};

export interface Words {
  amount: (value: string, unit: string | null) => string;
  /** A difference between two percentages. */
  points: (value: string) => string;
  /** "total ⁨Net Sales⁩". `isDay` if the results are days. */
  what: (measure: Measure, fieldOf: (name: string) => string, isDay: boolean) => string;
  label: (label: Label) => string;
  /** The label with its preposition. */
  at: (label: Label) => string;
  list: (parts: readonly string[]) => string;
  during: (span: Span) => string;
  period: (span: Span) => string;

  /* Conditions, as the beginning of a sentence */
  inPeriod: (span: Span, field: string | null) => string;
  dayFrom: (day: string, isIncluded: boolean, field: string | null) => string;
  dayTo: (day: string, isIncluded: boolean, field: string | null) => string;
  only: (values: readonly string[]) => string;
  without: (values: readonly string[]) => string;
  where: (parts: readonly string[]) => string;
  has: (field: string, values: readonly string[], isNot: boolean) => string;
  flag: (field: string, value: boolean) => string;
  limit: (
    field: string,
    op: "less_than" | "at_most" | "more_than" | "at_least" | "contains",
    value: string,
  ) => string;
  between: (field: string, from: string, to: string) => string;
  presence: (field: string, isPresent: boolean) => string;
  sentence: (conditions: readonly string[], body: string) => string;

  /* Bodies */
  totals: (parts: readonly { what: string; value: string }[], isPast: boolean) => string;
  counted: (count: string, isOne: boolean, isPast: boolean) => string;
  noValue: (what: string, reason: string) => string;
  apart: (what: string, amounts: readonly string[]) => string;
  /** `share` is how much of everything the first line is. */
  top: (
    what: string,
    isLowest: boolean,
    first: Line,
    others: readonly Line[],
    share: string | null,
  ) => string;
  topBy: (what: string, isLowest: boolean, first: Line, others: readonly Line[]) => string;
  /** How much it was, and then which was the most of it. Both were asked. */
  totalAndTop: (
    total: string,
    isLowest: boolean,
    first: Line,
    others: readonly Line[],
    share: string | null,
  ) => string;
  /** What part of everything the lines are. `all` is everything. */
  parts: (
    whole: string,
    all: string | null,
    isLowest: boolean,
    first: Line,
    others: readonly Line[],
  ) => string;
  /** What `what` puts before the whole for a part of it. */
  sharePrefix: RegExp;
  /** "78.1% of 9,982.10 EGP" */
  partOf: (share: string, all: string) => string;
  isNew: (lines: readonly Line[], period: string, before: string) => string;
  isGone: (lines: readonly Line[], period: string, before: string) => string;
  changeUnknown: (names: readonly string[], field: string) => string;
  shared: (what: string, isLowest: boolean, names: readonly string[], value: string) => string;
  allSame: (what: string, count: string, value: string) => string;
  overall: (parts: readonly { what: string; value: string }[]) => string;
  ahead: (first: string, second: string, by: string, percent: string | null) => string;
  opposite: (isLowest: boolean, line: Line) => string;
  /** Another line is the first by another measure. */
  otherMeasure: (what: string, isLowest: boolean, line: Line) => string;
  belowZero: (what: string, lines: readonly Line[], more: string | null) => string;
  /** Without saying which is first. */
  each: (what: string, lines: readonly Line[]) => string;
  emptyLines: (what: string, count: string, isOne: boolean, reason: string) => string;
  reasons: Readonly<
    Record<"no_values" | "no_records" | "zero_denominator" | "mixed_currency" | "withheld", string>
  >;
  someOf: (shown: string, total: string) => string;
  notComparable: string;

  went: (
    what: string,
    span: { from: string; to: string },
    values: { from: string; to: string },
    change: { direction: Direction; percent: string | null },
    isSteady: boolean,
  ) => string;
  extremes: (highest: Line, lowest: Line) => string;
  gaps: (count: string, isOne: boolean) => string;
  compared: (
    what: string,
    current: { value: string; during: string },
    previous: { value: string; during: string },
    change: { direction: Direction; size: string; percent: string | null },
  ) => string;
  comparedWithout: (what: string, missing: readonly string[]) => string;
  /** Which line made the difference, what went against it, and what all of them come to. */
  drove: (what: string, most: Mover, against: Mover | null, more: Driving, whole: Whole) => string;
  /** How often something is true for the records of one line, beside how many there are. */
  rate: (name: string, rate: string, known: string, others: string, isSameLine: boolean) => string;
  moved: (direction: "up" | "down", line: Line, percent: string | null) => string;

  records: (
    shown: string,
    total: string,
    order: { field: string; isDay: boolean; direction: "asc" | "desc" } | null,
    isPart: boolean,
    isOne: boolean,
  ) => string;
  nothing: string;
  nothingLeft: (condition: string) => string;
  range: (field: string, from: string, to: string) => string;

  took: (said: string, value: string) => string;
  noLonger: (condition: string) => string;
  /** The answer before was about a period, and this one is about every day. */
  widened: (period: string) => string;
  /** Something that they have asked as well, and that has no answer here. */
  leftOpen: (said: string) => string;
  /** What the data can show somebody who asks what to do. */
  advice: {
    largest: (line: Line, share: string) => string;
    rose: (lines: readonly Line[], before: string) => string;
    isTheirs: string;
  };
  backIn: (values: readonly string[]) => string;

  missing: (field: string, count: string, isOne: boolean) => string;
  unreadable: (field: string, count: string, isOne: boolean) => string;
  assumed: (field: string) => string;
  averageOfPercentages: (field: string) => string;
  sumOfUnits: (field: string) => string;
  sumOverTime: (field: string) => string;
  averageInstead: (field: string) => string;
  withheld: (count: string, isOne: boolean) => string;
  notFound: (field: string) => string;
  undecided: (field: string, count: string, isOne: boolean) => string;
  unfinished: (period: string) => string;
}

/** "Net Sales (EGP)" is "Net Sales" beside an amount, because that says EGP itself. */
export function plainName({ name, type, currencies }: FieldProfile): string {
  const unit = type === "percent" ? "%" : currencies?.length === 1 ? currencies[0] : null;
  if (!unit) return name;
  const end = new RegExp(
    `\\s*[([]\\s*${unit.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")}\\s*[)\\]]\\s*$`,
    "i",
  );
  return name.replace(end, "") || name;
}

const list = (parts: readonly string[], comma: string, last: string) =>
  parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(comma)}${last}${parts.at(-1)}`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const SAYS_TOTAL = /(?<!\p{L})(?:total|sum|إجمالي|اجمالي|مجموع)(?!\p{L})/iu;
const SAYS_AVERAGE = /(?<!\p{L})(?:average|avg|mean|متوسط)(?!\p{L})/iu;
const isMoney = (unit: string | null) => unit !== null && unit !== "%";

const en: Words = {
  amount: (value, unit) => {
    const number = digits(value, isMoney(unit));
    return unit === null
      ? number
      : unit === "%"
        ? `${number}%`
        : unit.startsWith("1/")
          ? `${number} per ${unit.slice(2)}`
          : `${number} ${unit}`;
  },
  points: (value) => `${digits(value, false)} percentage points`,
  what: (measure, fieldOf, isDay) => {
    if (measure.op === "ratio") {
      const { of, per } = measure;
      return `${of.field ? fieldOf(of.field) : "records"} per ${per.field ? fieldOf(per.field) : "record"}`;
    }
    if (measure.op === "share") {
      const { op, field } = measure.of;
      if (field === undefined) return "share of all records";
      const own = fieldOf(field);
      if (op === "count") return `share of all records with ${own}`;
      return `share of ${SAYS_TOTAL.test(field) ? own : `total ${own}`}`;
    }
    if (measure.field === undefined) return "number of records";
    const field = fieldOf(measure.field);
    switch (measure.op) {
      case "count":
        return `number of records with ${field}`;
      case "sum":
        return SAYS_TOTAL.test(measure.field) ? field : `total ${field}`;
      case "avg":
        return SAYS_AVERAGE.test(measure.field) ? field : `average ${field}`;
      case "min":
        return `${isDay ? "earliest" : "lowest"} ${field}`;
      case "max":
        return `${isDay ? "latest" : "highest"} ${field}`;
    }
  },
  label: (parts) =>
    parts
      .map(({ field, value, isPeriod }) =>
        value === null
          ? `records without ${isolated(field)}`
          : typeof value === "boolean"
            ? `${isolated(field)}: ${value ? "yes" : "no"}`
            : isPeriod
              ? (dayWords(value, "en") ?? isolated(value))
              : isolated(value),
      )
      .join(" / "),
  at: (parts) => {
    const [only, ...others] = parts;
    const isDay = typeof only?.value === "string" && /^\d{4}-\d\d-\d\d$/.test(only.value);
    const isTime = others.length === 0 && only?.isPeriod === true && only.value !== null;
    return `${isTime ? (isDay ? "on" : "in") : "for"} ${en.label(parts)}`;
  },
  list: (parts) => list(parts, ", ", " and "),
  during: (span) => {
    const words = periodWords(span, "en");
    return `${span.from === span.to ? "on" : words.includes(" to ") ? "from" : "in"} ${words}`;
  },
  period: (span) => periodWords(span, "en"),

  inPeriod: (span, field) => `${en.during(span)}${field ? ` (by ${field})` : ""}`,
  dayFrom: (day, isIncluded, field) =>
    `${isIncluded ? "from" : "after"} ${dayWords(day, "en") ?? day}${isIncluded ? " on" : ""}${field ? ` (by ${field})` : ""}`,
  dayTo: (day, isIncluded, field) =>
    `${isIncluded ? "up to" : "before"} ${dayWords(day, "en") ?? day}${field ? ` (by ${field})` : ""}`,
  only: (values) => `for ${en.list(values)}`,
  without: (values) => `without ${en.list(values)}`,
  where: (parts) => `where ${en.list(parts)}`,
  has: (field, values, isNot) => `${field} is ${isNot ? "not " : ""}${list(values, ", ", " or ")}`,
  flag: (field, value) => `${field} is ${value ? "yes" : "no"}`,
  limit: (field, op, value) =>
    `${field} ${{ less_than: "is less than", at_most: "is at most", more_than: "is more than", at_least: "is at least", contains: "contains" }[op]} ${value}`,
  between: (field, from, to) => `${field} is from ${from} to ${to}`,
  presence: (field, isPresent) => `${field} ${isPresent ? "has a value" : "is empty"}`,
  sentence: (conditions, body) => `${capital([...conditions, body].join(", "))}.`,

  totals: (parts, isPast) =>
    en.list(
      parts.map(
        ({ what, value }, index) =>
          `${index === 0 ? "the " : ""}${what} ${isPast ? "was" : "is"} ${value}`,
      ),
    ),
  counted: (count, isOne, isPast) =>
    `there ${isOne ? (isPast ? "was" : "is") : isPast ? "were" : "are"} ${count} ${isOne ? "record" : "records"}`,
  noValue: (what, reason) => `there is no ${what}, because ${reason}`,
  apart: (what, amounts) =>
    `the ${what} is ${en.list(amounts)}. Different currencies can't be added up`,
  top: (what, isLowest, first, others, share) =>
    `the ${isLowest ? "lowest" : "highest"} ${what} is ${first.value} ${first.at}${share ? `, ${share} of the total` : ""}${followed(others)}`,
  topBy: (what, isLowest, first, others) =>
    `ranked by ${what}, the ${isLowest ? "lowest" : "highest"} is ${first.value} ${first.at}${followed(others)}`,
  totalAndTop: (total, isLowest, first, others, share) =>
    `${total}. The ${isLowest ? "lowest" : "highest"} part is ${first.value} ${first.at}${share ? `, ${share} of the total` : ""}${followed(others)}`,
  parts: (whole, all, isLowest, first, others) =>
    `${isLowest ? "the smallest part is " : ""}${first.name}${isLowest ? ":" : " is"} ${first.value} of ${whole}${all ? ` (${all})` : ""}${followed(others)}`,
  sharePrefix: /^share of /,
  partOf: (share, all) => `${share} of ${all}`,
  isNew: (lines, period, before) =>
    `New in ${period}, without any record in ${before}: ${en.list(lines.map(({ name, value }) => `${name} (${value})`))}.`,
  isGone: (lines, period, before) =>
    `Without any record in ${period}: ${en.list(lines.map(({ name, value }) => `${name} (${value} in ${before})`))}.`,
  changeUnknown: (names, field) =>
    `How ${en.list(names)} changed is not known, because records there have no ${field}.`,
  shared: (what, isLowest, names, value) =>
    `${en.list(names)} share the ${isLowest ? "lowest" : "highest"} ${what}: ${value}`,
  allSame: (what, count, value) =>
    `the ${what} is the same for ${count === "2" ? "both" : `all ${count}`}: ${value}`,
  // What is added up has just been said, unless there are several.
  overall: (parts) => {
    const [only, ...others] = parts;
    if (!only || others.length > 0)
      return `All together: ${en.list(parts.map(({ what, value }) => `${what} ${value}`))}.`;
    const isCount = only.what.startsWith("number of records");
    return `All together: ${only.value}${isCount ? (only.value === "1" ? " record" : " records") : ""}.`;
  },
  ahead: (first, second, by, share) =>
    `${capital(first)} is ${by}${share ? ` (${share})` : ""} above ${second}.`,
  opposite: (isLowest, line) =>
    `The ${isLowest ? "lowest" : "highest"} is ${line.value} ${line.at}.`,
  otherMeasure: (what, isLowest, line) =>
    `By ${what}, the ${isLowest ? "lowest" : "highest"} is ${line.name} instead, with ${line.value}.`,
  belowZero: (what, lines, more) =>
    `The ${what} is below zero for ${en.list([...lines.map(({ name, value }) => `${name} (${value})`), ...(more ? [`${more} more`] : [])])}.`,
  each: (what, lines) =>
    `the ${what}: ${lines.map(({ name, value }) => `${name} ${value}`).join(", ")}`,
  emptyLines: (what, count, isOne, reason) =>
    `${count} ${isOne ? "line has" : "lines have"} no ${what}, because ${reason}.`,
  reasons: {
    no_values: "no record has a value for it",
    no_records: "there is no record",
    zero_denominator: "it would divide by zero",
    mixed_currency: "the amounts are in different currencies",
    withheld: "too few records are behind it",
  },
  someOf: (shown, total) => `the table shows ${shown} of ${total} lines`,
  notComparable: "The amounts are in different currencies, so they can't be added up or ranked.",

  went: (what, span, values, { direction, percent: size }, isSteady) => {
    const change =
      direction === "same" ? "which is the same" : `${direction}${size ? ` ${size}` : ""}`;
    return isSteady && direction !== "same"
      ? `the ${what} ${direction === "up" ? "rose" : "fell"} every time from ${span.from} to ${span.to}, from ${values.from} to ${values.to}${size ? ` (${direction} ${size})` : ""}`
      : `from ${span.from} to ${span.to}, the ${what} went from ${values.from} to ${values.to}, ${change}`;
  },
  extremes: (highest, lowest) =>
    `The highest is ${highest.value} ${highest.at}, and the lowest is ${lowest.value} ${lowest.at}.`,
  gaps: (count, isOne) =>
    `${count} ${isOne ? "period has" : "periods have"} no records and ${isOne ? "is" : "are"} not in the line.`,
  compared: (what, current, previous, { direction, size, percent: share }) =>
    `the ${what} is ${current.value} ${current.during}, against ${previous.value} ${previous.during}${
      direction === "same"
        ? ": no change"
        : `: ${direction === "up" ? "up" : "down"} ${size}${share ? ` (${share})` : ""}`
    }`,
  comparedWithout: (what, missing) =>
    `the ${what} can't be compared, because there is no value ${en.list(missing)}`,
  drove: (what, most, against, { share, isLarger, isOther }, whole) => {
    const by = ({ names, direction, size, percent: part }: Mover) =>
      `${names.length > 1 ? "each " : ""}${direction} ${size}${part ? ` (${part})` : ""}`;
    const went = (mover: Mover) => (mover.direction === "up" ? "rose" : "fell");
    const all =
      whole.direction === "same"
        ? `In all nothing has changed: ${whole.to}`
        : `In all it ${whole.direction === "up" ? "rose" : "fell"} by ${whole.size}${whole.percent ? ` (${whole.percent})` : ""}, from ${whole.from} to ${whole.to}`;
    if (isOther) {
      const asked = against
        ? `${en.list(against.names)} ${went(against)} most in ${what}: ${by(against)}`
        : `nothing ${most.direction === "up" ? "fell" : "rose"} in ${what}`;
      return `${asked}. ${en.list(most.names)} ${went(most)} most: ${by(most)}. ${all}`;
    }
    const rest = against
      ? whole.direction !== "same" && isLarger
        ? ` That ${most.direction === "up" ? "more than made up for" : "outweighed"} ${en.list(against.names)}, ${by(against)}.`
        : ` ${en.list(against.names)} went the other way: ${by(against)}.`
      : share && most.names.length === 1
        ? ` That is ${share} of the whole ${most.direction === "up" ? "rise" : "drop"}.`
        : "";
    return `${en.list(most.names)} contributed most to the change in ${what}: ${by(most)}.${rest} ${all}`;
  },
  rate: (name, rate, known, others, isSameLine) =>
    isSameLine
      ? `${capital(name)} also has the highest rate: ${rate} of its ${known} known values, against ${others} for the others.`
      : `By rate, ${name} is first: ${rate} of its ${known} known values, against ${others} for the others.`,
  moved: (direction, line, share) =>
    `The biggest ${direction === "up" ? "rise" : "drop"} is ${line.value}${share ? ` (${share})` : ""} ${line.at}.`,

  records: (shown, total, order, isPart, isOne) => {
    const what = isOne ? "record" : "records";
    const sorted = order
      ? `, ${order.isDay ? (order.direction === "desc" ? "latest" : "earliest") : order.direction === "desc" ? "highest" : "lowest"} ${order.field} first`
      : "";
    return isPart
      ? `here ${shown === "1" ? "is" : "are"} ${shown} of ${total} records${sorted}`
      : `${isOne ? "this is" : "here are"} ${isOne ? "the only" : "all"} ${isOne ? what : `${total} ${what}`}${isOne ? "" : sorted}`;
  },
  nothing: "no records fit",
  nothingLeft: (condition) => `Nothing is left with this condition: ${condition}.`,
  range: (field, from, to) => `In this table, ${field} goes from ${from} to ${to}.`,

  took: (said, value) => `I took ${said} to mean ${value}.`,
  noLonger: (condition) => `The condition “${condition}” no longer applies.`,
  widened: (period) => `This is about all dates now, and not only about ${period}.`,
  leftOpen: (said) => `I have no answer here to “${said}”. You can ask it on its own.`,
  advice: {
    largest: (line, share) => `The largest part to look at is ${line.name}, with ${share}.`,
    rose: (lines, before) =>
      `Higher than in ${before}: ${en.list(lines.map(({ name, value }) => `${name} (${value})`))}.`,
    isTheirs:
      "These are the parts that weigh most, which does not mean that they can be reduced: the data does not say what is fixed or necessary. That is yours to judge.",
  },
  backIn: (values) => `${en.list(values)} ${values.length > 1 ? "are" : "is"} included again.`,

  missing: (field, count, isOne) =>
    `${count} ${isOne ? "record has" : "records have"} no ${field} and ${isOne ? "is" : "are"} not counted.`,
  unreadable: (field, count, isOne) =>
    `${count} ${isOne ? "value" : "values"} of ${field} can't be read and ${isOne ? "is" : "are"} not counted.`,
  assumed: (field) => `${field} can be read in more than one way. I took the usual one.`,
  averageOfPercentages: (field) =>
    `This is a plain average of the percentages in ${field}, whatever the size of each record.`,
  sumOfUnits: (field) => `Each ${field} is for one unit, so adding them up gives no real total.`,
  sumOverTime: (field) =>
    `Each ${field} is how much there was at one moment, so adding up several moments gives no real total.`,
  averageInstead: (field) =>
    `This is an average and not a total: each ${field} is for one unit, so adding them up would say nothing.`,
  withheld: (count, isOne) =>
    `${count} ${isOne ? "line is" : "lines are"} hidden, because too few records are behind ${isOne ? "it" : "them"}.`,
  notFound: (field) => `One of the values you asked for does not occur in ${field}.`,
  undecided: (field, count, isOne) =>
    `${count} ${isOne ? "record has" : "records have"} no usable ${field}, so ${isOne ? "it is" : "they are"} left out.`,
  unfinished: (period) => `${capital(period)} is not over yet, so this can still change.`,
};
function followed(others: readonly Line[]) {
  const lines = others.map(({ name, value }) => `${name} with ${value}`);
  return lines.length > 0 ? `, followed by ${en.list(lines)}` : "";
}

/** Three to ten of something have a word of their own. */
const isFew = (count: string) => {
  const number = Number(count.replaceAll(",", ""));
  return number >= 3 && number <= 10;
};
/** "3 سجلات", "11 سجل", "سجل واحد". */
const recordsIn = (count: string) =>
  count === "1"
    ? "سجل واحد"
    : count === "2"
      ? "سجلين"
      : `${count} ${isFew(count) ? "سجلات" : "سجل"}`;
/** "8 قيم معروفة", "120 قيمة معروفة". Fewer than five are never spoken of. */
const knownIn = (count: string) => `${count} ${isFew(count) ? "قيم" : "قيمة"} معروفة`;
/** "و" and a name in Latin letters stand apart. Joined, the "و" would be read beside the end of the name, because that runs the other way. */
const and = (parts: readonly string[]) =>
  list(
    parts.map((part, index) =>
      index > 0 && /^\u2068?[a-z]/iu.test(part) ? `\u00a0${part}` : part,
    ),
    "، و",
    " و",
  );
/** "بـ" before a number or a name in other letters. */
const by = (value: string) => `بـ ${value}`;
/** In a sentence from right to left, a minus belongs to the left of its number, as the number itself is written. */
const signed = (number: string) => (number.startsWith("-") ? `\u200e${number}` : number);

const ar: Words = {
  amount: (value, unit) => {
    const number = signed(digits(value, isMoney(unit)));
    if (unit === null) return number;
    if (unit === "%") return `${number}%`;
    // In an Egyptian sentence "جنيه" and "دولار" need no country.
    return `${number} ${unitWords(unit, false, "ar-EG").replace(/ (?:مصري|أمريكي)$/, "")}`;
  },
  points: (value) => `${signed(digits(value, false))} نقطة مئوية`,
  what: (measure, fieldOf, isDay) => {
    if (measure.op === "ratio") {
      const { of, per } = measure;
      return `${of.field ? fieldOf(of.field) : "عدد السجلات"} لكل ${per.field ? fieldOf(per.field) : "سجل"}`;
    }
    if (measure.op === "share") {
      const { op, field } = measure.of;
      if (field === undefined) return "النسبة من كل السجلات";
      const own = fieldOf(field);
      if (op === "count") return `النسبة من كل السجلات اللي فيها ${own}`;
      return `النسبة من ${SAYS_TOTAL.test(field) ? own : `إجمالي ${own}`}`;
    }
    if (measure.field === undefined) return "عدد السجلات";
    const field = fieldOf(measure.field);
    switch (measure.op) {
      case "count":
        return `عدد السجلات اللي فيها ${field}`;
      case "sum":
        return SAYS_TOTAL.test(measure.field) ? field : `إجمالي ${field}`;
      case "avg":
        return SAYS_AVERAGE.test(measure.field) ? field : `متوسط ${field}`;
      case "min":
        return `${isDay ? "أول" : "أقل"} ${field}`;
      case "max":
        return `${isDay ? "آخر" : "أعلى"} ${field}`;
    }
  },
  label: (parts) =>
    parts
      .map(({ field, value, isPeriod }) =>
        value === null
          ? `السجلات اللي من غير ${isolated(field)}`
          : typeof value === "boolean"
            ? `${isolated(field)}: ${value ? "أيوه" : "لأ"}`
            : isPeriod
              ? (dayWords(value, "ar-EG") ?? isolated(value))
              : isolated(value),
      )
      .join(" / "),
  at: (parts) => `في ${ar.label(parts)}`,
  list: and,
  during: (span) => {
    const words = periodWords(span, "ar-EG");
    return `${span.from === span.to ? "يوم" : words.includes(" لحد ") ? "من" : "في"} ${words}`;
  },
  period: (span) => periodWords(span, "ar-EG"),

  inPeriod: (span, field) => `${ar.during(span)}${field ? ` (حسب ${field})` : ""}`,
  dayFrom: (day, isIncluded, field) =>
    `${isIncluded ? "من أول" : "بعد"} ${dayWords(day, "ar-EG") ?? day}${field ? ` (حسب ${field})` : ""}`,
  dayTo: (day, isIncluded, field) =>
    `${isIncluded ? "لحد" : "قبل"} ${dayWords(day, "ar-EG") ?? day}${field ? ` (حسب ${field})` : ""}`,
  only: (values) => `بالنسبة لـ ${and(values)}`,
  without: (values) => `من غير ${and(values)}`,
  where: (parts) => `للسجلات اللي ${and(parts)}`,
  has: (field, values, isNot) => `${field} فيها ${isNot ? "مش " : ""}${list(values, "، ", " أو ")}`,
  flag: (field, value) => `${field} فيها ${value ? "أيوه" : "لأ"}`,
  limit: (field, op, value) =>
    `${field} فيها ${{ less_than: "أقل من", at_most: "مش أكتر من", more_than: "أكتر من", at_least: "مش أقل من", contains: "كلمة" }[op]} ${value}`,
  between: (field, from, to) => `${field} فيها من ${from} لـ ${to}`,
  presence: (field, isPresent) => `${isPresent ? "فيها" : "مفيهاش"} ${field}`,
  sentence: (conditions, body) => `${[...conditions, body].join("، ")}.`,

  totals: (parts, isPast) =>
    and(parts.map(({ what, value }) => `${what} ${isPast ? "كان" : "هو"} ${value}`)),
  counted: (count, _isOne, isPast) => `${isPast ? "كان فيه" : "فيه"} ${recordsIn(count)}`,
  noValue: (what, reason) => `مفيش ${what}، لأن ${reason}`,
  apart: (what, amounts) => `${what} هو ${and(amounts)}. العملات المختلفة ما ينفعش تتجمع`,
  top: (what, isLowest, first, others, share) =>
    `${first.name} ${isLowest ? "الأقل" : "الأعلى"} في ${what} ${by(first.value)}${share ? ` (${share} من الإجمالي)` : ""}${then(others)}`,
  topBy: (what, isLowest, first, others) =>
    `بالترتيب حسب ${what}، ${first.name} ${isLowest ? "الأقل" : "الأعلى"} ${by(first.value)}${then(others)}`,
  totalAndTop: (total, isLowest, first, others, share) =>
    `${total}. ${isLowest ? "أقل" : "أكبر"} جزء ${first.name} ${by(first.value)}${share ? `، وده ${share} من الإجمالي` : ""}${then(others)}`,
  parts: (whole, all, isLowest, first, others) =>
    `${isLowest ? "أصغر جزء " : ""}${first.name} بيمثل ${first.value} من ${whole}${all ? ` (${all})` : ""}${then(others)}`,
  sharePrefix: /^النسبة من /,
  partOf: (share, all) => `${share} من ${all}`,
  isNew: (lines, period, before) =>
    `جديد في ${period}، ومالوش أي سجل في ${before}: ${and(lines.map(({ name, value }) => `${name} (${value})`))}.`,
  isGone: (lines, period, before) =>
    `مالوش أي سجل في ${period}: ${and(lines.map(({ name, value }) => `${name} (كان ${value} في ${before})`))}.`,
  changeUnknown: (names, field) =>
    `مش معروف ${and(names)} اتغير قد إيه، لأن فيه سجلات هناك من غير ${field}.`,
  shared: (what, isLowest, names, value) =>
    `${and(names)} متساويين في ${isLowest ? "أقل" : "أعلى"} ${bareCount(what)}: ${value}`,
  allSame: (what, count, value) =>
    `${what} واحد في ${count === "2" ? "الاتنين" : `الـ ${count} كلهم`}: ${value}`,
  // What is added up has just been said, unless there are several.
  overall: (parts) => {
    const [only, ...others] = parts;
    return only && others.length === 0
      ? `المجموع ${/^عدد السجلات/.test(only.what) ? recordsIn(only.value) : only.value}.`
      : `المجموع: ${and(parts.map(({ what, value }) => `${what.replace(/^إجمالي /, "")} ${value}`))}.`;
  },
  ahead: (first, second, size, share) =>
    `${first} أعلى من ${second} ${by(size)}${share ? ` (${share})` : ""}.`,
  opposite: (isLowest, line) => `${isLowest ? "الأقل" : "الأعلى"} ${line.name} ${by(line.value)}.`,
  otherMeasure: (what, isLowest, line) =>
    `أما في ${what}، ${isLowest ? "فالأقل" : "فالأعلى"} ${line.name} ${by(line.value)}.`,
  belowZero: (what, lines, more) =>
    `${what} تحت الصفر في ${and([...lines.map(({ name, value }) => `${name} (${value})`), ...(more ? [`${more} غيرهم`] : [])])}.`,
  each: (what, lines) =>
    `${what}: ${lines.map(({ name, value }) => `${name} ${value}`).join("، ")}`,
  emptyLines: (what, count, isOne, reason) =>
    `${isOne ? "سطر واحد" : `${count} سطر`} من غير ${what}، لأن ${reason}.`,
  reasons: {
    no_values: "مفيش سجل فيه القيمة دي",
    no_records: "مفيش أي سجل",
    zero_denominator: "القسمة هتبقى على صفر",
    mixed_currency: "المبالغ بعملات مختلفة",
    withheld: "السجلات اللي وراه قليلة جدًا",
  },
  someOf: (shown, total) => `الجدول فيه ${shown} من ${total} سطر`,
  notComparable: "المبالغ بعملات مختلفة، فما ينفعش تتجمع أو تترتب.",

  went: (what, span, values, { direction, percent: size }, isSteady) => {
    const change = `من ${values.from} لـ ${values.to}${size ? ` (${size})` : ""}`;
    if (direction === "same")
      return `من ${span.from} لحد ${span.to}، ${what} ${change}، يعني زي ما هو`;
    return isSteady
      ? `${what} ${direction === "up" ? "بيزيد" : "بيقل"} كل مرة من ${span.from} لحد ${span.to}: ${change}`
      : `من ${span.from} لحد ${span.to}، ${what} ${direction === "up" ? "زاد" : "قل"} ${change}`;
  },
  extremes: (highest, lowest) =>
    `الأعلى ${highest.value} ${highest.at}، والأقل ${lowest.value} ${lowest.at}.`,
  gaps: (count, isOne) =>
    `${isOne ? "فيه فترة واحدة" : `فيه ${count} فترات`} من غير سجلات، ومش موجودة في الخط.`,
  compared: (what, current, previous, { direction, size, percent: share }) =>
    `${what} ${current.value} ${current.during}، مقابل ${previous.value} ${previous.during}: ${
      direction === "same"
        ? "من غير تغيير"
        : `${direction === "up" ? "زيادة" : "نقص"} ${size}${share ? ` (${share})` : ""}`
    }`,
  comparedWithout: (what, missing) => `ما ينفعش نقارن ${what}، لأن مفيش قيمة ${and(missing)}`,
  drove: (what, most, against, { share, isLarger, isOther }, whole) => {
    const size = ({ names, direction, size: text, percent: part }: Mover) =>
      `${direction === "up" ? "زيادة" : "نقص"} ${text}${part ? ` (${part})` : ""}${names.length > 1 ? " لكل واحد" : ""}`;
    const all =
      whole.direction === "same"
        ? `في المجمل مفيش تغيير: ${whole.to}`
        : `في المجمل ${whole.direction === "up" ? "زاد" : "قلّ"} ${whole.size}${whole.percent ? ` (${whole.percent})` : ""}، من ${whole.from} لـ ${whole.to}`;
    const largest = (mover: Mover) =>
      `أكبر ${mover.direction === "up" ? "زيادة" : "نقص"} في ${what} كان في ${and(mover.names)}: ${size(mover)}`;
    if (isOther) {
      const asked = against
        ? largest(against)
        : `مفيش حاجة ${most.direction === "up" ? "قلّت" : "زادت"} في ${what}`;
      return `${asked}. ${largest(most)}. ${all}`;
    }
    const rest = against
      ? whole.direction !== "same" && isLarger
        ? ` وده ${most.direction === "up" ? "عوّض وزيادة" : "غطّى على"} ${size(against)} في ${and(against.names)}.`
        : ` و${and(against.names)} في الاتجاه التاني: ${size(against)}.`
      : share && most.names.length === 1
        ? ` وده ${share} من ${most.direction === "up" ? "الزيادة" : "النقص"} كله.`
        : "";
    return `أكبر تأثير على تغيير ${what} كان من ${and(most.names)}: ${size(most)}.${rest} ${all}`;
  },
  rate: (name, rate, known, others, isSameLine) =>
    isSameLine
      ? `${name} كمان الأعلى كنسبة: ${rate} من ${knownIn(known)} عنده، مقابل ${others} في الباقي.`
      : `أما كنسبة، فالأعلى ${name}: ${rate} من ${knownIn(known)} عنده، مقابل ${others} في الباقي.`,
  moved: (direction, line, share) =>
    `أكبر ${direction === "up" ? "زيادة" : "نقص"} ${line.value}${share ? ` (${share})` : ""} ${line.at}.`,

  records: (shown, total, order, isPart, isOne) => {
    const sorted = order
      ? `، ${order.isDay ? (order.direction === "desc" ? "الأحدث" : "الأقدم") : order.direction === "desc" ? "الأعلى" : "الأقل"} في ${order.field} الأول`
      : "";
    return isOne
      ? "ده السجل الوحيد"
      : isPart
        ? `${shown === "1" ? "ده سجل واحد" : `دول ${shown}`} من ${recordsIn(total)}${sorted}`
        : `دول كل السجلات، وعددهم ${total}${sorted}`;
  },
  nothing: "مفيش سجلات مطابقة",
  nothingLeft: (condition) => `مفيش حاجة فضلت مع الشرط ده: ${condition}.`,
  range: (field, from, to) => `في الجدول ده، ${field} من ${from} لحد ${to}.`,

  took: (said, value) => `فهمت إن ${said} معناها ${value}.`,
  noLonger: (condition) => `شرط «${condition}» مابقاش موجود.`,
  widened: (period) => `الإجابة دي عن كل التواريخ، مش ${period} بس.`,
  leftOpen: (said) => `مالقيتش إجابة هنا لـ «${said}». ممكن تسأله لوحده.`,
  advice: {
    largest: (line, share) => `أكبر جزء تبص عليه هو ${line.name}، بنسبة ${share}.`,
    rose: (lines, before) =>
      `اللي زاد عن ${before}: ${and(lines.map(({ name, value }) => `${name} (${value})`))}.`,
    isTheirs:
      "دي الأجزاء الأكبر، وده مش معناه إنها ينفع تقل: البيانات مابتقولش إيه الثابت أو الضروري. القرار ده ليك.",
  },
  backIn: (values) => `رجّعت ${and(values)} في الحساب.`,

  missing: (field, count, isOne) =>
    `${recordsIn(count)} من غير ${field}، ومش ${isOne ? "محسوب" : "محسوبين"}.`,
  unreadable: (field, count, isOne) =>
    `${isOne ? "قيمة واحدة" : `${count} قيمة`} في ${field} مش مقروءة، ومش محسوبة.`,
  assumed: (field) => `${field} ممكن تتقري بأكتر من طريقة، وأنا أخدت المعتادة.`,
  averageOfPercentages: (field) => `ده متوسط عادي للنسب اللي في ${field}، من غير حساب حجم كل سجل.`,
  sumOfUnits: (field) => `كل ${field} لوحدة واحدة، فجمعهم مش إجمالي حقيقي.`,
  sumOverTime: (field) =>
    `كل ${field} بيقول كان فيه كام في لحظة معيّنة، فجمع كذا لحظة مش إجمالي حقيقي.`,
  averageInstead: (field) => `ده متوسط مش إجمالي: كل ${field} لوحدة واحدة، فجمعهم مالوش معنى.`,
  withheld: (count, isOne) =>
    `${isOne ? "سطر واحد مخفي" : `${count} سطر مخفيين`}، لأن وراهم سجلات قليلة جدًا.`,
  notFound: (field) => `فيه قيمة طلبتها مش موجودة في ${field}.`,
  undecided: (field, count, isOne) =>
    `${recordsIn(count)} من غير ${field} واضح، فمش ${isOne ? "محسوب" : "محسوبين"}.`,
  unfinished: (period) => `${period} لسه ما خلصش، فالأرقام ممكن تتغير.`,
};
/** "أعلى عدد سجلات" */
const bareCount = (what: string) => what.replace(/^عدد السجلات$/, "عدد سجلات");
function then(others: readonly Line[]) {
  const lines = others.map(({ name, value }) => `${name} ${by(value)}`);
  return lines.length > 0 ? `، وبعده ${and(lines)}` : "";
}

export const WORDS = { en, ar } as const;
