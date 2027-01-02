import type {
  DatasetAnswer,
  DatasetComparison,
  DatasetEvidence,
  DatasetFieldClass,
  DatasetFigure,
  DatasetFilter,
  DatasetResult,
} from "@myside/contracts";
import {
  add,
  compare as compareExact,
  divide,
  ofInteger,
  roundTo,
  toDecimal,
  toText,
  type Decimal,
} from "../datasets/decimal.js";
import { driversOf, sizeOf } from "../datasets/drivers.js";
import {
  PHRASES,
  type BeforeConditions,
  type Empty,
  type Metric,
  type SpokenChange,
  type SpokenMover,
} from "./phrases.js";
import {
  dayWords,
  hasOtherScript,
  isDay,
  labelWords,
  numberOf,
  periodWords,
  unitWords,
  type SpokenLocale,
  type SpokenWarningCode,
} from "./wording.js";

/*
 * Says a calculated answer in one or two short sentences. It is made only from the answer that the page shows: no model takes
 * part, nothing is calculated but what its groups come to together, and nothing is sent anywhere. Whoever sends the text to a provider has to look at `discloses`
 * first.
 */

/**
 * How the engine ordered the groups, from the plan that the server keeps. An answer does not say it, so without this a
 * shortened result is never called the highest or the lowest.
 */
export interface VerifiedOrder {
  measure: string;
  direction: "asc" | "desc";
  /** Only for two periods. The default is the current one. */
  of?: "current" | "previous" | "change";
}

export interface SpokenOptions {
  locale: SpokenLocale;
  order?: VerifiedOrder;
}

type Warning = DatasetEvidence["warnings"][number];

export interface SpokenSummary {
  /** Plain text without markup. The only part that may ever go to a provider. */
  text: string;
  locale: SpokenLocale;
  /** What it was made from. It may be read aloud only while this is still what the person sees. */
  dataset: { id: string; version: number };
  /** What the text gives away, by field. Each field is in one of the lists, or cannot be heard at all. */
  discloses: {
    /** At least one value of a record can be heard, such as the name of a group or a total of one value. */
    values: readonly string[];
    /** Only totals of several values can be heard. */
    totals: readonly string[];
    /** Only the name of the field, such as "1 record has no Salary". */
    names: readonly string[];
  };
  /** The voice has to read two scripts, such as an English sentence about "المعادي". */
  hasOtherScript: boolean;
  /** True things about the answer that are only on the page. */
  onlyOnPage: {
    notes: readonly (Warning["code"] | DatasetAnswer["limitations"][number])[];
    /** Names or values that are not fit to be read aloud. */
    names: boolean;
    /** Digits, groups or other results that were left out to keep it short. */
    details: boolean;
  };
}

/** Longer lists are for the eye. */
const SPOKEN = { groups: 3, comparedGroups: 2, measures: 2, filters: 2, values: 3 } as const;

/** What a listener has to be told. The sentences themselves say the rest: "about", "withheld", "not included". */
const SAID: Readonly<Record<SpokenWarningCode, true>> = {
  missing_values: true,
  conflicting_values: true,
  assumed_interpretation: true,
  average_of_percentages: true,
  sum_of_unit_values: true,
  sum_over_time: true,
  value_not_found: true,
};
const isSaid = (code: string): code is SpokenWarningCode => Object.hasOwn(SAID, code);
/** Too small to interrupt somebody for. */
const MINOR: readonly Warning["code"][] = ["spellings_merged", "text_shortened"];

type Summary = Extract<DatasetResult, { kind: "summary" }>;
type Group = Summary["groups"][number];
type Figure = DatasetFigure | DatasetComparison;

export function spokenSummary(
  answer: DatasetAnswer,
  { locale, order }: SpokenOptions,
): SpokenSummary {
  const say = PHRASES[locale];
  const { result, periods, groupedBy } = answer;
  const { evidence } = result;
  const values = new Set<string>();
  const totals = new Set<string>();
  const named = new Set<string>();
  let hasHiddenNames = false;
  let hasMoreDetails = false;

  const main = result.kind === "records" ? sayRecords(result) : saySummary(result);
  const text = [...main, ...caveats()].join(" ");
  return {
    text,
    locale,
    dataset: { ...evidence.dataset },
    discloses: {
      values: [...values],
      totals: [...totals].filter((field) => !values.has(field)),
      names: [...named].filter((field) => !values.has(field) && !totals.has(field)),
    },
    hasOtherScript: hasOtherScript(text, locale),
    onlyOnPage: {
      notes: [
        ...new Set(
          evidence.warnings.map(({ code }) => code).filter((code) => MINOR.includes(code)),
        ),
        ...answer.limitations.filter((one) => say.limitation(one) === null),
      ],
      names: hasHiddenNames,
      details: hasMoreDetails,
    },
  };

  /** Only how many. The records themselves are never read aloud. */
  function sayRecords({ rows, total }: Extract<DatasetResult, { kind: "records" }>): string[] {
    if (total === 0) return [say.noRecords(conditions("some records"))];
    const where = conditions(total === 1 ? "one record" : "some records");
    hasMoreDetails = true;
    return [say.records(say.count(numberText(String(total)), total), where, rows.length < total)];
  }

  function saySummary({ groups, total }: Summary): string[] {
    const isEmpty = evidence.warnings.some(({ code }) => code === "no_records");
    if (isEmpty || groups.length === 0) return [say.noRecords(conditions("some records"))];
    const names = evidence.calculations.map(({ measure }) => measure);
    if (names.length === 0) throw new Error("a result without its evidence");
    if (groupedBy.length === 0) {
      const [group] = groups;
      if (!group) throw new Error("a summary has a group");
      if (names.length > SPOKEN.measures) hasMoreDetails = true;
      return names.slice(0, SPOKEN.measures).map((name) => {
        const figure = figureOf(group, name);
        const after =
          "current" in figure
            ? "the records"
            : figure.value === "1"
              ? "one record"
              : "some records";
        return sayTotal(name, figure, conditions(isAboutRecords(name) ? after : "other"));
      });
    }
    // The one that decided about the order is the one that was asked about.
    const name = names.find((one) => one === order?.measure) ?? names[0];
    if (name === undefined) throw new Error("a summary has a measure");
    if (names.length > 1) hasMoreDetails = true;
    return sayGroups(
      name,
      groups,
      total,
      conditions(isAboutRecords(name) ? "the records" : "other"),
    );
  }

  function sayTotal(name: string, figure: Figure, where: string): string {
    const metric = metricOf(name);
    noteFigure(name, figure);
    if ("current" in figure) {
      return say.compared(metric, where, comparison(figure), periodNames());
    }
    if (figure.value === null) return say.withoutValue(metric, where, emptyText(figure));
    if (metric.kind === "records" || metric.kind === "present") {
      const count = Number(figure.value);
      return say.counted(metric, say.count(numberText(figure.value), count), where, count === 1);
    }
    return say.total(metric, where, amount(figure));
  }

  function sayGroups(
    name: string,
    groups: readonly Group[],
    total: number,
    where: string,
  ): string[] {
    const metric = metricOf(name);
    const withFigures = groups.map((group) => ({ group, figure: figureOf(group, name) }));
    const isWithheld = (figure: Figure) =>
      "current" in figure ? figure.current.reason === "withheld" : figure.reason === "withheld";
    const shown = withFigures.filter(({ figure }) => !isWithheld(figure));
    const withheld =
      evidence.warnings.find(({ code, measure }) => code === "groups_withheld" && measure === name)
        ?.count ?? withFigures.length - shown.length;
    const isWhole = groups.length === total;
    const closing =
      withheld > 0 ? [say.withheldGroups(numberText(String(withheld)), withheld)] : [];
    if (shown.length === 0) return [say.allWithheld(metric, where)];

    const isCompared = shown.some(({ figure }) => "current" in figure);
    const drivers = isCompared && isWhole && withheld === 0 ? sayDrivers(name, where, shown) : null;
    if (drivers) return [drivers, ...closing];
    const limit = isCompared ? SPOKEN.comparedGroups : SPOKEN.groups;
    const ranked = withheld === 0 ? rank(name, shown, isWhole) : null;
    const isShort = isWhole && shown.length <= limit;

    if (ranked && !isShort) {
      const { best, worst, direction, of, isAmongValues } = ranked;
      for (const one of [...best, ...worst]) noteGroup(name, one);
      if (total > best.length + worst.length) hasMoreDetails = true;
      const [first, last] = [best[0], worst[0]];
      if (!first) throw new Error("a ranking has a first group");
      const line = say.ranked({
        metric,
        where,
        direction,
        change: of === "change" ? periodNames() : null,
        isAmongValues,
        names: best.map(({ group }) => groupName(group)),
        value: rankedText(first.figure, of),
        opposite: last
          ? {
              names: worst.map(({ group }) => groupName(group)),
              value: rankedText(last.figure, of),
            }
          : null,
      });
      return [line, say.groupCount(numberText(String(total)), total), ...closing];
    }

    const spoken = shown.slice(0, limit);
    for (const one of spoken) noteGroup(name, one);
    const most = isWhole && withheld === 0 && !isCompared ? mostOf(name, shown) : null;
    const lines = spoken.map(({ group, figure }) => ({
      name: groupName(group),
      value:
        "current" in figure
          ? say.change(comparison(figure), null)
          : figure.value === null
            ? say.noValue(emptyText(figure))
            : amount(figure),
    }));
    const left = total - spoken.length - (isWhole ? withheld : 0);
    if (left > 0) hasMoreDetails = true;
    return [
      say.groups(metric, where, lines, isCompared ? periodNames() : null, left > 0),
      ...(most && spoken.includes(most.line)
        ? [say.mostOf(groupName(most.line.group), most.share)]
        : []),
      ...(left > 0 ? [say.moreGroups(numberText(String(left)), left, isWhole)] : []),
      ...closing,
    ];
  }

  type Line = { group: Group; figure: Figure };

  /** The group that has half of what adds up, or more. */
  function mostOf(name: string, lines: readonly Line[]): { line: Line; share: string } | null {
    const isAdded =
      ["sum", "records", "present"].includes(metricOf(name).kind) &&
      !evidence.warnings.some(
        ({ code, measure }) =>
          (code === "sum_of_unit_values" || code === "sum_over_time") && measure === name,
      );
    const all = lines.flatMap((line) => {
      const { figure } = line;
      const value =
        "current" in figure || figure.value === null || isDay(figure.value)
          ? null
          : toDecimal(figure.value);
      return value && value.units >= 0n
        ? [{ line, value, unit: "unit" in figure ? figure.unit : null }]
        : [];
    });
    const [first] = all.toSorted((one, other) => compareExact(other.value, one.value));
    if (!isAdded || !first || all.length < 3 || all.length < lines.length) return null;
    if (all.some(({ unit }) => unit !== first.unit)) return null;
    const total = all.reduce((sum, { value }) => add(sum, value), ofInteger(0));
    const share = divide({ ...first.value, units: first.value.units * 100n }, total);
    if (!share || compareExact(share.value, ofInteger(50)) < 0) return null;
    return {
      line: first.line,
      share: amount({ value: toText(roundTo(share.value, 1)), unit: "%" }),
    };
  }

  /** Who made the difference, as the page says it. Null for what does not add up, and where a group has no value. */
  function sayDrivers(name: string, where: string, lines: readonly Line[]): string | null {
    const metric = metricOf(name);
    if (!["sum", "records", "present"].includes(metric.kind)) return null;
    const isNoTotal = evidence.warnings.some(
      ({ code, measure }) =>
        (code === "sum_of_unit_values" || code === "sum_over_time") && measure === name,
    );
    const compared = lines.flatMap(({ group, figure }) =>
      "current" in figure ? [{ name: { group, figure }, figure }] : [],
    );
    const units = new Set(
      compared.flatMap(({ figure }) =>
        [figure.current, figure.previous].flatMap(({ value, unit }) =>
          value === null ? [] : [unit],
        ),
      ),
    );
    const found = isNoTotal || units.size !== 1 ? null : driversOf(compared);
    if (!found || found.most.length > SPOKEN.groups) return null;
    const [unit = null] = units;
    const size = (value: Decimal) => amount({ value: toText(sizeOf(value)), unit });
    const share = (part: Decimal, whole: Decimal) => {
      const exact =
        whole.units > 0n && unit !== "%"
          ? divide({ ...sizeOf(part), units: sizeOf(part).units * 100n }, whole)
          : null;
      return exact && amount({ value: toText(roundTo(exact.value, 1)), unit: "%" });
    };
    const moverOf = (movers: typeof found.most): SpokenMover | null => {
      const [first] = movers;
      if (!first || movers.length > SPOKEN.groups) return null;
      for (const one of movers) noteGroup(name, one.name);
      return {
        names: movers.map((one) => groupName(one.name.group)),
        direction: first.change.units > 0n ? "up" : "down",
        size: size(first.change),
        percent: movers.length === 1 ? share(first.change, first.before) : null,
      };
    };
    const [most, against] = [moverOf(found.most), moverOf(found.against)];
    if (!most) return null;
    if (lines.length > found.most.length + found.against.length) hasMoreDetails = true;
    const sum = (movers: typeof found.most) =>
      sizeOf(movers.reduce((all, { change }) => add(all, change), ofInteger(0)));
    const asked = order?.measure === name && order.of === "change" ? order.direction : null;
    return say.drove({
      ...{ metric, where, periods: periodNames(), most, against },
      isLarger: compareExact(sum(found.most), sum(found.against)) > 0,
      isOther: asked !== null && (asked === "asc" ? "down" : "up") !== most.direction,
      whole: {
        direction: found.change.units > 0n ? "up" : found.change.units < 0n ? "down" : "same",
        size: size(found.change),
        percent: share(found.change, found.before),
        now: amount({ value: toText(found.now), unit }),
      },
    });
  }

  /**
   * Which groups are at the ends. Only from all groups, or from an order that the server vouches for and that the shown groups
   * follow. Null whenever anything could speak against it.
   */
  function rank(name: string, lines: readonly Line[], isWhole: boolean) {
    const isOrdered = order?.measure === name;
    const of = (isOrdered && order.of) || "current";
    // Who is first in one period does not answer how two periods compare.
    if (periods && of !== "change") return null;
    const comparable = lines.flatMap((line) => {
      const figure = "current" in line.figure ? line.figure[of] : line.figure;
      const value = figure.value === null || isDay(figure.value) ? null : figure.value;
      return value === null ? [] : [{ ...line, value, unit: figure.unit }];
    });
    const isMixed = lines.some(({ figure }) =>
      ("current" in figure ? [figure.current, figure.previous] : [figure]).some(
        ({ reason }) => reason === "mixed_currency",
      ),
    );
    const [first] = comparable;
    if (!first || isMixed || comparable.some(({ unit }) => unit !== first.unit)) return null;
    const { method, fields } = calculationOf(name);
    if (method === "lowest" || method === "highest") return null;
    // Groups without a value can be neither the highest nor the lowest, and some may not even be here.
    const isAmongValues =
      comparable.length < lines.length ||
      (!isWhole && of === "change") ||
      evidence.warnings.some(({ code, measure, field }) =>
        measure === name ? code === "zero_denominator" : !!field && fields.includes(field),
      );
    const direction = isOrdered ? order.direction : "desc";
    const isBefore = (one: string, other: string) =>
      direction === "desc" ? compare(one, other) > 0 : compare(one, other) < 0;
    const isSorted = comparable.every(
      ({ value }, index) => index === 0 || !isBefore(value, comparable[index - 1]?.value ?? value),
    );
    if (!isWhole && !(isOrdered && isSorted)) return null;
    const bestValue = comparable.reduce(
      (best, { value }) => (isBefore(value, best) ? value : best),
      first.value,
    );
    const worstValue = comparable.reduce(
      (worst, { value }) => (isBefore(worst, value) ? value : worst),
      first.value,
    );
    const at = (value: string) => comparable.filter((one) => compare(one.value, value) === 0);
    const best = at(bestValue);
    // A rise is not "the biggest drop", also if everything else rose more.
    if (of === "change" && (direction === "desc") !== compare(bestValue, "0") > 0) return null;
    if ((isWhole && compare(bestValue, worstValue) === 0) || best.length > SPOKEN.groups)
      return null;
    const hasOpposite = isWhole && of !== "change" && !isOrdered;
    const worst = hasOpposite ? at(worstValue) : [];
    return {
      best,
      worst: worst.length > SPOKEN.groups ? [] : worst,
      direction,
      of,
      isAmongValues,
    };
  }

  function rankedText(figure: Figure, of: "current" | "previous" | "change"): string {
    if (!("current" in figure)) return amount(figure);
    return of === "change" ? say.change(comparison(figure), null) : amount(figure[of]);
  }

  function comparison({
    current,
    previous,
    change,
    changePercent,
  }: DatasetComparison): SpokenChange {
    const text = (figure: DatasetFigure) =>
      figure.value === null ? say.noValue(emptyText(figure)) : amount(figure);
    const both = { current: text(current), previous: text(previous) };
    if (change.value === null || isDay(change.value)) return { ...both, change: null };
    const { isNegative, isZero } = numberOf(change.value, locale);
    const direction = isZero ? "same" : isNegative ? "down" : "up";
    const isPoints = change.unit === "%";
    // Next to points, a percentage of a percentage would only confuse. It stays on the page.
    if (isPoints) hasMoreDetails = true;
    return {
      ...both,
      change: {
        direction,
        size: isPoints ? points(change) : amount(change, false),
        percent: isPoints || changePercent.value === null ? null : amount(changePercent, false),
        isFromZero: !isPoints && changePercent.reason === "zero_denominator",
      },
    };
  }

  function periodNames() {
    if (!periods) throw new Error("a comparison has two periods");
    return {
      current: periodWords(periods.current, locale),
      previous: periodWords(periods.previous, locale),
    };
  }

  /** What was calculated, from the evidence. The name that a model gave it is never read aloud. */
  function metricOf(name: string): Metric {
    const { method, fields } = calculationOf(name);
    const [first, second] = fields;
    const unit = unitOf(name);
    const named = (field: string) => fieldName(field, unit);
    switch (method) {
      case "count_of_records":
        return { kind: "records" };
      case "count_of_values":
        return { kind: "present", field: named(first ?? "") };
      case "sum":
        return { kind: "sum", field: named(first ?? "") };
      case "sum_divided_by_count":
        return { kind: "average", field: named(first ?? "") };
      case "lowest":
        return { kind: "lowest", field: named(first ?? "") };
      case "highest":
        return { kind: "highest", field: named(first ?? "") };
      case "total_divided_by_total":
        // With one field, the evidence does not say on which side the records were counted.
        return first !== undefined && second !== undefined
          ? { kind: "ratio", of: named(first), per: named(second) }
          : { kind: "rate", field: first === undefined ? null : named(first) };
      case "share_of_total":
        return { kind: "share", of: first === undefined ? null : named(first) };
    }
  }

  function isAboutRecords(name: string): boolean {
    return calculationOf(name).method === "count_of_records";
  }

  function calculationOf(name: string) {
    const calculation = evidence.calculations.find(({ measure }) => measure === name);
    if (!calculation) throw new Error("a result without its evidence");
    return calculation;
  }

  function unitOf(name: string): string | null {
    if (result.kind !== "summary") return null;
    for (const { figures } of result.groups) {
      const figure = figures[name];
      const unit = figure && ("current" in figure ? figure.current.unit : figure.unit);
      if (unit) return unit;
    }
    return null;
  }

  /** "Price (EGP)" is "Price" next to an amount in pounds. Any other unit in brackets says something. */
  function fieldName(field: string, unit: string | null = null): string {
    named.add(field);
    const plain = unit ? field.replace(`(${unit})`, " ") : field;
    return name(plain.replaceAll("_", " ")) ?? say.hiddenField;
  }

  function name(text: string): string | null {
    const label = labelWords(text);
    if (label === null) hasHiddenNames = true;
    return label;
  }

  function groupName({ by }: Group): string {
    return by
      .map((part, index) => {
        const field = groupedBy[index];
        if (!field) throw new Error("a group without its field");
        if (part === null) return say.withoutField(fieldName(field.field));
        if (typeof part === "boolean") return say.flag(fieldName(field.field), part);
        const isDate = field.bucket !== null || typeOf(field.field) === "date";
        return (isDate && dayWords(part, locale)) || (name(part) ?? say.hiddenGroup);
      })
      .join(say.comma);
  }

  function typeOf(field: string) {
    return evidence.fields.find((one) => one.name === field)?.type;
  }

  /** An amount with its unit. A sign is said as a word, because a voice may skip a short line. */
  function amount(figure: DatasetFigure, isSigned = true): string {
    const { value, unit, rounded } = figure;
    if (value === null) throw new Error("no value to say");
    if (isDay(value)) return dayWords(value, locale) ?? value;
    const number = numberOf(value, locale, unit !== null && unit !== "%");
    if (number.isShortened) hasMoreDetails = true;
    const text = isSigned && number.isNegative ? say.minus(number.text) : number.text;
    const words =
      unit === null
        ? text
        : unit === "%"
          ? say.percent(text)
          : `${text} ${currencyName(unit, number.text === "1")}`;
    return number.isShortened || rounded ? say.about(words) : words;
  }

  function currencyName(unit: string, isOne: boolean): string {
    const words = labelWords(unitWords(unit, isOne, locale));
    // Without its currency an amount means nothing, so it is said that the page has it.
    if (words === null) hasHiddenNames = true;
    return words ?? say.hiddenCurrency;
  }

  function points(figure: DatasetFigure): string {
    const number = numberOf(figure.value ?? "", locale);
    if (number.isShortened) hasMoreDetails = true;
    const words = say.points(number.text, number.text === "1");
    return number.isShortened || figure.rounded ? say.about(words) : words;
  }

  function numberText(value: string): string {
    return numberOf(value, locale).text;
  }

  function emptyText({ reason, byCurrency }: DatasetFigure): Empty {
    if (reason === "mixed_currency" && byCurrency && byCurrency.length > 0) {
      return {
        reason,
        amounts: byCurrency.map(({ currency, value }) =>
          currency === null
            ? say.noCurrency(amount({ value, unit: null }))
            : amount({ value, unit: currency }),
        ),
      };
    }
    return { reason: reason ?? "no_values", amounts: [] };
  }

  /** The conditions of the answer. Without them the same number would mean something else. */
  function conditions(after: BeforeConditions): string {
    const { filters } = evidence;
    if (filters.length === 0) return "";
    if (filters.length > SPOKEN.filters) {
      hasMoreDetails = true;
      return say.manyConditions(numberText(String(filters.length)));
    }
    return say.where(filters.map(condition), after);
  }

  function condition(filter: DatasetFilter): string {
    const { field, op, currency = currencyIn(filter.field) } = filter;
    const type = typeOf(field);
    const unit = type === "percent" ? "%" : currency;
    const one = (value: unknown): string => {
      if (typeof value === "boolean") return say.yesOrNo(value);
      if (type === "date" && typeof value === "string") {
        return dayWords(value, locale) ?? say.hiddenValue;
      }
      const isNumber = type === "number" || type === "money" || type === "percent";
      if (isNumber && /^-?\d+(\.\d+)?$/.test(String(value))) {
        return amount({
          value: String(value),
          unit,
        });
      }
      return (typeof value === "string" && name(value)) || say.hiddenValue;
    };
    values.add(field);
    const subject = fieldName(field, unit);
    switch (op) {
      case "is_missing":
      case "is_present":
        return say.presence(subject, op === "is_present");
      case "between":
        return type === "date" && typeof filter.from === "string" && typeof filter.to === "string"
          ? say.during(subject, periodWords({ from: filter.from, to: filter.to }, locale))
          : say.between(subject, one(filter.from), one(filter.to));
      case "in": {
        const all = filter.values ?? [];
        if (all.length > SPOKEN.values) {
          hasMoreDetails = true;
          return say.oneOfMany(subject, numberText(String(all.length)));
        }
        return say.oneOf(subject, all.map(one));
      }
      default:
        return say.compare(subject, op, one(filter.value), type === "date");
    }
  }

  /** What a listener has to know, in one sentence. */
  function caveats(): string[] {
    const said = evidence.warnings.flatMap(({ code, field, count = 0 }) => {
      if (!isSaid(code)) return [];
      const subject = field === undefined ? null : fieldName(field, currencyIn(field));
      return [say.warning(code, subject, say.count(numberText(String(count)), count), count)];
    });
    // Gaps in a field that was named already would be said twice.
    const count = evidence.filters
      .filter(({ field }) => !evidence.warnings.some((one) => one.field === field && one.count))
      .reduce((sum, { undecided }) => sum + undecided, 0);
    if (count > 0) {
      said.push(say.undecided(say.count(numberText(String(count)), count), count));
    }
    said.push(...answer.limitations.flatMap((one) => say.limitation(one) ?? []));
    const unique = [...new Set(said)];
    return unique.length === 0 ? [] : [say.note(unique)];
  }

  function noteGroup(name: string, { figure }: Line): void {
    for (const { field } of groupedBy) values.add(field);
    noteFigure(name, figure);
  }

  /** A total of one value is that value, and so is the lowest or highest of many. */
  function noteFigure(name: string, figure: Figure): void {
    const { method, fields } = calculationOf(name);
    if (method === "count_of_records" || method === "count_of_values") {
      for (const field of fields) totals.add(field);
      return;
    }
    const parts = "current" in figure ? [figure.current, figure.previous] : [figure];
    const isOneValue =
      method === "lowest" ||
      method === "highest" ||
      parts.some(
        ({ value, used, byCurrency = [] }) =>
          (value !== null && (used === undefined || used < 2)) ||
          byCurrency.some((one) => one.used < 2),
      );
    for (const field of fields) (isOneValue ? values : totals).add(field);
  }
}

const currencyIn = (field: string) => /\(([A-Z]{3})\)/.exec(field)?.[1] ?? null;

function figureOf(group: Group, name: string): Figure {
  const figure = group.figures[name];
  if (!figure) throw new Error("a group without a figure");
  return figure;
}

/** Compares two exact decimal numbers. */
function compare(one: string, other: string): number {
  const places = Math.max(...[one, other].map((text) => text.split(".")[1]?.length ?? 0));
  const [left, right] = [one, other].map((text) => {
    const [whole = "", fraction = ""] = text.split(".");
    return BigInt(whole + fraction.padEnd(places, "0"));
  });
  if (left === undefined || right === undefined) throw new Error("two numbers are needed");
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Which classes of fields may go to one provider of speech. */
export interface SpeechPolicy {
  values: readonly DatasetFieldClass[];
  totals: readonly DatasetFieldClass[];
  names: readonly DatasetFieldClass[];
}

/** For every provider outside this server, until the project owner decides otherwise: public fields only. */
export const EXTERNAL_SPEECH: SpeechPolicy = {
  values: ["public"],
  totals: ["public"],
  names: ["public"],
};

/**
 * The fields that this provider must not hear about. The text may be sent only if there are none. A field that nobody has
 * classified counts as personal.
 */
export function fieldsToKeep(
  { discloses }: Pick<SpokenSummary, "discloses">,
  classes: Readonly<Record<string, DatasetFieldClass>>,
  policy: SpeechPolicy = EXTERNAL_SPEECH,
): string[] {
  const classOf = (field: string) =>
    (Object.hasOwn(classes, field) ? classes[field] : undefined) ?? "personal";
  return [
    ...discloses.values.filter((field) => !policy.values.includes(classOf(field))),
    ...discloses.totals.filter((field) => !policy.totals.includes(classOf(field))),
    ...discloses.names.filter((field) => !policy.names.includes(classOf(field))),
  ];
}
