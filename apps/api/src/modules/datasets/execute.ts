import type { AuthorizedData } from "./access.js";
import { DatasetError, LIMITS } from "./dataset.js";
import {
  add,
  compare as compareAmounts,
  divide,
  ofInteger,
  subtract,
  toDecimal,
  toText,
  type Decimal,
} from "./decimal.js";
import { fieldsOf, type Measure, type Plan, type RecordsPlan, type SummaryPlan } from "./plan.js";
import { isRealSum } from "./levels.js";
import { rangeOf, type ReadField } from "./profile.js";
import { isPresent, type Reading } from "./read.js";
import type {
  Comparison,
  EmptyReason,
  Evidence,
  Figure,
  Method,
  Result,
  Warning,
} from "./result.js";
import {
  compareLast,
  decider,
  groupRows,
  groupValue,
  isValueUnknown,
  readingAt,
  sortable,
  within,
  type Rows,
} from "./rows.js";

/*
 * Carries out a checked plan with plain code. The same plan on the same data always gives the same answer, together
 * with the evidence for it. No model takes part, and nothing here changes a record.
 */

type Amount = Extract<Reading, { state: "amount" }>;

export function execute(
  plan: Plan,
  data: AuthorizedData,
  fields: readonly ReadField[],
  { positions = false }: { positions?: boolean } = {},
): Result {
  const warnings: Warning[] = [];
  const warn = (warning: Warning) => {
    const isKnown = warnings.some(
      ({ code, field, measure }) =>
        code === warning.code && field === warning.field && measure === warning.measure,
    );
    if (!isKnown) warnings.push(warning);
  };
  const byName = new Map(fields.map((field) => [field.name, field]));
  const find = (name: string): ReadField => {
    const field = byName.get(name);
    // `checkPlan` has refused such a plan already. Access never rests on that check alone.
    if (!field) throw new DatasetError("unknown_field", "There is no such field.");
    return field;
  };
  const demandRead = (name: string): ReadField => {
    const field = find(name);
    if (field.access !== "read") {
      throw new DatasetError("totals_only", "Only totals are available for this field.");
    }
    return field;
  };

  const all = Array.from({ length: data.rowCount }, (_, index) => index);
  let rows: Rows = all;
  const deciders: { field: string; fits: (row: number) => boolean | null }[] = [];
  const filters = plan.where.map((filter) => {
    const field = demandRead(filter.field);
    const decide = decider(filter);
    deciders.push({ field: field.name, fits: (row) => decide(readingAt(field, row)) });
    const decided = rows.map((row) => decide(readingAt(field, row)));
    const before = rows;
    rows = before.filter((_, index) => decided[index]);
    if (isValueUnknown(filter, field)) warn({ code: "value_not_found", field: field.name });
    return {
      ...filter,
      kept: rows.length,
      removed: before.length - rows.length,
      undecided: decided.filter((one) => one === null).length,
    };
  });
  const byFilters = data.rowCount - rows.length;

  const answer = plan.kind === "records" ? listRecords(plan) : summarize(plan);
  if (answer.used === 0) warn({ code: "no_records" });
  const { used, outsidePeriods, ...result } = answer;
  const uses = usesOf(plan);
  for (const name of uses.keys()) {
    const field = find(name);
    for (const { assumed } of field.access === "read" ? field.ambiguities : []) {
      if (assumed !== null) warn({ code: "assumed_interpretation", field: name });
    }
  }
  return {
    ...result,
    evidence: {
      dataset: { id: data.id, version: data.version },
      filters,
      fields: [...uses].map(([name, usedFor]) => ({ name, type: find(name).type, usedFor })),
      calculations:
        plan.kind === "summary"
          ? plan.measures.map((measure) => ({
              measure: measure.as,
              method: methodOf(measure),
              fields: fieldsOf(measure),
              ...wholesOf(measure, plan),
            }))
          : [],
      rows: {
        counts: "only_records_you_may_see",
        considered: data.rowCount,
        used,
        excluded: { byFilters, outsidePeriods },
      },
      warnings,
    },
  };

  function listRecords({ select, sort, limit }: RecordsPlan) {
    const columns = select.map(demandRead);
    const order = sort.map(({ field, direction }) => ({ field: demandRead(field), direction }));
    const sorted = [...rows].sort((one, other) => {
      for (const { field, direction } of order) {
        const [left, right] = [readingAt(field, one), readingAt(field, other)];
        const result = compareLast(sortable(left), sortable(right), direction);
        if (result !== 0) return result;
      }
      return one - other;
    });
    for (const { field } of order) warnAboutGaps(field, rows);
    const shown = sorted.slice(0, limit);
    if (shown.length < sorted.length) {
      warn({ code: "result_shortened", count: sorted.length - shown.length });
    }
    return {
      kind: "records" as const,
      columns: select,
      rows: shown.map((row) =>
        columns.map(({ name, cells }) => {
          const cell = cells[row] ?? null;
          if (typeof cell !== "string" || cell.length <= LIMITS.shownLength) return cell;
          warn({ code: "text_shortened", field: name });
          return `${cell.slice(0, LIMITS.shownLength)}…`;
        }),
      ),
      total: sorted.length,
      ...(positions && { positions: shown }),
      used: rows.length,
      outsidePeriods: 0,
    };
  }

  function summarize({ where, groupBy, measures, compare, sort, limit }: SummaryPlan) {
    const divisions = groupBy.map(({ field, bucket }) => ({ field: demandRead(field), bucket }));
    const period = compare && {
      current: within(demandRead(compare.field), compare.current),
      previous: within(demandRead(compare.field), compare.previous),
    };
    const chosen = period
      ? rows.filter((row) => period.current(row) || period.previous(row))
      : rows;
    if (compare) warnAboutGaps(find(compare.field), rows);
    for (const { field } of divisions) {
      warnAboutGaps(field, chosen);
      warnAboutSpellings(field, chosen);
    }

    const groups = groupRows(chosen, divisions);
    const withheld = withheldGroups(measures, groups);
    const calculated = groups.map(({ by, rows: members }, index) => ({
      by,
      figures: Object.fromEntries(
        measures.map((measure): [string, Figure | Comparison] => {
          if (withheld.get(measure.as)?.has(index)) {
            return [measure.as, { value: null, reason: "withheld", unit: null }];
          }
          if (!period) return [measure.as, calculate(measure, members, wholeOf(measure))];
          const [now, before] = [period.current, period.previous].map((isIn): Figure => {
            const own = members.filter(isIn);
            const figure = calculate(measure, own, wholeOf(measure, isIn));
            const isNone = own.length === 0 && figure.reason === "no_values";
            return isNone ? { ...figure, reason: "no_records" } : figure;
          }) as [Figure, Figure];
          // A line that is new or gone. Where one of the periods has no records at all, nobody knows whether it is.
          const isNewOrGone =
            groupBy.length > 0 && chosen.some(period.current) && chosen.some(period.previous);
          return [measure.as, contrast(now, before, isNewOrGone && addsUp(measure))];
        }),
      ),
    }));
    for (const measure of measures) {
      const count = withheld.get(measure.as)?.size ?? 0;
      if (count > 0) warn({ code: "groups_withheld", measure: measure.as, count });
      for (const field of fieldsOf(measure).map(find)) warnAboutGaps(field, chosen);
      if (measure.op === "avg" && find(measure.field).type === "percent") {
        warn({ code: "average_of_percentages", measure: measure.as });
      }
      if (measure.op === "sum" && find(measure.field).unadded) {
        warn({ code: "sum_of_unit_values", field: measure.field, measure: measure.as });
      }
      const level = measure.op === "sum" ? find(measure.field).level : undefined;
      const range = level?.date ? rangeOf(find(level.date)) : undefined;
      if (measure.op === "sum" && level && !isRealSum({ where, groupBy, compare }, level, range)) {
        warn({ code: "sum_over_time", field: measure.field, measure: measure.as });
      }
    }

    const order = sort.map((by) => {
      if ("field" in by) {
        const index = groupBy.findIndex(({ field }) => field === by.field);
        return { direction: by.direction, valueOf: (one: Group) => groupValue(one.by[index]) };
      }
      const figureOf = ({ figures }: Group) => {
        const figure = figures[by.measure];
        return figure && ("value" in figure ? figure : figure[by.of ?? "current"]);
      };
      const units = new Set(
        calculated.flatMap((one) => {
          const figure = figureOf(one);
          return figure?.value ? [figure.unit] : figure?.byCurrency ? ["several"] : [];
        }),
      );
      if (units.size > 1 || units.has("several")) {
        throw new DatasetError(
          "mixed_currency",
          `"${by.measure}" has several currencies, which cannot be compared. Filter by one, or do not sort by it.`,
        );
      }
      return {
        direction: by.direction,
        valueOf: (one: Group) => {
          const value = figureOf(one)?.value;
          return value ? (toDecimal(value) ?? value) : null;
        },
      };
    });
    type Group = (typeof calculated)[number];
    const sorted = calculated
      .map((group, index) => ({ group, index }))
      .sort((one, other) => {
        for (const { direction, valueOf } of order) {
          const result = compareLast(valueOf(one.group), valueOf(other.group), direction);
          if (result !== 0) return result;
        }
        return one.index - other.index;
      })
      .map(({ group }) => group);
    const shown = sorted.slice(0, limit);
    if (shown.length < sorted.length) {
      warn({ code: "result_shortened", count: sorted.length - shown.length });
    }
    return {
      kind: "summary" as const,
      groups: shown,
      total: sorted.length,
      used: chosen.length,
      outsidePeriods: rows.length - chosen.length,
    };
  }

  /** Where only totals are allowed, which groups cannot have one. */
  function withheldGroups(
    measures: readonly Measure[],
    groups: readonly { rows: Rows }[],
  ): Map<string, Set<number>> {
    const result = new Map<string, Set<number>>();
    for (const measure of measures) {
      const field = fieldsOf(measure)
        .map(find)
        .find(({ access }) => access !== "read");
      if (!field) continue;
      const values = groups.map(
        ({ rows: members }) => members.filter((row) => isPresent(readingAt(field, row))).length,
      );
      const hidden = new Set(
        currencyCount(field) > 1
          ? values.keys()
          : [...values.keys()].filter((index) => (values[index] ?? 0) < data.minGroupSize),
      );
      // The total of all, less the groups that are shown, must not be the total of too few either.
      const size = () => [...hidden].reduce((sum, index) => sum + (values[index] ?? 0), 0);
      const shown = [...values.keys()]
        .filter((index) => !hidden.has(index))
        .sort((one, other) => (values[one] ?? 0) - (values[other] ?? 0) || one - other);
      while (size() > 0 && size() < data.minGroupSize && shown.length > 0) {
        hidden.add(shown.shift() ?? 0);
      }
      result.set(measure.as, hidden);
    }
    return result;
  }

  /** Every record that a part is a part of. Null for what is no part. */
  function wholeOf(measure: Measure, isIn?: (row: number) => boolean): Rows | null {
    if (measure.op !== "share") return null;
    const { beyond = [] } = measure;
    const narrowing = deciders.filter(({ field }) => !beyond.includes(field));
    return all.filter(
      (row) => narrowing.every(({ fits }) => fits(row)) && (isIn === undefined || isIn(row)),
    );
  }
  function wholesOf(
    measure: Measure,
    { compare }: SummaryPlan,
  ): { wholes?: Figure[]; beyond?: readonly string[] } {
    if (measure.op !== "share") return {};
    const sides = compare
      ? [compare.current, compare.previous].map((span) => within(demandRead(compare.field), span))
      : [undefined];
    return {
      wholes: sides.map((isIn) =>
        calculate({ as: measure.as, ...measure.of }, wholeOf(measure, isIn) ?? []),
      ),
      ...(measure.beyond && { beyond: measure.beyond }),
    };
  }

  /** What part of the whole these records are, in percent. */
  function shareOf({ as, of }: Extract<Measure, { op: "share" }>, some: Rows, whole: Rows): Figure {
    const [part, total] = [some, whole].map((rows_) => calculate({ as, ...of }, rows_)) as [
      Figure,
      Figure,
    ];
    const { used = 0 } = part;
    const none = (reason: EmptyReason): Figure => ({ value: null, reason, unit: "%", used });
    // Amounts in several currencies have no total, so nothing is a part of it.
    if (total.byCurrency || part.byCurrency) return none("mixed_currency");
    const [top, bottom] = [part, total].map(({ value }) => toDecimal(value ?? ""));
    if (!top || !bottom) return none(part.reason ?? "no_values");
    const divided = divide({ units: top.units * 100n, scale: top.scale }, bottom);
    if (!divided) {
      warn({ code: "zero_denominator", measure: as });
      return none("zero_denominator");
    }
    // That a part of a whole has more digits than anybody needs, is no news. The figure itself says that it is rounded.
    return {
      value: toText(divided.value),
      unit: "%",
      used,
      ...(divided.rounded && { rounded: true as const }),
    };
  }

  function calculate(measure: Measure, some: Rows, whole: Rows | null = null): Figure {
    switch (measure.op) {
      case "share":
        return shareOf(measure, some, whole ?? some);
      case "count": {
        const { field } = measure;
        const count =
          field === undefined
            ? some.length
            : some.filter((row) => isPresent(readingAt(find(field), row))).length;
        return { value: String(count), unit: null, used: count };
      }
      case "ratio":
        return divideTotals(measure, some);
      case "min":
      case "max":
        if (find(measure.field).type === "date") return firstOrLastDay(measure, some);
    }
    const field = find(measure.field);
    const unit = field.type === "percent" ? "%" : null;
    const amounts = amountsIn(field, some);
    const currencies = [...new Set(amounts.map(({ currency }) => currency))];
    const figures = currencies.map((currency): Figure & { value: string } => {
      const same = amounts.filter((one) => one.currency === currency);
      return { ...aggregate(measure.op, same), unit: currency ?? unit, used: same.length };
    });
    const [figure, ...others] = figures;
    if (!figure) return { value: null, reason: "no_values", unit, used: 0 };
    if (figures.some(({ rounded }) => rounded)) warn({ code: "rounded", measure: measure.as });
    if (others.length === 0) return figure;
    warn({ code: "mixed_currency", measure: measure.as });
    return {
      value: null,
      reason: "mixed_currency",
      unit: null,
      used: figures.reduce((sum, { used = 0 }) => sum + used, 0),
      byCurrency: figures.map(({ value, unit: currency, used = 0 }) => ({ currency, value, used })),
    };
  }

  function firstOrLastDay({ op, field }: { op: string; field: string }, some: Rows): Figure {
    const days = some
      .flatMap((row) => {
        const reading = readingAt(find(field), row);
        return reading.state === "day" ? [reading.day] : [];
      })
      .sort();
    const value = op === "min" ? days[0] : days.at(-1);
    return value
      ? { value, unit: null, used: days.length }
      : { value: null, reason: "no_values", unit: null, used: 0 };
  }

  function divideTotals({ as, of, per }: Extract<Measure, { op: "ratio" }>, some: Rows): Figure {
    const parts = [of, per];
    // An amount without its counterpart would make the result too high or too low.
    const both = some.filter((row) =>
      parts.every(({ op, field }) => {
        if (field === undefined) return true;
        const reading = readingAt(find(field), row);
        return op === "sum" ? reading.state === "amount" : isPresent(reading);
      }),
    );
    if (both.length === 0) return { value: null, reason: "no_values", unit: null, used: 0 };
    const totals = parts.map(({ op, field }) => {
      if (op === "count" || field === undefined) {
        return { total: ofInteger(both.length), units: [null] as (string | null)[] };
      }
      const amounts = amountsIn(find(field), both);
      return {
        total: sumOf(amounts),
        units: [...new Set(amounts.map(({ currency }) => currency))],
      };
    });
    const [top, bottom] = totals;
    if (!top || !bottom) throw new Error("a ratio has two parts");
    const [over, under] = [top.units[0] ?? null, bottom.units[0] ?? null];
    const used = both.length;
    // Two amounts can be divided only if both are in the same currency.
    const isMixed = top.units.length > 1 || bottom.units.length > 1;
    if (isMixed || (parts.every(isMoney) && over !== under)) {
      warn({ code: "mixed_currency", measure: as });
      return { value: null, reason: "mixed_currency", unit: null, used };
    }
    // `checkPlan` has refused "leads for each EGP" already.
    if (over === null && under !== null) {
      throw new DatasetError("not_supported", "A ratio cannot be divided by money.");
    }
    const unit = over === under ? null : over;
    const divided = divide(top.total, bottom.total);
    if (!divided) {
      warn({ code: "zero_denominator", measure: as });
      return { value: null, reason: "zero_denominator", unit, used };
    }
    if (divided.rounded) warn({ code: "rounded", measure: as });
    return {
      value: toText(divided.value),
      unit,
      used,
      ...(divided.rounded && { rounded: true as const }),
    };
  }

  function isMoney({ op, field }: { op: string; field?: string | undefined }): boolean {
    return op === "sum" && field !== undefined && find(field).type === "money";
  }

  /** Says what was left out of a calculation, but nothing about fields with totals only. */
  function warnAboutGaps(field: ReadField, some: Rows): void {
    if (field.access !== "read") return;
    const count = (state: string) =>
      some.filter((row) => readingAt(field, row).state === state).length;
    const [missing, conflicts] = [count("missing"), count("invalid")];
    if (missing > 0) warn({ code: "missing_values", field: field.name, count: missing });
    if (conflicts > 0) warn({ code: "conflicting_values", field: field.name, count: conflicts });
  }

  function warnAboutSpellings(field: ReadField, some: Rows): void {
    const spellings = new Map<string, string>();
    for (const row of some) {
      const reading = readingAt(field, row);
      if (reading.state !== "text") continue;
      const spelling = String(field.cells[row]);
      if ((spellings.get(reading.key) ?? spelling) !== spelling) {
        warn({ code: "spellings_merged", field: field.name });
        return;
      }
      spellings.set(reading.key, spelling);
    }
  }
}

const amountsIn = (field: ReadField, rows: Rows): Amount[] =>
  rows.flatMap((row) => {
    const reading = readingAt(field, row);
    return reading.state === "amount" ? [reading] : [];
  });

const currencyCount = ({ readings }: ReadField) =>
  new Set(readings.flatMap((one) => (one.state === "amount" ? [one.currency] : []))).size;

const sumOf = (amounts: readonly Amount[]): Decimal =>
  amounts.reduce((sum, { amount }) => add(sum, amount), ofInteger(0));

function aggregate(
  op: "sum" | "avg" | "min" | "max",
  amounts: readonly Amount[],
): { value: string; rounded?: true } {
  if (op === "sum") return { value: toText(sumOf(amounts)) };
  if (op === "avg") {
    const divided = divide(sumOf(amounts), ofInteger(amounts.length));
    if (!divided) throw new Error("an average needs a value");
    return { value: toText(divided.value), ...(divided.rounded && { rounded: true as const }) };
  }
  const sign = op === "min" ? 1 : -1;
  const found = amounts.reduce((best, one) =>
    sign * compareAmounts(one.amount, best.amount) < 0 ? one : best,
  );
  return { value: toText(found.amount) };
}

/** What a line has brought to everything together. Without a record it has brought nothing. */
const addsUp = ({ op }: Measure) => op === "sum" || op === "count" || op === "share";

/**
 * The change is calculated from the values as they are shown. With `isNewOrGone` a line without any record in one period has brought nothing to it,
 * which is known. A record without a value is something else: then nobody knows what it would have brought.
 */
function contrast(current: Figure, previous: Figure, isNewOrGone: boolean): Comparison {
  const none = (reason: EmptyReason): Figure => ({ value: null, reason, unit: null });
  const isNothing = ({ value, reason }: Figure) =>
    isNewOrGone && value === null && reason === "no_records";
  const missing = [current, previous].find((one) => one.value === null && !isNothing(one));
  const change = (): [Figure, Figure] => {
    if (missing) return [none(missing.reason ?? "no_values"), none(missing.reason ?? "no_values")];
    if (isNothing(current) && isNothing(previous)) return [none("no_records"), none("no_records")];
    const isNew = isNothing(previous);
    if (!isNew && !isNothing(current) && current.unit !== previous.unit)
      return [none("mixed_currency"), none("mixed_currency")];
    const [now, before] = [current, previous].map((one) =>
      isNothing(one) ? ofInteger(0) : toDecimal(one.value ?? ""),
    );
    // Days have no percentage.
    if (!now || !before) return [none("no_values"), none("no_values")];
    const difference = subtract(now, before);
    const size = before.units < 0n ? { ...before, units: -before.units } : before;
    const share = divide({ units: difference.units * 100n, scale: difference.scale }, size);
    return [
      { value: toText(difference), unit: isNothing(current) ? previous.unit : current.unit },
      // Of something that is new, no percentage of before can be said.
      isNew
        ? { ...none("no_records"), unit: "%" }
        : share
          ? {
              value: toText(share.value),
              unit: "%",
              ...(share.rounded && { rounded: true as const }),
            }
          : { ...none("zero_denominator"), unit: "%" },
    ];
  };
  const [difference, changePercent] = change();
  return { current, previous, change: difference, changePercent };
}

function methodOf(measure: Measure): Method {
  switch (measure.op) {
    case "count":
      return measure.field === undefined ? "count_of_records" : "count_of_values";
    case "sum":
      return "sum";
    case "avg":
      return "sum_divided_by_count";
    case "min":
      return "lowest";
    case "max":
      return "highest";
    case "ratio":
      return "total_divided_by_total";
    case "share":
      return "share_of_total";
  }
}

type Use = Evidence["fields"][number]["usedFor"][number];

function usesOf(plan: Plan): Map<string, Use[]> {
  const uses = new Map<string, Use[]>();
  const note = (name: string, use: Use) => {
    const known = uses.get(name) ?? [];
    if (!known.includes(use)) uses.set(name, [...known, use]);
  };
  plan.where.forEach(({ field }) => note(field, "filter"));
  if (plan.kind === "records") {
    plan.select.forEach((field) => note(field, "list"));
    plan.sort.forEach(({ field }) => note(field, "sort"));
    return uses;
  }
  plan.groupBy.forEach(({ field }) => note(field, "group"));
  plan.measures.flatMap(fieldsOf).forEach((field) => note(field, "measure"));
  if (plan.compare) note(plan.compare.field, "period");
  plan.sort.forEach((sort) => "field" in sort && note(sort.field, "sort"));
  return uses;
}
