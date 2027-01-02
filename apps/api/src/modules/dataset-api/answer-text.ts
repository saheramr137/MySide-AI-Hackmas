import type {
  AnswerText,
  DatasetAnswer,
  DatasetComparison,
  DatasetFigure,
} from "@myside/contracts";
import { daysLater, wholePeriod } from "../datasets/calendar.js";
import {
  add,
  compare,
  divide,
  ofInteger,
  subtract,
  toDecimal,
  toText,
  type Decimal,
} from "../datasets/decimal.js";
import type { MatchedValue } from "../datasets/disclosure.js";
import type { UnderstoodDivision } from "../datasets/division.js";
import { driversOf } from "../datasets/drivers.js";
import {
  fieldsOf,
  type Filter,
  type Measure,
  type Plan,
  type SummaryPlan,
} from "../datasets/plan.js";
import { scopeOf } from "../datasets/going-on.js";
import { staysInOne } from "../datasets/levels.js";
import type { FieldProfile } from "../datasets/profile.js";
import { dayWords, isDay } from "../speech/wording.js";
import {
  asSaid,
  digits,
  isolated,
  percent,
  plainName,
  WORDS,
  type Direction,
  type Label,
  type Line,
  type Mover,
  type Span,
  type Words,
} from "./answer-words.js";

/*
 * Says in a few sentences what an answer shows: what was asked for first, then how the values compare, how they went over time, what
 * stands out and what is missing. No model takes part, and nothing leaves the server for it. Every number is one of the result, or
 * follows from it by adding, subtracting or dividing exact numbers. Causes, forecasts and advice are not in the data, so they are never
 * said.
 */

export interface AnswerContext {
  answer: DatasetAnswer;
  plan: Plan;
  /** The columns that this person may use. */
  fields: readonly FieldProfile[];
  today: string;
  /** Words of the question that were found under another name. */
  matched?: readonly MatchedValue[] | undefined;
  /** Columns that were found although the words for them were not quite right. */
  understood?: readonly UnderstoodDivision[] | undefined;
  /** The answer before, if somebody went on from it in their own words. */
  previousPlan?: Plan | undefined;
  /** They asked how much it was, and then which was the most of it. */
  totalFirst?: boolean | undefined;
  /** How many records of each line could be over the limit that the question sets: those with a value. See `knownBehind`. */
  knownOf?: ReadonlyMap<string | boolean | null, number> | undefined;
}

type Kind = AnswerText[number]["kind"];
type Said = { kind: Kind; text: string };
type Groups = Extract<DatasetAnswer["result"], { kind: "summary" }>["groups"];
/** One line of a table with its value as a number. Null if it has none, or is a day. */
interface Row {
  label: Label;
  figure: DatasetFigure;
  number: Decimal | null;
}

/** Lines that a sentence can hold. */
const LISTED = { all: 4, some: 3, asked: 5 } as const;
const MIN_POINTS = 3;
const MAX_NOTES = 4;
/** From fewer values than these a rate says little: one of one is 100%. */
const ENOUGH_KNOWN = ofInteger(5);
const ZERO = ofInteger(0);

/** The same sentences in both languages, so that nobody gets another answer by changing the language. */
export function answerText(context: AnswerContext): AnswerText {
  const [en, ar] = [tell(context, WORDS.en), tell(context, WORDS.ar)];
  return en.map(({ kind, text }, index) => ({
    kind,
    text: { en: text, ar: ar[index]?.text ?? text },
  }));
}

/** For an answer that nothing more can be said about. */
export const PLAIN_TEXT: AnswerText = [
  { kind: "answer", text: { en: "The answer is in the table.", ar: "الإجابة في الجدول." } },
];

const absolute = (value: Decimal): Decimal =>
  value.units < 0n ? { units: -value.units, scale: value.scale } : value;
/** One value in percent of another. Null for zero, and for a value below zero, of which nothing is a part. */
export function percentOf(part: Decimal, whole: Decimal): string | null {
  if (compare(whole, ZERO) <= 0) return null;
  const share = divide({ units: part.units * 100n, scale: part.scale }, whole);
  return share && toText(share.value);
}

function tell(context: AnswerContext, say: Words): Said[] {
  const { answer, plan, fields, today, matched = [], understood = [], previousPlan } = context;
  const { knownOf, totalFirst = false } = context;
  const { evidence } = answer.result;
  const said: Said[] = [];
  const add = (kind: Kind, text: string) => said.push({ kind, text });
  const fieldNamed = (name: string) => fields.find((field) => field.name === name);
  const dates = fields.filter(({ type }) => type === "date");
  const locale = say === WORDS.en ? "en" : "ar-EG";
  const day = (text: string) => dayWords(text, locale) ?? text;

  const fieldOf = (name: string) => {
    const field = fieldNamed(name);
    return isolated(field ? plainName(field) : name);
  };
  const isOfDays = (measure: Measure) =>
    (measure.op === "min" || measure.op === "max") && fieldNamed(measure.field)?.type === "date";
  const what = (measure: Measure) => say.what(plainly(measure), fieldOf, isOfDays(measure));
  /** If every record has a value, counting the values is counting the records. */
  const plainly = (measure: Measure): Measure => {
    const field = measure.op === "count" && measure.field ? fieldNamed(measure.field) : undefined;
    const isInAll = field?.missing === 0 && !field.conflicts;
    return isInAll ? { as: measure.as, op: "count" } : measure;
  };
  const amountOf = ({ value, unit }: DatasetFigure) =>
    value === null ? "" : isDay(value) ? day(value) : say.amount(value, unit);
  /** A part of a whole has one digit after the point, as every other percentage in a sentence. */
  const valueOf = (measure: Measure, figure: DatasetFigure) =>
    measure.op === "share" && figure.value !== null ? percent(figure.value) : amountOf(figure);
  /** What the parts of this result are parts of, in words. Null if that is not one amount. */
  const wholeOf = ({ as }: Measure): string | null => {
    const [whole, ...others] =
      evidence.calculations.find((one) => one.measure === as)?.wholes ?? [];
    return whole && others.length === 0 && whole.value !== null ? amountOf(whole) : null;
  };
  const sized = (value: Decimal, unit: string | null) =>
    unit === "%" ? say.points(toText(absolute(value))) : say.amount(toText(absolute(value)), unit);
  /** Values that add up to something, also over all lines of the answer. */
  const isAdded = (measure: Measure) => {
    if (measure.op !== "sum") return measure.op === "count";
    const { unadded, level } = fieldNamed(measure.field) ?? {};
    if (!level) return !unadded;
    const range = level.date === null ? undefined : fieldNamed(level.date)?.range;
    return !unadded && staysInOne(plan.where, level, range);
  };

  const conditions = conditionsOf(plan.where);
  const ends = plan.where.flatMap((filter) =>
    filter.op === "between" && fieldNamed(filter.field)?.type === "date" ? [String(filter.to)] : [],
  );
  const isPast = ends.some((end) => end < today);
  /** The first one says for which records it is. The others are about the same. */
  const main = (body: string) =>
    add("answer", say.sentence(said.length === 0 ? conditions : [], body));

  const isEmpty = evidence.warnings.some(({ code }) => code === "no_records");
  if (isEmpty || answer.result.total === 0) sayNothing();
  else if (answer.result.kind === "records") sayRecords(answer.result);
  else if (plan.kind === "summary") {
    const { groups, total } = answer.result;
    if (plan.compare) sayCompared(plan, plan.compare, groups, total);
    else if (plan.groupBy.length === 0) sayTotals(plan, groups);
    else sayGroups(plan, groups, total);
  }
  sayHowUnderstood();
  sayNotes();
  return said;

  /* What the conditions are */

  function conditionsOf(filters: readonly Filter[]): string[] {
    const whenOf = (name: string) => (dates.length > 1 ? fieldOf(name) : null);
    const [when, only, without, others]: string[][] = [[], [], [], []];
    const simple = { only: [] as string[], without: [] as string[] };
    for (const filter of filters) {
      const field = fieldNamed(filter.field);
      const name = fieldOf(filter.field);
      const value = (one: string | number | boolean) => valueText(one, filter, field);
      switch (filter.op) {
        case "is_missing":
        case "is_present":
          others?.push(say.presence(name, filter.op === "is_present"));
          break;
        case "between":
          if (field?.type === "date") {
            const span = { from: String(filter.from), to: String(filter.to) };
            when?.push(say.inPeriod(span, whenOf(filter.field)));
          } else others?.push(say.between(name, value(filter.from), value(filter.to)));
          break;
        case "contains":
          others?.push(say.limit(name, filter.op, value(filter.value)));
          break;
        case "less_than":
        case "at_most":
        case "more_than":
        case "at_least": {
          if (field?.type !== "date") {
            others?.push(say.limit(name, filter.op, value(filter.value)));
            break;
          }
          const isStart = filter.op === "at_least" || filter.op === "more_than";
          const isIncluded = filter.op === "at_least" || filter.op === "at_most";
          const one = String(filter.value);
          when?.push(
            isStart
              ? say.dayFrom(one, isIncluded, whenOf(filter.field))
              : say.dayTo(one, isIncluded, whenOf(filter.field)),
          );
          break;
        }
        default: {
          const values = filter.op === "in" ? filter.values : [filter.value];
          const isNot = filter.op === "not_equals";
          const [first] = values;
          if (field?.type === "date" && !isNot && values.length === 1) {
            const one = String(first);
            when?.push(say.inPeriod({ from: one, to: one }, whenOf(filter.field)));
          } else if (typeof first === "boolean") {
            others?.push(say.flag(name, isNot ? !first : first));
          } else if (field?.type === "category" && values.every((one) => isTelling(String(one)))) {
            simple[isNot ? "without" : "only"].push(...values.map(value));
          } else others?.push(say.has(name, values.map(value), isNot));
        }
      }
    }
    if (simple.only.length > 0) only?.push(say.only(simple.only));
    if (simple.without.length > 0) without?.push(say.without(simple.without));
    return [
      ...(when ?? []),
      ...(only ?? []),
      ...(without ?? []),
      ...(others && others.length > 0 ? [say.where(others)] : []),
    ];
  }

  function valueText(
    value: string | number | boolean,
    filter: Filter,
    field: FieldProfile | undefined,
  ): string {
    const text = String(value);
    if (field?.type === "date") return day(text);
    if (field?.type === "money") {
      const known = field.currencies?.length === 1 ? field.currencies[0] : null;
      const unit = ("currency" in filter && filter.currency) || known || null;
      return toDecimal(text) ? say.amount(text, unit) : isolated(text);
    }
    if (field?.type === "percent")
      return toDecimal(text) ? `${digits(text, false)}%` : isolated(text);
    if (field?.type === "number") return toDecimal(text) ? digits(text, false) : isolated(text);
    return isolated(text);
  }

  /* Answers */

  function sayNothing() {
    main(say.nothing);
    const empty = evidence.filters.find(({ kept }) => kept === 0);
    const filter = plan.where.find((one) => one.field === empty?.field && one.op === empty.op);
    if (filter && plan.where.length > 1) {
      add("exception", say.nothingLeft(conditionsOf([filter]).join(" ")));
    }
    const names = [filter?.field, plan.kind === "summary" ? plan.compare?.field : undefined];
    const field = fields.find(({ name, range }) => names.includes(name) && range);
    if (field?.range && field.type === "date") {
      add("exception", say.range(fieldOf(field.name), day(field.range.from), day(field.range.to)));
    }
  }

  function sayRecords({ rows, total }: Extract<DatasetAnswer["result"], { kind: "records" }>) {
    const sort = plan.kind === "records" ? plan.sort[0] : undefined;
    const field = sort && fieldNamed(sort.field);
    const isOrdered = field && ["number", "money", "percent", "date"].includes(field.type);
    main(
      say.records(
        digits(String(rows.length), false),
        digits(String(total), false),
        sort && isOrdered
          ? { field: fieldOf(sort.field), isDay: field.type === "date", direction: sort.direction }
          : null,
        rows.length < total,
        total === 1,
      ),
    );
  }

  function sayTotals({ measures }: SummaryPlan, groups: Groups) {
    const figures = groups[0]?.figures ?? {};
    const parts: { what: string; value: string }[] = [];
    const others: string[] = [];
    for (const measure of measures) {
      const figure = figures[measure.as];
      if (!figure || "current" in figure) continue;
      if (figure.byCurrency && figure.byCurrency.length > 0) {
        const amounts = figure.byCurrency.map(({ value, currency }) => say.amount(value, currency));
        others.push(say.apart(what(measure), amounts));
      } else if (figure.value === null) {
        others.push(say.noValue(what(measure), say.reasons[figure.reason ?? "no_values"]));
      } else {
        const [own, all] = [valueOf(measure, figure), wholeOf(measure)];
        parts.push({ what: what(measure), value: all === null ? own : say.partOf(own, all) });
      }
    }
    const [first] = measures;
    const measure = first && plainly(first);
    const figure = measure && figures[measure.as];
    if (
      measures.length === 1 &&
      measure?.op === "count" &&
      measure.field === undefined &&
      figure &&
      "value" in figure &&
      figure.value !== null
    ) {
      main(say.counted(digits(figure.value, false), figure.value === "1", isPast));
    } else if (parts.length > 0) main(say.totals(parts, isPast));
    for (const text of others)
      add(said.length === 0 ? "answer" : "exception", say.sentence([], text));
    sayBelowZero(measures, groups);
  }

  function rowsOf(groups: Groups, measure: Measure, { groupBy }: SummaryPlan): Row[] {
    return groups.flatMap(({ by, figures }) => {
      const found = figures[measure.as];
      if (!found) return [];
      const figure = "current" in found ? found.current : found;
      return [
        {
          label: labelOf(by, groupBy),
          figure,
          number: figure.value === null ? null : toDecimal(figure.value),
        },
      ];
    });
  }
  function labelOf(by: Groups[number]["by"], groupBy: SummaryPlan["groupBy"]): Label {
    return groupBy.map(({ field, bucket }, index) => {
      const value = by[index] ?? null;
      const type = fieldNamed(field)?.type;
      return {
        field,
        value: type === "boolean" && typeof value === "string" ? value === "true" : value,
        isPeriod: bucket !== undefined || type === "date",
      };
    });
  }
  function lineOf({ label, figure }: Row): Line {
    return { name: say.label(label), at: say.at(label), value: amountOf(figure) };
  }
  /** The same with its part of everything beside it, where that is a result as well. */
  function withShare(line: Line, label: Label, shares: readonly Row[]): Line {
    const key = JSON.stringify(label);
    const own = shares.find((one) => JSON.stringify(one.label) === key)?.figure.value;
    return own ? { ...line, value: `${line.value} (${percent(own)})` } : line;
  }

  function sayGroups(summary: SummaryPlan, groups: Groups, total: number) {
    const { measures, sort, groupBy } = summary;
    const first = sort[0];
    const sorted = first && "measure" in first ? first : null;
    const sortedBy = measures.find(({ as }) => as === sorted?.measure) ?? measures[0];
    // The amount comes first, with its part of everything beside it, in whichever order the lines are.
    const isShareOf = (share: Measure, { op, ...rest }: Measure) =>
      share.op === "share" &&
      share.of.op === op &&
      "field" in rest &&
      share.of.field === rest.field;
    const main1 =
      (sortedBy && measures.find((one) => one !== sortedBy && isShareOf(sortedBy, one))) ??
      sortedBy;
    if (!main1) return;
    const beside = measures.find((one) => isShareOf(one, main1));
    const isWhole = groups.length === total;
    // "Only the second one": the condition already says which it is, and there is nothing to rank.
    const isNamed = plan.where.some(
      (filter) => filter.op === "equals" && groupBy.some(({ field }) => field === filter.field),
    );
    if (total === 1 && groupBy.length === 1 && isNamed) return sayTotals(summary, groups);
    // December by month is December. Its name stands in the condition already.
    const isOnlyPeriod =
      total === 1 &&
      groupBy.length === 1 &&
      groupBy[0]?.bucket !== undefined &&
      plan.where.some(({ field, op }) => field === groupBy[0]?.field && op === "between");
    if (isOnlyPeriod) return sayTotals(summary, groups);
    const rows = rowsOf(groups, main1, summary);
    const ranked = rankedOf(rows, sorted?.direction === "asc");
    const others = measures.filter((measure) => measure !== main1 && measure !== beside);
    const shares = beside ? rowsOf(groups, beside, summary) : [];
    const isTime = groupBy.length === 1 && groupBy[0]?.bucket !== undefined;

    if (ranked && isTime && !sorted && isWhole && sayTrend(main1, rows)) {
      sayOverall(measures, groups, summary);
    } else if (!ranked) {
      // Amounts in several currencies, days, or nothing to compare.
      const known = rows.filter(({ figure }) => figure.value !== null);
      const listed = known.slice(0, known.length <= LISTED.asked ? LISTED.asked : LISTED.some);
      if (listed.length > 0) main(say.each(what(main1), listed.map(lineOf)));
      else main(say.someOf(digits(String(groups.length), false), digits(String(total), false)));
      const units = new Set(known.map(({ figure }) => figure.unit));
      if (units.size > 1 || rows.some(({ figure }) => figure.reason === "mixed_currency")) {
        add("exception", say.notComparable);
      }
    } else if (!isWhole && !sorted) {
      main(say.someOf(digits(String(groups.length), false), digits(String(total), false)));
    } else {
      const isTotalSaid = sayRanking(
        main1,
        ranked,
        isWhole,
        sorted?.direction === "asc",
        shares,
        totalFirst && isWhole ? totalOf(main1, groups, summary) : null,
      );
      if (isWhole) sayRate(main1, ranked, sorted?.direction === "asc");
      if (isWhole && !isTotalSaid) sayOverall(measures, groups, summary);
      // Beside several measures the table says it better than a row of sentences.
      if (groupBy.length === 1 && others.length === 0 && !isTotalSaid && shares.length === 0) {
        sayDistance(main1, ranked, sorted?.direction === "asc");
      }
      if (isWhole) {
        for (const other of others.slice(0, 2)) {
          const own = rankedOf(rowsOf(groups, other, summary), sorted?.direction === "asc");
          sayOther(other, own, ranked, sorted?.direction === "asc");
        }
      }
    }
    sayBelowZero(measures, groups, summary);
    for (const measure of measures.slice(0, 2)) sayEmptyLines(measure, groups, summary);
  }

  /** The lines that have a number, the one that was asked for first. Null if they cannot be compared with each other. */
  function rankedOf(rows: readonly Row[], isLowest: boolean): Ranked | null {
    const known = rows.filter((row): row is Row & { number: Decimal } => row.number !== null);
    const isOneUnit = new Set(known.map(({ figure }) => figure.unit)).size === 1;
    const isHidden = rows.some(
      ({ figure }) => figure.reason === "withheld" || figure.reason === "mixed_currency",
    );
    const hasDays = rows.some(({ figure, number }) => figure.value !== null && number === null);
    if (!isOneUnit || isHidden || hasDays) return null;
    return known.toSorted((one, other) =>
      isLowest ? compare(one.number, other.number) : compare(other.number, one.number),
    );
  }

  /** Whether it has said what everything together is. */
  function sayRanking(
    measure: Measure,
    ranked: Ranked,
    isWhole: boolean,
    isLowest: boolean,
    shares: readonly Row[],
    /** "total ⁨Amount⁩ was 9,982.10", if that was asked first. */
    total: string | null,
  ): boolean {
    const tied = tiedWith(ranked);
    const [first, ...rest] = ranked;
    if (!first) return false;
    const value = valueOf(measure, first.figure);
    if (tied.length === ranked.length && tied.length > 1 && isWhole) {
      main(say.allSame(what(measure), digits(String(tied.length), false), value));
      return false;
    }
    if (tied.length > 1) {
      const names = tied.slice(0, LISTED.all).map(({ label }) => say.label(label));
      const more = tied.length - names.length;
      const all = more > 0 ? [...names, `+${more}`] : names;
      main(say.shared(what(measure), isLowest, all, value));
      return false;
    }
    const count = isWhole
      ? ranked.length <= LISTED.all
        ? LISTED.all
        : LISTED.some
      : ranked.length <= LISTED.asked
        ? LISTED.asked
        : LISTED.some;
    const lineIn = (row: Row): Line => ({ ...lineOf(row), value: valueOf(measure, row.figure) });
    const others = rest.slice(0, count - 1).map((row) => withShare(lineIn(row), row.label, shares));
    const isEnd = measure.op === "min" || measure.op === "max";
    const own = shares.find(({ label }) => JSON.stringify(label) === JSON.stringify(first.label));
    const share = own?.figure.value
      ? percent(own.figure.value)
      : isWhole && !isLowest
        ? shareOf(measure, ranked)
        : null;
    const isShare = measure.op === "share";
    main(
      isShare
        ? say.parts(
            what(measure).replace(say.sharePrefix, ""),
            wholeOf(measure),
            isLowest,
            lineIn(first),
            others,
          )
        : isEnd
          ? say.topBy(what(measure), isLowest, lineOf(first), others)
          : total !== null
            ? say.totalAndTop(total, isLowest, lineOf(first), others, share)
            : say.top(what(measure), isLowest, lineOf(first), others, share),
    );
    const last = ranked.at(-1);
    if (isWhole && last && isAlone(last, ranked) && ranked.length > count) {
      add("comparison", say.opposite(!isLowest, lineIn(last)));
    }
    return isShare || (total !== null && !isEnd);
  }

  /**
   * "54 of them at night" can be many because many records are from the night. So beside how many are over a limit stands how often that is so among
   * the records of a line. Not if only a few values are behind it, or behind the others.
   */
  function sayRate(measure: Measure, ranked: Ranked, isLowest: boolean) {
    if (!knownOf || measure.op !== "count" || isLowest || ranked.length < 2) return;
    const rated = ranked.flatMap((row) => {
      const known = ofInteger(knownOf.get(row.label[0]?.value ?? null) ?? 0);
      const rate = percentOf(row.number, known);
      return rate === null ? [] : [{ row, known, rate: toDecimal(rate) ?? ZERO }];
    });
    const [top, next] = rated.toSorted((one, other) => compare(other.rate, one.rate));
    if (!top || !next || compare(top.rate, next.rate) === 0) return;
    // Also the lines that have none of them, which are not in this answer.
    const known = [...knownOf.values()].reduce((sum, count) => sum + count, 0);
    const others = subtract(ofInteger(known), top.known);
    if ([top.known, others].some((count) => compare(count, ENOUGH_KNOWN) < 0)) return;
    const counted = ranked.reduce((sum, { number }) => plus(sum, number), ZERO);
    const elsewhere = percentOf(subtract(counted, top.row.number), others);
    if (elsewhere === null) return;
    const text = say.rate(
      say.label(top.row.label),
      percent(toText(top.rate)),
      digits(toText(top.known), false),
      percent(elsewhere),
      top.row === ranked[0],
    );
    add("comparison", text);
  }

  function totalOf(measure: Measure, groups: Groups, summary: SummaryPlan): string | null {
    const sum = isAdded(measure) ? sumOf(rowsOf(groups, measure, summary)) : null;
    return sum && groups.length > 1
      ? say.totals(
          [{ what: what(measure), value: say.amount(toText(sum.total), sum.unit) }],
          isPast,
        )
      : null;
  }
  /** What all lines are together. Only where every line is there and can be added. */
  function sayOverall(measures: readonly Measure[], groups: Groups, summary: SummaryPlan) {
    const parts = measures.flatMap((measure) => {
      const sum = isAdded(measure) ? sumOf(rowsOf(groups, measure, summary)) : null;
      return sum ? [{ what: what(measure), value: say.amount(toText(sum.total), sum.unit) }] : [];
    });
    if (parts.length > 0 && groups.length > 1) add("answer", say.overall(parts));
  }
  function sumOf(rows: readonly Row[]): { total: Decimal; unit: string | null } | null {
    const known = rankedOf(rows, false);
    const [first] = known ?? [];
    if (!known || !first) return null;
    return {
      total: known.reduce((sum, { number }) => plus(sum, number), ZERO),
      unit: first.figure.unit,
    };
  }

  /** How much of everything the first line is. Only of what adds up, and not where something below zero takes from it. */
  function shareOf(measure: Measure, ranked: Ranked): string | null {
    const [first] = ranked;
    const isPositive = ranked.every(({ number }) => compare(number, ZERO) >= 0);
    if (!first || plan.kind !== "summary" || plan.groupBy.length !== 1) return null;
    if (!isAdded(measure) || !isPositive || ranked.length < MIN_POINTS) return null;
    const all = ranked.reduce((sum, { number }) => plus(sum, number), ZERO);
    const part = percentOf(first.number, all);
    return part && percent(part);
  }

  function sayDistance(measure: Measure, ranked: Ranked, isLowest: boolean) {
    const [first, second] = ranked;
    // How far apart two parts of a whole are, anybody can see.
    if (measure.op === "share") return;
    if (!first || !second || isLowest || tiedWith(ranked).length > 1) return;
    const { unit } = first.figure;
    const beside = asSaid(second.number);
    const size = subtract(asSaid(first.number), beside);
    if (compare(size, ZERO) === 0) return;
    const share = unit === "%" ? null : percentOf(size, beside);
    const [one, other] = [say.label(first.label), say.label(second.label)];
    add("comparison", say.ahead(one, other, sized(size, unit), share && percent(share)));
  }

  function sayOther(measure: Measure, own: Ranked | null, ranked: Ranked, isLowest: boolean) {
    const [first] = own ?? [];
    if (!own || !first || own.length < 2 || tiedWith(own).length > 1) return;
    // That the same one is the first again is no news.
    if (JSON.stringify(first.label) === JSON.stringify(ranked[0]?.label)) return;
    add("comparison", say.otherMeasure(what(measure), isLowest, lineOf(first)));
  }

  function sayBelowZero(measures: readonly Measure[], groups: Groups, summary?: SummaryPlan) {
    // A single total says it itself.
    if (!summary) return;
    for (const measure of measures.slice(0, 3)) {
      const below = rowsOf(groups, measure, summary).filter(
        ({ number }) => number !== null && compare(number, ZERO) < 0,
      );
      if (below.length === 0) continue;
      const listed = below.slice(0, LISTED.some).map(lineOf);
      const more = below.length - listed.length;
      add("exception", say.belowZero(what(measure), listed, more > 0 ? String(more) : null));
    }
  }

  function sayEmptyLines(measure: Measure, groups: Groups, summary: SummaryPlan) {
    const empty = rowsOf(groups, measure, summary).filter(
      ({ figure }) => figure.reason === "no_values" || figure.reason === "zero_denominator",
    );
    const reason = empty[0]?.figure.reason;
    if (!reason) return;
    // The note about records without a value says why.
    const isKnown = evidence.warnings.some(
      ({ code, field }) => code === "missing_values" && fieldsOf(measure).includes(field ?? ""),
    );
    if (reason === "no_values" && isKnown) return;
    const count = digits(String(empty.length), false);
    add("note", say.emptyLines(what(measure), count, empty.length === 1, say.reasons[reason]));
  }

  /* Over time */

  /** False if there are too few points to speak of a way that something went. */
  function sayTrend(measure: Measure, rows: readonly Row[]): boolean {
    const points = rows
      .flatMap(({ label, figure, number }) => {
        const name = label[0]?.value;
        const span = typeof name === "string" ? (wholePeriod(name) ?? dayAsSpan(name)) : null;
        return span && number ? [{ label, figure, number, span }] : [];
      })
      .toSorted((one, other) => (one.span.from < other.span.from ? -1 : 1));
    // A month that has just begun would look like a fall.
    const open = points.filter(({ span }) => span.to > today || cutOff(span));
    const whole = points.filter((point) => !open.includes(point));
    const [first] = whole;
    const last = whole.at(-1);
    if (!first || !last || whole.length < MIN_POINTS) return false;
    const steps = whole
      .slice(1)
      .map(({ number }, index) => compare(number, whole[index]?.number ?? ZERO));
    const start = asSaid(first.number);
    const change = subtract(asSaid(last.number), start);
    const direction: Direction = change.units > 0n ? "up" : change.units < 0n ? "down" : "same";
    const isPercent = first.figure.unit === "%";
    const share = isPercent ? null : percentOf(absolute(change), start);
    main(
      say.went(
        what(measure),
        { from: say.label(first.label), to: say.label(last.label) },
        { from: amountOf(first.figure), to: amountOf(last.figure) },
        { direction, percent: isPercent ? sized(change, "%") : share && percent(share) },
        steps.every((step) => step > 0) || steps.every((step) => step < 0),
      ),
    );
    const ranked = rankedOf(whole, false);
    const [highest] = ranked ?? [];
    const lowest = ranked?.at(-1);
    if (ranked && highest && lowest && isAlone(highest, ranked) && isAlone(lowest, ranked)) {
      add("trend", say.extremes(lineOf(highest), lineOf(lowest)));
    }
    const gaps = missingBetween(points.map(({ span }) => span));
    if (gaps > 0) add("exception", say.gaps(String(gaps), gaps === 1));
    const unfinished = open.find(({ span }) => span.from <= today && span.to > today);
    if (unfinished) add("note", say.unfinished(say.label(unfinished.label)));
    return true;
  }
  /** Whether a condition leaves only a part of this month, quarter or year. */
  function cutOff({ from, to }: { from: string; to: string }): boolean {
    const field = plan.kind === "summary" ? plan.groupBy[0]?.field : undefined;
    return plan.where.some((filter) => {
      if (filter.field !== field) return false;
      const isInside = (end: unknown) => typeof end === "string" && end > from && end < to;
      if (filter.op === "between") return isInside(filter.from) || isInside(filter.to);
      return "value" in filter && isInside(filter.value);
    });
  }

  /* Two periods */

  function sayCompared(
    summary: SummaryPlan,
    { current, previous }: NonNullable<SummaryPlan["compare"]>,
    groups: Groups,
    total: number,
  ) {
    const [now, before] = [say.during(current), say.during(previous)];
    const sayBoth = (
      measure: Measure,
      one: { number: Decimal; unit: string | null },
      other: { number: Decimal; unit: string | null },
      /** What stands beside the two on the page. For a sum of several lines there is nothing. */
      shown?: DatasetFigure,
    ) => {
      const exact = shown?.value ? toDecimal(shown.value) : null;
      const change = exact ?? subtract(asSaid(one.number), asSaid(other.number));
      const direction: Direction = change.units > 0n ? "up" : change.units < 0n ? "down" : "same";
      const base = exact ? other.number : asSaid(other.number);
      const share = one.unit === "%" ? null : percentOf(absolute(change), base);
      main(
        say.compared(
          what(measure),
          { value: say.amount(toText(one.number), one.unit), during: now },
          { value: say.amount(toText(other.number), other.unit), during: before },
          { direction, size: sized(change, one.unit), percent: share && percent(share) },
        ),
      );
    };
    const sidesOf = (figure: DatasetComparison) =>
      [figure.current, figure.previous].map((one) => ({
        number: one.value === null ? null : toDecimal(one.value),
        unit: one.unit,
      }));
    const isFull = (one?: { number: Decimal | null; unit: string | null }) =>
      one !== undefined && one.number !== null ? { ...one, number: one.number } : null;

    if (summary.groupBy.length === 0) {
      for (const measure of summary.measures) {
        const figure = groups[0]?.figures[measure.as];
        if (!figure || !("current" in figure)) continue;
        const [one, other] = sidesOf(figure).map(isFull);
        if (one && other) sayBoth(measure, one, other, figure.change);
        else {
          const missing = [...(one ? [] : [now]), ...(other ? [] : [before])];
          main(say.comparedWithout(what(measure), missing));
        }
      }
      return;
    }
    const sort = summary.sort[0];
    const sorted = sort && "measure" in sort ? sort : null;
    const measure =
      summary.measures.find(({ as }) => as === sorted?.measure) ?? summary.measures[0];
    if (!measure) return;
    const isWhole = groups.length === total;
    const lines = groups.flatMap(({ by, figures }) => {
      const figure = figures[measure.as];
      return figure && "current" in figure ? [{ label: labelOf(by, summary.groupBy), figure }] : [];
    });
    const sides = lines.map(({ figure }) => sidesOf(figure).map(isFull));
    const isOneUnit = new Set(sides.flat().map((one) => one?.unit)).size === 1;
    // Who asks by what something changed wants to hear which line made the difference, and not only what they come to together.
    if (isWhole && isAdded(measure) && sayDrivers(measure, lines)) {
      sayNewAndGone(measure, lines, { current, previous });
      return;
    }
    if (isWhole && isAdded(measure) && isOneUnit && sides.every(([one, other]) => one && other)) {
      const sum = (index: 0 | 1) => ({
        number: sides.reduce((all, side) => plus(all, side[index]?.number ?? ZERO), ZERO),
        unit: sides[0]?.[index]?.unit ?? null,
      });
      sayBoth(measure, sum(0), sum(1));
    }
    const changes = lines.flatMap(({ label, figure }) => {
      const { value, unit } = figure.change;
      const number = value === null ? null : toDecimal(value);
      return number ? [{ label, number, unit, share: figure.changePercent.value }] : [];
    });
    const units = new Set(changes.map(({ unit }) => unit)).size;
    const byChange = changes.toSorted((one, other) => compare(other.number, one.number));
    const ends = [
      ["up", byChange[0]],
      ["down", byChange.at(-1)],
    ] as const;
    for (const [direction, line] of ends) {
      if (!line || units !== 1 || (!isWhole && sorted?.of !== "change")) continue;
      if (!isWhole && (sorted?.direction === "asc") !== (direction === "down")) continue;
      if (direction === "up" ? line.number.units <= 0n : line.number.units >= 0n) continue;
      const share = line.share === null ? null : toDecimal(line.share);
      const text = say.moved(
        direction,
        {
          name: say.label(line.label),
          at: say.at(line.label),
          value: sized(line.number, line.unit),
        },
        share && percent(toText(absolute(share))),
      );
      if (said.length > 0) add("comparison", text);
      else {
        const start = [...conditions, `${say.period(current)} / ${say.period(previous)}`];
        add("answer", say.sentence(start, text.replace(/\.$/, "").replace(/^The/, "the")));
      }
    }
    if (said.length === 0) {
      main(say.someOf(digits(String(groups.length), false), digits(String(total), false)));
    }
    sayNewAndGone(measure, lines, { current, previous });
  }

  /** A line without any record in one of the periods is new or gone. One whose records have no value is neither: nobody knows. */
  function sayNewAndGone(
    measure: Measure,
    lines: readonly { label: Label; figure: DatasetComparison }[],
    periods: { current: Span; previous: Span },
  ) {
    const { current: now, previous: before } = {
      current: say.period(periods.current),
      previous: say.period(periods.previous),
    };
    const withValue = (isIn: (figure: DatasetComparison) => DatasetFigure | null) =>
      lines
        .flatMap(({ label, figure }) => {
          const own = isIn(figure);
          return own ? [{ name: say.label(label), at: say.at(label), value: amountOf(own) }] : [];
        })
        .slice(0, LISTED.all);
    const added = withValue(({ current, previous: then }) =>
      then.reason === "no_records" && current.value !== null ? current : null,
    );
    const gone = withValue(({ current, previous: then }) =>
      current.reason === "no_records" && then.value !== null ? then : null,
    );
    const isUnknown = lines.filter(({ figure }) =>
      [figure.current, figure.previous].some(({ reason }) => reason === "no_values"),
    );
    if (added.length > 0) add("comparison", say.isNew(added, now, before));
    if (gone.length > 0) add("comparison", say.isGone(gone, now, before));
    const [field] = fieldsOf(measure);
    if (isUnknown.length > 0 && field !== undefined) {
      const names = isUnknown.slice(0, LISTED.all).map(({ label }) => say.label(label));
      add("note", say.changeUnknown(names, fieldOf(field)));
    }
  }

  /** False if some line has no value to add, or if nothing has moved. */
  function sayDrivers(
    measure: Measure,
    lines: readonly { label: Label; figure: DatasetComparison }[],
  ): boolean {
    if (plan.kind !== "summary" || !plan.compare) return false;
    const figures = lines.flatMap(({ figure }) => [figure.current, figure.previous]);
    const units = new Set(figures.flatMap(({ value, unit }) => (value === null ? [] : [unit])));
    const found = driversOf(lines.map(({ label, figure }) => ({ name: label, figure })));
    if (!found || units.size !== 1) return false;
    const [unit = null] = units;
    const amount = (value: Decimal) => say.amount(toText(value), unit);
    const directionOf = ({ units: sign }: Decimal): Direction =>
      sign > 0n ? "up" : sign < 0n ? "down" : "same";
    const shareOfChange = (change: Decimal, before: Decimal) => {
      const part = percentOf(absolute(change), before);
      return part && percent(part);
    };
    const moverOf = (movers: typeof found.most): Mover | null => {
      const [first] = movers;
      if (!first) return null;
      const names = movers.slice(0, LISTED.some).map(({ name }) => say.label(name));
      const more = movers.length - names.length;
      return {
        names: more > 0 ? [...names, `+${more}`] : names,
        direction: directionOf(first.change),
        size: sized(first.change, unit),
        percent: movers.length === 1 ? shareOfChange(first.change, first.before) : null,
      };
    };
    const most = moverOf(found.most);
    if (!most) return false;
    const { sort, compare: periods } = plan;
    const asked = sort[0] && "measure" in sort[0] && sort[0].of === "change" ? sort[0] : null;
    const isOther =
      asked !== null && (asked.direction === "asc" ? "down" : "up") !== most.direction;
    const sumOf_ = (movers: typeof found.most) =>
      absolute(movers.reduce((all, { change }) => plus(all, change), ZERO));
    main(
      say.drove(
        what(measure),
        most,
        moverOf(found.against),
        {
          share: found.share && percent(toText(found.share)),
          isLarger: compare(sumOf_(found.most), sumOf_(found.against)) > 0,
          isOther,
        },
        {
          direction: directionOf(found.change),
          size: sized(found.change, unit),
          percent: shareOfChange(found.change, found.before),
          from: `${amount(found.before)} ${say.during(periods.previous)}`,
          to: `${amount(found.now)} ${say.during(periods.current)}`,
        },
      ),
    );
    return true;
  }

  /* How the question was read, and what is missing */

  function sayHowUnderstood() {
    for (const { said: word, field } of understood) {
      add("understood", say.took(isolated(word), fieldOf(field)));
    }
    for (const { said: word, value } of matched.slice(0, 3)) {
      add("understood", say.took(isolated(word), isolated(value)));
    }
    if (!previousPlan) return;
    sayWidened(previousPlan);
    const isAbout = (one: Plan) =>
      one.kind === "summary"
        ? one.measures.map((measure) => `${measure.op} ${fieldsOf(measure).join(" ")}`)
        : ["records"];
    const before = isAbout(previousPlan);
    if (!isAbout(plan).some((one) => before.includes(one))) return;
    const compared = plan.kind === "summary" ? plan.compare?.field : undefined;
    const isStill = (name: string) =>
      name === compared || plan.where.some(({ field }) => field === name);
    const dropped = previousPlan.where.filter(({ field }) => !isStill(field) && fieldNamed(field));
    const back = dropped.flatMap((filter) =>
      filter.op === "not_equals" && fieldNamed(filter.field)?.type === "category"
        ? [isolated(String(filter.value))]
        : [],
    );
    if (back.length > 0) add("understood", say.backIn(back));
    const isDay = (name: string) => fieldNamed(name)?.type === "date";
    const others = dropped.filter(({ op, field }) => op !== "not_equals" && !isDay(field));
    if (others.length > 0)
      add("understood", say.noLonger(conditionsOf(others).join(say === WORDS.en ? ", " : "، ")));
  }

  /** From one period to all of them is a large step, and the numbers alone do not show it. */
  function sayWidened(before: Plan) {
    const isOfDays_ = (name: string) => fieldNamed(name)?.type === "date";
    const scope = scopeOf(before, isOfDays_);
    const isTimed =
      scopeOf(plan, isOfDays_).length > 0 ||
      (plan.kind === "summary" && plan.groupBy.some(({ field }) => isOfDays_(field)));
    const [only] = scope;
    if (isTimed || !only) return;
    if (only.op === "between") {
      const span = { from: String(only.from), to: String(only.to) };
      add("understood", say.widened(say.period(span)));
    } else
      add("understood", say.noLonger(conditionsOf(scope).join(say === WORDS.en ? ", " : "، ")));
  }

  function sayNotes() {
    if (isEmpty) return;
    const isOne = (count: number) => count === 1;
    const number = (count: number) => digits(String(count), false);
    const notes: string[] = [];
    for (const { code, field, count = 0 } of evidence.warnings) {
      const name = field === undefined ? null : fieldOf(field);
      if (code === "missing_values" && name)
        notes.push(say.missing(name, number(count), isOne(count)));
      if (code === "conflicting_values" && name)
        notes.push(say.unreadable(name, number(count), isOne(count)));
      if (code === "sum_of_unit_values" && name) notes.push(say.sumOfUnits(name));
      if (code === "sum_over_time" && name) notes.push(say.sumOverTime(name));
      if (code === "average_of_percentages" && name) notes.push(say.averageOfPercentages(name));
      if (code === "assumed_interpretation" && name) notes.push(say.assumed(name));
      if (code === "value_not_found" && name) notes.push(say.notFound(name));
      if (code === "groups_withheld") notes.push(say.withheld(number(count), isOne(count)));
    }
    if (answer.limitations.includes("average_instead_of_total") && plan.kind === "summary") {
      const measure = plan.measures.find(({ op }) => op === "avg");
      const [field] = measure ? fieldsOf(measure) : [];
      if (field) notes.unshift(say.averageInstead(fieldOf(field)));
    }
    for (const { field, undecided, op } of evidence.filters) {
      const isAboutMissing = op === "is_missing" || op === "is_present";
      if (undecided > 0 && !isAboutMissing) {
        notes.push(say.undecided(fieldOf(field), number(undecided), isOne(undecided)));
      }
    }
    const open = plan.where.find(
      (filter) =>
        filter.op === "between" &&
        fieldNamed(filter.field)?.type === "date" &&
        String(filter.from) <= today &&
        String(filter.to) > today,
    );
    const compared = plan.kind === "summary" ? plan.compare?.current : undefined;
    const isTold = said.some(
      ({ kind }) => kind === "note" && plan.kind === "summary" && plan.groupBy[0]?.bucket,
    );
    if (open?.op === "between" && !isTold) {
      const span = { from: String(open.from), to: String(open.to) };
      notes.push(say.unfinished(say.period(span)));
    } else if (compared && compared.from <= today && compared.to > today) {
      notes.push(say.unfinished(say.period(compared)));
    }
    for (const text of new Set(notes)) {
      if (said.filter(({ kind }) => kind === "note").length < MAX_NOTES) add("note", text);
    }
  }
}

const plus = add;
type Ranked = (Row & { number: Decimal })[];
const tiedWith = (rows: Ranked) => {
  const [first] = rows;
  return first ? rows.filter(({ number }) => compare(number, first.number) === 0) : [];
};
const isAlone = (row: { number: Decimal }, rows: Ranked) =>
  rows.filter(({ number }) => compare(number, row.number) === 0).length === 1;
/** A value that says by itself what it is. "3" and "A" need the name of their column. */
const isTelling = (value: string) =>
  /\p{L}{2}/u.test(value) &&
  !/^(?:yes|no|true|false|none|other|n\/a|نعم|لا|أيوه|لأ|أخرى)$/iu.test(value);
const dayAsSpan = (text: string) => (isDay(text) ? { from: text, to: text } : null);
/** How many whole periods lie between these without being there. */
function missingBetween(spans: readonly { from: string; to: string }[]): number {
  let missing = 0;
  for (const [index, { from, to }] of spans.entries()) {
    const next = spans[index + 1];
    if (!next) break;
    const start = daysLater(to, 1);
    if (start >= next.from) continue;
    const length = Date.parse(to) - Date.parse(from) + 86_400_000;
    const gap = Date.parse(next.from) - Date.parse(start);
    missing += Math.max(1, Math.round(gap / length));
  }
  return missing;
}
