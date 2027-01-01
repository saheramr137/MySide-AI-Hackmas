import type { Filter, SummaryPlan } from "./plan.js";
import type { DateBucket, ReadField } from "./profile.js";
import { keyOf } from "./read.js";
import { bucketOf } from "./rows.js";

/*
 * Whether the values of a column say how much there was at one moment, such as a balance or a stock. Those of several accounts on one
 * day can be added up. Those of one account on several days cannot: whoever has 100 today and had 100 yesterday does not have 200.
 * Where the records show how each value follows from the one before, that is reason enough, whatever the column is called. A word
 * such as "balance" is one only together with records that repeat the same things on several days.
 */

export interface Level {
  /** The column that says when it was. Null if only the order of the records shows it. */
  date: string | null;
  /** The longest of these periods in which nothing is there twice, so that a sum within one is real. Null if not even a day is one. */
  every: DateBucket | null;
}

/** Enough to tell a rule from a coincidence, and few enough to try every pair of columns. */
const SAMPLE = 200;
const ENOUGH = 8;
const SHARE = 0.95;
/** In a table with more amounts than this, every pair of them would take too long, and only single columns are tried. */
const PAIRED = 40;
const TOLERANCE = 0.011;

/** How much there is, in words of every trade. */
const HOW_MUCH =
  /(?<![\p{L}\p{N}])(?:balances?|stock|inventory|on hand|headcount|(?:ال)?(?:رصيد|[أا]رصد[ةه]|مخزون))(?![\p{L}\p{N}])/u;
/** How much came, went or is owed: each such value is another amount. */
const MOVED =
  /(?<![\p{L}\p{N}])(?:chang\p{L}*|mov\p{L}*|add\p{L}*|receiv\p{L}*|sold|sales?|us(?:ed|age)|issued|order\p{L}*|purchas\p{L}*|bought|transfer\p{L}*|adjust\p{L}*|due|owed|outstanding|unpaid|(?:ال)?(?:حرك[ةه]|تغير|مضاف|وارد|صادر|مباع|مبيعات|مستحق|متبقي))(?![\p{L}\p{N}])/u;
const isHowMuch = (name: string) => {
  const words = keyOf(name).replace(/[_-]/g, " ");
  return HOW_MUCH.test(words) && !MOVED.test(words);
};

type Values = ReadonlyMap<ReadField, readonly (number | null)[]>;

export function levelFields(fields: readonly ReadField[]): Map<string, Level> {
  const found = new Map<string, Level>();
  const readable = fields.filter(({ access }) => access === "read");
  const amounts = readable.filter(({ type }) => type === "money" || type === "number");
  if (amounts.length === 0) return found;
  const dates = readable.filter(({ type }) => type === "date");
  const things = readable.filter(({ type }) => type === "category" || type === "text");
  const values: Values = new Map(
    amounts.map((field) => [
      field,
      field.readings.map((reading) =>
        // For a comparison only. No result is ever calculated from these.
        reading.state === "amount"
          ? Number(reading.amount.units) / 10 ** reading.amount.scale
          : null,
      ),
    ]),
  );

  const kept = new Set<ReadField>();
  for (const { date, thing, pairs } of successions(readable, dates, things)) {
    for (const field of amounts) {
      if (kept.has(field) || !followsFromBefore(field, amounts, values, pairs)) continue;
      kept.add(field);
      const every = date && onceIn(rowsWith(field), date, thing ? [thing] : []);
      found.set(field.name, { date: date?.name ?? null, every });
    }
  }
  /** It depends on the lines that have a value, and most columns have one on every line. */
  let ofAllLines: { level: Level | null } | undefined;
  for (const field of amounts) {
    if (kept.has(field) || !isHowMuch(field.name) || isRest(field, amounts, values)) continue;
    const isFull = field.readings.every(({ state }) => state === "amount");
    const { level } = isFull
      ? (ofAllLines ??= { level: momentsOf(field, fields) })
      : { level: momentsOf(field, fields) };
    if (level) found.set(field.name, level);
  }
  return found;
}

/** What a column would be if its values are how much there was: null if nothing is there twice, so that a sum is real either way. */
export function momentsOf(field: ReadField, fields: readonly ReadField[]): Level | null {
  const readable = fields.filter(({ access }) => access === "read");
  const things = readable.filter(({ type }) => type === "category" || type === "text");
  for (const date of readable.filter(({ type }) => type === "date")) {
    const repeated = repeatedIn(rowsWith(field), date, things);
    if (repeated) return { date: date.name, every: repeated.every };
  }
  return null;
}

/** So many of the places for one value of each thing in each period have to be filled. */
const FILLED = 0.75;
const PERIODS = 3;
/** Every pair of more columns than this would take too long. */
const THINGS = 8;

/**
 * The period of a table that has one line for every thing in each of them, such as a report for each month. Its amounts can be what
 * came in, such as sales, and then they add up. They can also be how much there was, such as members, and then they do not. Neither the
 * numbers nor the names can tell in general, so that somebody has to say it.
 */
export function regularPeriod(fields: readonly ReadField[]): Level | null {
  const readable = fields.filter(({ access }) => access === "read");
  const rows = Array.from({ length: fields[0]?.readings.length ?? 0 }, (_, row) => row);
  const different = (some: readonly ReadField[]) =>
    new Set(rows.map((row) => JSON.stringify(some.map((thing) => keyAt(thing, row))))).size;
  const named = readable.filter(({ type }) => type === "category" || type === "text");
  const things = named
    .filter((thing) => different([thing]) * PERIODS <= rows.length)
    .slice(0, THINGS);
  // One new thing each month, such as an offer with a number of its own, is not the same thing again.
  const isSeries = named.every((thing) => different([thing]) < rows.length);
  const pairs = things.flatMap((one, index) =>
    things.slice(index + 1).map((other) => [one, other]),
  );
  if (rows.length < ENOUGH) return null;
  for (const date of readable.filter(({ type }) => type === "date")) {
    const dated = rows.filter((row) => keyAt(date, row) !== null);
    for (const some of [
      ...(isSeries ? [[]] : []),
      ...things.map((thing) => [thing]),
      ...pairs,
      things,
    ]) {
      const every = onceIn(dated, date, some);
      if (every === null) continue;
      const places = different(some) * periodsIn(date, every);
      if (dated.length >= places * FILLED && dated.length >= different(some) * PERIODS) {
        return { date: date.name, every };
      }
    }
  }
  return null;
}

/** From the first to the last, also those without a line. */
function periodsIn(date: ReadField, every: DateBucket): number {
  const days = date.readings
    .flatMap((reading) => (reading.state === "day" ? [reading.day] : []))
    .sort();
  const [from = "", to = ""] = [days[0], days.at(-1)];
  if (every === "day") return (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  const months = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
  const size = { month: 1, quarter: 3, year: 12 }[every];
  return Math.floor(months(to) / size) - Math.floor(months(from) / size) + 1;
}

const rowsWith = ({ readings }: ReadField): number[] =>
  readings.flatMap(({ state }, row) => (state === "amount" ? [row] : []));
const keyAt = ({ readings }: ReadField, row: number): string | null => {
  const reading = readings[row];
  return reading?.state === "text" ? reading.key : reading?.state === "day" ? reading.day : null;
};

/* How each value follows from the one before */

interface Succession {
  date: ReadField | null;
  thing: ReadField | null;
  pairs: readonly (readonly [number, number])[];
}

/** Every order in which one record can follow another: by a date or as in the file, for everything together or for each thing. */
function* successions(
  fields: readonly ReadField[],
  dates: readonly ReadField[],
  things: readonly ReadField[],
): Generator<Succession> {
  const inFile = Array.from({ length: fields[0]?.readings.length ?? 0 }, (_, row) => row);
  for (const date of dates.length > 0 ? dates : [null]) {
    // The newest can also stand on top, as in the statement of a bank.
    for (const start of [inFile, inFile.toReversed()]) {
      const rows = date
        ? start
            .flatMap((row) => {
              const day = keyAt(date, row);
              return day === null ? [] : [{ row, day }];
            })
            .sort((one, other) => (one.day < other.day ? -1 : one.day > other.day ? 1 : 0))
            .map(({ row }) => row)
        : start;
      for (const thing of [null, ...things]) {
        const last = new Map<string, number>();
        const pairs: (readonly [number, number])[] = [];
        for (const row of rows) {
          const key = thing ? keyAt(thing, row) : "";
          if (key === null) continue;
          const before = last.get(key);
          if (before !== undefined) pairs.push([before, row]);
          last.set(key, row);
          if (pairs.length === SAMPLE) break;
        }
        if (pairs.length >= ENOUGH) yield { date, thing, pairs };
      }
    }
  }
}

/** Whether what was added or taken away stands in another column, or is the difference between two, such as what came and what went. */
function followsFromBefore(
  field: ReadField,
  amounts: readonly ReadField[],
  values: Values,
  pairs: Succession["pairs"],
): boolean {
  const own = values.get(field) ?? [];
  const others = amounts.filter((other) => other !== field).map((other) => values.get(other) ?? []);
  const steps = pairs.flatMap((pair) => {
    const [before, after] = [own[pair[0]], own[pair[1]]];
    return before == null || after == null ? [] : [{ pair, step: after - before }];
  });
  // Those where something has changed come first, because they show at once that two columns have nothing to do with each other. A
  // column that stays as it is, such as one of zeros, would otherwise be compared with every pair of others to the end.
  const changed = steps.filter(({ step }) => step !== 0);
  if (changed.length < ENOUGH) return false;
  const inOrder = [...changed, ...steps.filter(({ step }) => step === 0)];
  const isMovement = (moved: (row: number) => number | null) => {
    // The movement leads to the value on its line, or away from it.
    for (const at of [1, 0] as const) {
      const different = new Set<number>();
      let seen = 0;
      let wrong = 0;
      for (const { pair, step } of inOrder) {
        const change = moved(pair[at]);
        if (change === null) continue;
        const isWrong = Math.abs(step - change) > TOLERANCE;
        if (change === 0 && !isWrong) continue;
        seen++;
        different.add(change);
        if (isWrong) wrong++;
        if (wrong > SAMPLE * (1 - SHARE) || (wrong > 1 && wrong * 2 > seen)) break;
      }
      // Lines numbered 1, 2, 3 follow each other too.
      if (seen >= ENOUGH && different.size > 2 && wrong <= seen * (1 - SHARE)) return true;
    }
    return false;
  };
  return others.some((one, index) => {
    const at = (list: readonly (number | null)[], row: number) => list[row] ?? null;
    if (isMovement((row) => at(one, row))) return true;
    if (
      isMovement((row) => {
        const value = at(one, row);
        return value === null ? null : -value;
      })
    ) {
      return true;
    }
    if (others.length > PAIRED) return false;
    return others.some(
      (other, place) =>
        place !== index &&
        isMovement((row) => {
          const [came, went] = [at(one, row), at(other, row)];
          // In many statements only one of the two is filled in.
          return came === null && went === null ? null : (came ?? 0) - (went ?? 0);
        }),
    );
  });
}

/* A word for how much there is, and the same things again and again */

/** What is left of an amount after a payment, on the line of that amount. Such rests are different amounts. */
function isRest(field: ReadField, amounts: readonly ReadField[], values: Values): boolean {
  const own = values.get(field) ?? [];
  const others = amounts.filter((other) => other !== field && !isHowMuch(other.name));
  const rows = rowsWith(field).slice(0, SAMPLE);
  return others.some((all) =>
    others.some((part) => {
      if (part === all) return false;
      const [from, taken] = [values.get(all) ?? [], values.get(part) ?? []];
      const seen = rows.filter(
        (row) => from[row] != null && taken[row] != null && taken[row] !== 0,
      );
      const right = seen.filter(
        (row) => Math.abs((from[row] ?? 0) - (taken[row] ?? 0) - (own[row] ?? 0)) <= TOLERANCE,
      );
      return seen.length >= Math.min(ENOUGH, rows.length) && right.length >= seen.length * SHARE;
    }),
  );
}

const BUCKETS = ["year", "quarter", "month", "day"] as const;

/** The longest period in which every thing is there once at most. */
function onceIn(
  rows: readonly number[],
  date: ReadField,
  things: readonly ReadField[],
): DateBucket | null {
  return (
    BUCKETS.find((bucket) => {
      const seen = new Set<string>();
      return rows.every((row) => {
        const key = momentOf(row, date, things, bucket);
        if (key === null) return true;
        const isNew = !seen.has(key);
        seen.add(key);
        return isNew;
      });
    }) ?? null
  );
}
function momentOf(
  row: number,
  date: ReadField,
  things: readonly ReadField[],
  bucket: DateBucket,
): string | null {
  const day = keyAt(date, row);
  return day === null
    ? null
    : JSON.stringify([bucketOf(day, bucket), ...things.map((thing) => keyAt(thing, row))]);
}

/**
 * Whether the same things are there on several days, and in which period each is there once. A list with one line for each account
 * has a word such as "balance" too, and its sum is real.
 */
function repeatedIn(
  rows: readonly number[],
  date: ReadField,
  things: readonly ReadField[],
): { every: DateBucket | null } | null {
  const different = (some: readonly ReadField[]) =>
    new Set(rows.map((row) => JSON.stringify(some.map((thing) => keyAt(thing, row))))).size;
  const days = new Set(rows.map((row) => keyAt(date, row)));
  if (days.size < 2) return null;
  const namesEach = things.some((thing) => different([thing]) === rows.length);
  const several = things.filter((thing) => different([thing]) < rows.length);
  const pairs = several.flatMap((one, index) =>
    several.slice(index + 1).map((other) => [one, other]),
  );
  const candidates = [[], ...several.map((thing) => [thing]), ...pairs, several];
  const found = candidates.flatMap((some) => {
    const count = different(some);
    if (rows.length < count * 2) return [];
    const every = onceIn(rows, date, some);
    if (every === null) return [];
    // Every account at every end of a month: then the lines are moments, also if each has a number of its own.
    const moments = new Set(rows.map((row) => bucketOf(keyAt(date, row) ?? "", every))).size;
    const isGrid = count > 1 && rows.length * 4 >= count * moments * 3;
    return isGrid || !namesEach ? [every] : [];
  });
  // The shortest is the safe one. With a longer one, a thing could be added to itself.
  const every = BUCKETS.findLast((bucket) => found.includes(bucket));
  if (every) return { every };
  return namesEach ? null : { every: null };
}

/* Which sums are real */

const LENGTH: Readonly<Record<DateBucket, number>> = { day: 0, month: 1, quarter: 2, year: 3 };
interface Span {
  from: string;
  to: string;
}

/** The days that the conditions leave, of those that the column has. */
function daysLeft(
  where: readonly Filter[],
  date: string,
  range: Span | undefined,
): { from: string | undefined; to: string | undefined } {
  let [from, to] = [range?.from, range?.to];
  for (const filter of where) {
    if (filter.field !== date) continue;
    const start =
      filter.op === "between"
        ? filter.from
        : filter.op === "in"
          ? filter.values.toSorted()[0]
          : filter.op === "equals" || filter.op === "at_least" || filter.op === "more_than"
            ? filter.value
            : undefined;
    const end =
      filter.op === "between"
        ? filter.to
        : filter.op === "in"
          ? filter.values.toSorted().at(-1)
          : filter.op === "equals" || filter.op === "at_most" || filter.op === "less_than"
            ? filter.value
            : undefined;
    if (typeof start === "string" && (from === undefined || start > from)) from = start;
    if (typeof end === "string" && (to === undefined || end < to)) to = end;
  }
  return { from, to };
}

/** Whether the conditions leave only one such period. `range` has the first and the last day of the column. */
export function staysInOne(
  where: readonly Filter[],
  { date, every }: Level,
  range: Span | undefined,
): boolean {
  if (date === null || every === null) return false;
  const { from, to } = daysLeft(where, date, range);
  return from !== undefined && to !== undefined && isOne({ from, to }, every);
}

/** The last of these periods that the conditions leave, such as "2026-12" or "2026-12-31". */
export function lastPeriod(
  where: readonly Filter[],
  { date, every }: Level,
  range: Span | undefined,
): string | null {
  if (date === null || every === null) return null;
  const { to } = daysLeft(where, date, range);
  return to === undefined ? null : bucketOf(to, every);
}
const isOne = ({ from, to }: Span, every: DateBucket) =>
  from > to || bucketOf(from, every) === bucketOf(to, every);

/** Whether a sum counts the same thing once for each group and period, and not again on every day. */
export function isRealSum(
  { where, groupBy, compare }: Pick<SummaryPlan, "where" | "groupBy" | "compare">,
  level: Level,
  range: Span | undefined,
): boolean {
  const { date, every } = level;
  if (date === null || every === null) return false;
  if (staysInOne(where, level, range)) return true;
  if (
    groupBy.some(({ field, bucket = "day" }) => field === date && LENGTH[bucket] <= LENGTH[every])
  ) {
    return true;
  }
  return compare?.field === date && isOne(compare.current, every) && isOne(compare.previous, every);
}
