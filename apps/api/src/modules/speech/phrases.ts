import type { DatasetAnswer, DatasetFilter } from "@myside/contracts";
import type { SpokenLocale, SpokenWarningCode } from "./wording.js";

/*
 * The sentences of a spoken answer in natural English and Egyptian Arabic. Everything that comes from a table has already
 * been made safe by `labelWords`.
 */

/** What was calculated, with the names of the fields as they are spoken. */
export type Metric =
  | { kind: "records" }
  | { kind: "present"; field: string }
  | { kind: "sum" | "average" | "lowest" | "highest"; field: string }
  | { kind: "ratio"; of: string; per: string }
  /** A part of everything. Null for records. */
  | { kind: "share"; of: string | null }
  /** A division of which the evidence names one part only. */
  | { kind: "rate"; field: string | null };

export interface Empty {
  reason: "no_values" | "no_records" | "zero_denominator" | "mixed_currency" | "withheld";
  /** One for each currency. */
  amounts: readonly string[];
}

export interface SpokenChange {
  current: string;
  previous: string;
  /** Null if one of the two has no value. */
  change: {
    direction: "up" | "down" | "same";
    size: string;
    percent: string | null;
    isFromZero: boolean;
  } | null;
}

interface Periods {
  current: string;
  previous: string;
}

/** A group that moved, or several that moved by the same. */
export interface SpokenMover {
  names: readonly string[];
  direction: "up" | "down";
  size: string;
  percent: string | null;
}
export interface SpokenDrivers {
  metric: Metric;
  where: string;
  periods: Periods;
  most: SpokenMover;
  against: SpokenMover | null;
  /** The first one is larger than what went against it. */
  isLarger: boolean;
  /** Somebody has asked for those that went against the whole. */
  isOther: boolean;
  whole: { direction: "up" | "down" | "same"; size: string; percent: string | null; now: string };
}

export interface Ranking {
  metric: Metric;
  where: string;
  direction: "asc" | "desc";
  /** Set if the groups are ordered by how much they changed. */
  change: Periods | null;
  /** Some groups have no value, so the ranking is only about the others. */
  isAmongValues: boolean;
  names: readonly string[];
  value: string;
  opposite: { names: readonly string[]; value: string } | null;
}

/** What is said right before the conditions: "some records", "the records", or something else. */
export type BeforeConditions = "one record" | "some records" | "the records" | "other";

type Operator = Exclude<DatasetFilter["op"], "in" | "between" | "is_missing" | "is_present">;

export interface Phrases {
  comma: string;
  hiddenField: string;
  hiddenGroup: string;
  hiddenValue: string;
  hiddenCurrency: string;
  minus: (number: string) => string;
  about: (amount: string) => string;
  percent: (number: string) => string;
  points: (number: string, isOne: boolean) => string;
  noCurrency: (number: string) => string;
  noValue: (empty: Empty) => string;
  count: (number: string, count: number) => string;
  yesOrNo: (value: boolean) => string;
  withoutField: (field: string) => string;
  flag: (field: string, value: boolean) => string;

  noRecords: (where: string) => string;
  records: (count: string, where: string, isShortened: boolean) => string;
  counted: (metric: Metric, count: string, where: string, isOne: boolean) => string;
  total: (metric: Metric, where: string, value: string) => string;
  withoutValue: (metric: Metric, where: string, empty: Empty) => string;
  change: (change: SpokenChange, periods: Periods | null) => string;
  compared: (metric: Metric, where: string, change: SpokenChange, periods: Periods) => string;
  groups: (
    metric: Metric,
    where: string,
    lines: readonly { name: string; value: string }[],
    periods: Periods | null,
    isPart: boolean,
  ) => string;
  /** Which group made the difference, what went against it, and what all of them come to. */
  drove: (drivers: SpokenDrivers) => string;
  ranked: (ranking: Ranking) => string;
  /** One group has half of everything, or more. */
  mostOf: (name: string, share: string) => string;
  groupCount: (number: string, count: number) => string;
  /** `areShown`: whether the page has them. */
  moreGroups: (number: string, count: number, areShown: boolean) => string;
  withheldGroups: (number: string, count: number) => string;
  allWithheld: (metric: Metric, where: string) => string;

  where: (conditions: readonly string[], after: BeforeConditions) => string;
  manyConditions: (number: string) => string;
  presence: (field: string, isPresent: boolean) => string;
  during: (field: string, period: string) => string;
  between: (field: string, from: string, to: string) => string;
  oneOf: (field: string, values: readonly string[]) => string;
  oneOfMany: (field: string, number: string) => string;
  compare: (field: string, op: Operator, value: string, isDate: boolean) => string;

  note: (caveats: readonly string[]) => string;
  warning: (code: SpokenWarningCode, field: string | null, count: string, of: number) => string;
  undecided: (count: string, of: number) => string;
  limitation: (limitation: DatasetAnswer["limitations"][number]) => string | null;
}

const list = (parts: readonly string[], comma: string, last: string) =>
  parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(comma)}${last}${parts.at(-1)}`;

const inEnglish = (metric: Metric): string => {
  switch (metric.kind) {
    case "records":
      return "the number of records";
    case "present":
      return `the number of records with a value for ${metric.field}`;
    case "sum":
      return `total ${metric.field}`;
    case "average":
      return `average ${metric.field}`;
    case "lowest":
      return `the lowest ${metric.field}`;
    case "highest":
      return `the highest ${metric.field}`;
    case "ratio":
      return `${metric.of} divided by ${metric.per}`;
    case "share":
      return metric.of === null ? "the share of all records" : `the share of total ${metric.of}`;
    case "rate":
      return metric.field === null ? "the calculated rate" : `the rate from ${metric.field}`;
  }
};
/** Before "highest" and "lowest", which already have an article. */
const bareEnglish = (metric: Metric) => inEnglish(metric).replace(/^the /, "");
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const englishEmpty = ({ reason, amounts }: Empty): string => {
  switch (reason) {
    case "no_values":
      return "no value";
    case "no_records":
      return "no record";
    case "zero_denominator":
      return "no result, because it would divide by zero";
    case "mixed_currency":
      return amounts.length > 0
        ? `${list(amounts, ", ", " and ")}, not added together`
        : "no result, because the currencies differ";
    case "withheld":
      return "a protected value";
  }
};

const ENGLISH_OPERATORS: Record<Operator, [plain: string, forDays: string]> = {
  equals: ["is", "is"],
  not_equals: ["is not", "is not"],
  contains: ["contains", "contains"],
  less_than: ["is less than", "is before"],
  at_most: ["is at most", "is no later than"],
  more_than: ["is more than", "is after"],
  at_least: ["is at least", "is no earlier than"],
};

const english: Phrases = {
  comma: ", ",
  hiddenField: "a field named on the page",
  hiddenGroup: "one named on the page",
  hiddenValue: "the value on the page",
  hiddenCurrency: "in the currency on the page",
  minus: (number) => `minus ${number}`,
  about: (amount) => `about ${amount}`,
  percent: (number) => `${number} percent`,
  points: (number, isOne) => `${number} percentage ${isOne ? "point" : "points"}`,
  noCurrency: (number) => `${number} without a currency`,
  noValue: englishEmpty,
  count: (number, count) => `${number} ${count === 1 ? "record" : "records"}`,
  yesOrNo: (value) => (value ? "yes" : "no"),
  withoutField: (field) => `without ${field}`,
  flag: (field, value) => `${field} ${value ? "yes" : "no"}`,

  noRecords: (where) => `I found no records${where}.`,
  records: (count, where, isShortened) =>
    `I found ${count}${where}. ${isShortened ? "The first ones are" : "The list is"} on the page.`,
  counted: (metric, count, where, isOne) =>
    metric.kind === "present"
      ? `${upper(count)}${where} ${isOne ? "has" : "have"} a value for ${metric.field}.`
      : `There ${isOne ? "is" : "are"} ${count}${where}.`,
  total: (metric, where, value) => `${upper(inEnglish(metric))}${where} is ${value}.`,
  withoutValue: (metric, where, empty) => {
    const what = `${upper(inEnglish(metric))}${where}`;
    switch (empty.reason) {
      case "no_values":
      case "no_records":
        return `${what} has no value, because no record has one to use. That is not zero.`;
      case "zero_denominator":
        return `${what} can't be calculated, because it would divide by zero.`;
      case "mixed_currency":
        return empty.amounts.length > 0
          ? `${what} is ${list(empty.amounts, ", ", " and ")}. Different currencies are not added together.`
          : `${what} can't be calculated, because the amounts are in different currencies.`;
      case "withheld":
        return `${what} is withheld, to protect single records.`;
    }
  },
  change: ({ current, previous, change }, periods) => {
    const now = periods ? `${current} in ${periods.current}` : current;
    const before = periods ? `${previous} in ${periods.previous}` : previous;
    if (!change) return `${now}, and ${before}${periods ? "" : " before"}`;
    if (change.direction === "same")
      return `${now}, the same as${periods ? " in " : " before"}${periods?.previous ?? ""}`;
    const share = change.percent ? `, or ${change.percent},` : "";
    return `${now}, ${change.direction} ${change.size}${share} from ${before}`;
  },
  compared: (metric, where, change, periods) =>
    `${upper(inEnglish(metric))}${where} was ${english.change(change, periods)}.${
      change.change?.isFromZero ? " A change from zero has no percentage." : ""
    }`,
  groups: (metric, where, lines, periods, isPart) => {
    const about = `${upper(inEnglish(metric))}${where}${
      periods ? `, ${periods.current} compared with ${periods.previous}` : ""
    }`;
    const parts = lines.map(({ name, value }) => `${name}, ${value}`);
    return `${about}${isPart ? ", for example" : ""}: ${parts.join("; ")}.`;
  },
  drove: ({ metric, where, periods, most, against, isLarger, isOther, whole }) => {
    const all = (names: readonly string[]) => list(names, ", ", " and ");
    const by = ({ names, direction, size, percent }: SpokenMover) =>
      `${names.length > 1 ? "each " : ""}${direction} ${size}${percent ? `, or ${percent}` : ""}`;
    const went = ({ direction }: SpokenMover) => (direction === "up" ? "rose" : "fell");
    const about = `${inEnglish(metric)}${where}, ${periods.current} compared with ${periods.previous}`;
    const end =
      whole.direction === "same"
        ? `In all nothing has changed: ${whole.now}.`
        : `In all it ${whole.direction === "up" ? "rose" : "fell"} by ${whole.size}${whole.percent ? `, or ${whole.percent},` : ""} to ${whole.now}.`;
    if (isOther) {
      const asked = against
        ? `${all(against.names)} ${went(against)} most in ${about}: ${by(against)}.`
        : `Nothing ${most.direction === "up" ? "fell" : "rose"} in ${about}.`;
      return `${asked} ${all(most.names)} ${went(most)} most: ${by(most)}. ${end}`;
    }
    const rest = against
      ? whole.direction !== "same" && isLarger
        ? ` That ${most.direction === "up" ? "more than made up for" : "outweighed"} ${all(against.names)}, ${by(against)}.`
        : ` ${all(against.names)} went the other way: ${by(against)}.`
      : "";
    return `${all(most.names)} contributed most to the change in ${about}: ${by(most)}.${rest} ${end}`;
  },
  ranked: ({ metric, where, direction, change, isAmongValues, names, value, opposite }) => {
    const who = `${isAmongValues ? "Of the groups with a value, " : ""}${list(names, ", ", " and ")}`;
    const have = names.length > 1 ? "share" : "has";
    if (change) {
      const kind = direction === "asc" ? "drop" : "rise";
      return `${who} ${have} the biggest ${kind} in ${bareEnglish(metric)}${where}, ${change.current} compared with ${change.previous}: ${value}.`;
    }
    const [end, other] = direction === "asc" ? ["lowest", "highest"] : ["highest", "lowest"];
    const rest = opposite
      ? `, and ${list(opposite.names, ", ", " and ")} the ${other}, at ${opposite.value}`
      : "";
    return `${who} ${have} the ${end} ${bareEnglish(metric)}${where}, at ${value}${rest}.`;
  },
  mostOf: (name, share) => `${name} alone is ${share} of all of them together.`,
  groupCount: (number) => `There are ${number} groups in all.`,
  moreGroups: (number, count, areShown) =>
    areShown
      ? `${number} more ${count === 1 ? "is" : "are"} on the page.`
      : `${number} more ${count === 1 ? "group is" : "groups are"} not included here.`,
  withheldGroups: (number, count) =>
    `${number} ${count === 1 ? "group is" : "groups are"} withheld, to protect single records.`,
  allWithheld: (metric, where) =>
    `${upper(inEnglish(metric))}${where} is withheld for every group, to protect single records.`,

  where: (conditions) => ` where ${list(conditions, ", ", " and ")}`,
  manyConditions: (number) => ` with the ${number} conditions on the page`,
  presence: (field, isPresent) => `${field} ${isPresent ? "has a value" : "is missing"}`,
  during: (field, period) => `${field} is in ${period}`,
  between: (field, from, to) => `${field} is between ${from} and ${to}`,
  oneOf: (field, values) => `${field} is ${list(values, ", ", " or ")}`,
  oneOfMany: (field, number) => `${field} is one of ${number} values`,
  compare: (field, op, value, isDate) =>
    `${field} ${ENGLISH_OPERATORS[op][isDate ? 1 : 0]} ${value}`,

  note: (caveats) => `Note: ${list(caveats, ", ", ", and ")}.`,
  warning: (code, field, count, of) => {
    const has = of === 1 ? "has" : "have";
    switch (code) {
      case "missing_values":
        return `${count} ${has} no ${field}`;
      case "conflicting_values":
        return `${count} ${has} a value for ${field} that can't be read and wasn't used`;
      case "assumed_interpretation":
        return `${field} can be read in more than one way, and the usual one was used`;
      case "average_of_percentages":
        return "this is an average of percentages, whatever the size of each record";
      case "sum_of_unit_values":
        return `each ${field} is for one unit, so their sum is not a total amount`;
      case "sum_over_time":
        return `each ${field} is how much there was at one moment, so their sum is not a total amount`;
      case "value_not_found":
        return `a value you asked for doesn't occur in ${field}`;
    }
  },
  undecided: (count, of) =>
    `${count} ${of === 1 ? "was" : "were"} left out, because a value for the conditions is missing or unclear`,
  limitation: (limitation) => {
    switch (limitation) {
      case "only_records_you_may_see":
        return null;
      case "current_period_unfinished":
        return "the later period isn't over yet";
      case "read_as_you_said":
        return "a column was read the way you said";
      case "value_matched_by_sound":
        return "a name was matched by its sound, so please check it on the page";
      case "value_matched_by_meaning":
        return "a word of yours was matched by its meaning, so please check it on the page";
      case "average_instead_of_total":
        return "this is an average, because a total of these values would say nothing";
    }
  },
};

/** "الـ Cost", but an Arabic name stays as somebody wrote it. */
const the = (field: string) => (/^\p{Script=Latin}/u.test(field) ? `الـ ${field}` : field);

const inArabic = (metric: Metric): string => {
  switch (metric.kind) {
    case "records":
      return "عدد السجلات";
    case "present":
      return `عدد السجلات اللي فيها ${the(metric.field)}`;
    case "sum":
      return `إجمالي ${the(metric.field)}`;
    case "average":
      return `متوسط ${the(metric.field)}`;
    case "lowest":
      return `أقل قيمة في ${the(metric.field)}`;
    case "highest":
      return `أعلى قيمة في ${the(metric.field)}`;
    case "ratio":
      return `${the(metric.of)} مقسوم على ${the(metric.per)}`;
    case "share":
      return metric.of === null ? "النسبة من كل السجلات" : `النسبة من إجمالي ${the(metric.of)}`;
    case "rate":
      return metric.field === null ? "المعدل المحسوب" : `المعدل المحسوب من ${the(metric.field)}`;
  }
};

const arabicEmpty = ({ reason, amounts }: Empty): string => {
  switch (reason) {
    case "no_values":
      return "مفيش قيمة";
    case "no_records":
      return "مفيش سجلات";
    case "zero_denominator":
      return "مفيش نتيجة عشان القسمة على صفر";
    case "mixed_currency":
      return amounts.length > 0
        ? `${list(amounts, "، ", " و")}، من غير ما يتجمعوا على بعض`
        : "مفيش نتيجة عشان العملات مختلفة";
    case "withheld":
      return "قيمة محجوبة";
  }
};

const ARABIC_OPERATORS: Record<Operator, [plain: string, forDays: string]> = {
  equals: ["", "يوم"],
  not_equals: ["مش", "مش يوم"],
  contains: ["فيه", "فيه"],
  less_than: ["أقل من", "قبل"],
  at_most: ["مش أكتر من", "لحد"],
  more_than: ["أكتر من", "بعد"],
  at_least: ["مش أقل من", "من أول"],
};

const arabicGroups = (number: string, count: number) =>
  count === 1
    ? "مجموعة واحدة"
    : count === 2
      ? "مجموعتين"
      : `${number} ${isFew(count) ? "مجموعات" : "مجموعة"}`;
/** After 3 to 10, and after 103 to 110, Arabic has the plural. */
const isFew = (count: number) => count % 100 >= 3 && count % 100 <= 10;

const arabic: Phrases = {
  comma: "، ",
  hiddenField: "عمود اسمه على الصفحة",
  hiddenGroup: "مجموعة اسمها على الصفحة",
  hiddenValue: "القيمة اللي على الصفحة",
  hiddenCurrency: "بالعملة اللي على الصفحة",
  minus: (number) => `سالب ${number}`,
  about: (amount) => `حوالي ${amount}`,
  percent: (number) => `${number} في المية`,
  points: (number) => `${number} نقطة مئوية`,
  noCurrency: (number) => `${number} من غير عملة`,
  noValue: arabicEmpty,
  count: (number, count) =>
    count === 1
      ? "سجل واحد"
      : count === 2
        ? "سجلين"
        : `${number} ${isFew(count) ? "سجلات" : "سجل"}`,
  yesOrNo: (value) => (value ? "أيوه" : "لأ"),
  withoutField: (field) => `من غير ${field}`,
  flag: (field, value) => `${field} ${value ? "أيوه" : "لأ"}`,

  noRecords: (where) => `ملقتش أي سجلات${where}.`,
  records: (count, where, isShortened) =>
    `لقيت ${count}${where}. ${isShortened ? "أول جزء منهم" : "القايمة"} على الصفحة.`,
  counted: (metric, count, where) =>
    metric.kind === "present"
      ? `فيه ${count}${where} فيها قيمة في ${the(metric.field)}.`
      : `فيه ${count}${where}.`,
  total: (metric, where, value) => `${inArabic(metric)}${where}${where ? ":" : " هو"} ${value}.`,
  withoutValue: (metric, where, empty) => {
    const what = `${inArabic(metric)}${where}`;
    switch (empty.reason) {
      case "no_values":
      case "no_records":
        return `${what} مالهوش قيمة، عشان مفيش سجلات فيها قيمة تتحسب. ده مش معناه صفر.`;
      case "zero_denominator":
        return `${what} مينفعش يتحسب، عشان القسمة هتبقى على صفر.`;
      case "mixed_currency":
        return empty.amounts.length > 0
          ? `${what}${where ? ":" : " هو"} ${list(empty.amounts, "، ", " و")}. العملات المختلفة مش بتتجمع على بعض.`
          : `${what} مينفعش يتحسب، عشان المبالغ بعملات مختلفة.`;
      case "withheld":
        return `${what} محجوب، لحماية بيانات السجلات الفردية.`;
    }
  },
  change: ({ current, previous, change }, periods) => {
    const now = periods ? `${current} في ${periods.current}` : current;
    const before = periods ? `${previous} في ${periods.previous}` : `${previous} قبل كده`;
    if (!change) return `${now}، و${before}`;
    if (change.direction === "same") return `${now}، زي ${periods?.previous ?? "قبل كده"} بالظبط`;
    const share = change.percent ? `، يعني ${change.percent}` : "";
    const verb = change.direction === "up" ? "زيادة" : "انخفاض";
    return `${now}، ب${verb} ${change.size}${share}، مقارنة بـ ${before}`;
  },
  compared: (metric, where, change, periods) =>
    `${inArabic(metric)}${where} كان ${arabic.change(change, periods)}.${
      change.change?.isFromZero ? " التغيير من صفر مالهوش نسبة مئوية." : ""
    }`,
  groups: (metric, where, lines, periods, isPart) => {
    const about = `${inArabic(metric)}${where}${
      periods ? `، ${periods.current} مقارنة بـ ${periods.previous}` : ""
    }`;
    const parts = lines.map(({ name, value }) => `${name}، ${value}`);
    return `${about}${isPart ? "، مثلًا" : ""}: ${parts.join("؛ ")}.`;
  },
  drove: ({ metric, where, periods, most, against, isLarger, isOther, whole }) => {
    const all = (names: readonly string[]) => list(names, "، ", " و");
    const size = ({ names, direction, size: text, percent }: SpokenMover) =>
      `${direction === "up" ? "زيادة" : "نقص"} ${text}${percent ? `، يعني ${percent}` : ""}${names.length > 1 ? " لكل واحد" : ""}`;
    const about = `${inArabic(metric)}${where}، ${periods.current} مقارنة بـ ${periods.previous}`;
    const end =
      whole.direction === "same"
        ? `في المجمل مفيش تغيير: ${whole.now}.`
        : `في المجمل ${whole.direction === "up" ? "زاد" : "قلّ"} ${whole.size}${whole.percent ? `، يعني ${whole.percent}،` : ""} وبقى ${whole.now}.`;
    const largest = (mover: SpokenMover) =>
      `أكبر ${mover.direction === "up" ? "زيادة" : "نقص"} عند ${all(mover.names)}: ${size(mover)}.`;
    if (isOther) {
      const asked = against
        ? largest(against)
        : `مفيش حاجة ${most.direction === "up" ? "قلّت" : "زادت"}.`;
      return `${about}: ${asked} ${largest(most)} ${end}`;
    }
    const rest = against
      ? whole.direction !== "same" && isLarger
        ? ` وده ${most.direction === "up" ? "عوّض وزيادة" : "غطّى على"} ${size(against)} عند ${all(against.names)}.`
        : ` و${all(against.names)} في الاتجاه التاني: ${size(against)}.`
      : "";
    return `أكبر تأثير على تغيير ${about}، كان من ${all(most.names)}: ${size(most)}.${rest} ${end}`;
  },
  ranked: ({ metric, where, direction, change, isAmongValues, names, value, opposite }) => {
    const who = list(names, "، ", " و");
    const among = isAmongValues ? "من المجموعات اللي ليها قيمة، " : "";
    if (change) {
      const kind = direction === "asc" ? "أكبر نقص" : "أكبر زيادة";
      return `${among}${kind} في ${inArabic(metric)}${where} عند ${who}، ${change.current} مقارنة بـ ${change.previous}: ${value}.`;
    }
    const [end, other] = direction === "asc" ? ["أقل", "أعلى"] : ["أعلى", "أقل"];
    const rest = opposite
      ? `، و${other} رقم عند ${list(opposite.names, "، ", " و")}: ${opposite.value}`
      : "";
    return `${among}${end} رقم في ${inArabic(metric)}${where} عند ${who}: ${value}${rest}.`;
  },
  mostOf: (name, share) => `${name} لوحده ${share} من الكل.`,
  groupCount: (number, count) => `فيه ${arabicGroups(number, count)} في المجموع.`,
  moreGroups: (number, count, areShown) =>
    areShown
      ? `فيه كمان ${arabicGroups(number, count)} على الصفحة.`
      : `فيه كمان ${arabicGroups(number, count)} مش موجودة هنا.`,
  withheldGroups: (number, count) =>
    `وفيه ${arabicGroups(number, count)} قيمتها محجوبة، لحماية بيانات السجلات الفردية.`,
  allWithheld: (metric, where) =>
    `${inArabic(metric)}${where} محجوب لكل المجموعات، لحماية بيانات السجلات الفردية.`,

  where: (conditions, after) => {
    const link = {
      "one record": " فيه",
      "some records": " فيها",
      "the records": " اللي فيها",
      other: " للسجلات اللي فيها",
    }[after];
    return `${link} ${list(conditions, "، و", " و")}`;
  },
  manyConditions: (number) => ` بالشروط الـ ${number} اللي على الصفحة`,
  presence: (field, isPresent) => `${the(field)} ${isPresent ? "مش فاضي" : "فاضي"}`,
  during: (field, period) => `${the(field)} في ${period}`,
  between: (field, from, to) => `${the(field)} بين ${from} و${to}`,
  oneOf: (field, values) => `${the(field)} ${list(values, "، ", " أو ")}`,
  oneOfMany: (field, number) => `${the(field)} واحد من ${number} قيم`,
  compare: (field, op, value, isDate) =>
    [the(field), ARABIC_OPERATORS[op][isDate ? 1 : 0], value].filter(Boolean).join(" "),

  note: (caveats) => `خد بالك: ${list(caveats, "، و", "، و")}.`,
  warning: (code, field, count, of) => {
    const column = the(field ?? "");
    switch (code) {
      case "missing_values":
        return `فيه ${count} من غير ${column}`;
      case "conflicting_values":
        return `فيه ${count} قيمة ${column} ${of === 1 ? "فيه" : "فيها"} مش مقروءة وماتحسبتش`;
      case "assumed_interpretation":
        return `${column} ممكن يتقري بأكتر من طريقة، واستخدمنا الطريقة المعتادة`;
      case "average_of_percentages":
        return "ده متوسط نسب، من غير حساب حجم كل سجل";
      case "sum_of_unit_values":
        return `كل قيمة في ${column} لوحدة واحدة، فمجموعهم مش إجمالي مبلغ`;
      case "sum_over_time":
        return `كل قيمة في ${column} بتقول كان فيه كام في لحظة معيّنة، فمجموعهم مش إجمالي مبلغ`;
      case "value_not_found":
        return `فيه قيمة طلبتها مش موجودة في ${column}`;
    }
  },
  undecided: (count, of) =>
    `فيه ${count} ${of === 1 ? "ماتحسبش" : "ماتحسبتش"}، عشان قيمة في الشروط ناقصة أو مش واضحة`,
  limitation: (limitation) => {
    switch (limitation) {
      case "only_records_you_may_see":
        return null;
      case "current_period_unfinished":
        return "الفترة الأحدث لسه مخلصتش";
      case "read_as_you_said":
        return "فيه عمود اتقرى بالطريقة اللي قلتها";
      case "value_matched_by_sound":
        return "فيه اسم اتعرف من نطقه، فراجعه على الصفحة";
      case "value_matched_by_meaning":
        return "فيه كلمة من كلامك اتعرفت من معناها، فراجعها على الصفحة";
      case "average_instead_of_total":
        return "ده متوسط، لأن جمع القيم دي مالوش معنى";
    }
  },
};

export const PHRASES: Readonly<Record<SpokenLocale, Phrases>> = { en: english, "ar-EG": arabic };
