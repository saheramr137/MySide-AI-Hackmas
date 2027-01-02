import type { Comparison, Figure } from "./result.js";
import { add, compare, divide, ofInteger, subtract, toDecimal, type Decimal } from "./decimal.js";

/*
 * What made the difference between two periods: the line that moved most in the direction of the whole, and the one that moved most against it. It is
 * only adding and subtracting. Why something moved is not in the numbers, and is never said.
 */

const ZERO = ofInteger(0);
const isSame = (one: Decimal, other: Decimal) => compare(one, other) === 0;
export const sizeOf = (value: Decimal): Decimal =>
  value.units < 0n ? { units: -value.units, scale: value.scale } : value;
const signOf = ({ units }: Decimal) => (units > 0n ? 1 : units < 0n ? -1 : 0);

export interface Line<Name> {
  name: Name;
  before: Decimal;
  now: Decimal;
  change: Decimal;
}
export interface Drivers<Name> {
  before: Decimal;
  now: Decimal;
  /** Of everything together. */
  change: Decimal;
  /** The largest change in the direction of the whole. Several if they are the same. Of a whole that is as before, the largest rise. */
  most: Line<Name>[];
  /** The largest change the other way. Empty if every line went the same way, or not at all. */
  against: Line<Name>[];
  /** How much of the whole change the first one is. Null if something went against it, because then it is no part of it. */
  share: Decimal | null;
  /** How much of all movements the first one is, whichever way they went. From 0 to 1. */
  weight: number;
}

/** Null unless every line has both of its sides, and at least two lines are there and one has moved. */
export function driversOf<Name>(
  lines: readonly { name: Name; figure: Comparison }[],
): Drivers<Name> | null {
  const all: Line<Name>[] = [];
  /** Lines with records and no value. What they have is added, and how they moved nobody knows. */
  const unknown: Line<Name>[] = [];
  for (const { name, figure } of lines) {
    const sides = [figure.current, figure.previous];
    if (sides.some((side) => side.value === null && !isWithout(side))) return null;
    const [now, before] = [amountOf(figure.current), amountOf(figure.previous)];
    if (!now || !before) return null;
    const isKnown = sides.every(({ reason }) => reason !== "no_values");
    (isKnown ? all : unknown).push({ name, now, before, change: subtract(now, before) });
  }
  if (all.length < 2 || all.every(({ change }) => change.units === 0n)) return null;
  const sum = (of: (line: Line<Name>) => Decimal) =>
    all.reduce((total, line) => add(total, of(line)), ZERO);
  const every = (of: (line: Line<Name>) => Decimal) =>
    unknown.reduce((total, line) => add(total, of(line)), sum(of));
  const [before, now] = [every((line) => line.before), every((line) => line.now)];
  const change = subtract(now, before);
  const way = signOf(change) || 1;
  const largest = (sign: number) => {
    const there = all
      .filter((line) => signOf(line.change) === sign)
      .toSorted((one, other) => compare(sizeOf(other.change), sizeOf(one.change)));
    return there.filter((line) => there[0] && isSame(line.change, there[0].change));
  };
  const [most, against] = [largest(way), largest(-way)];
  const [first] = most;
  if (!first) return null;
  const moved = sum((line) => sizeOf(line.change));
  const weight = divide(sizeOf(first.change), moved)?.value ?? ZERO;
  return {
    ...{ before, now, change, most, against },
    share:
      against.length === 0 && unknown.length === 0
        ? (divide({ ...first.change, units: first.change.units * 100n }, change)?.value ?? null)
        : null,
    weight: Number(weight.units) / 10 ** weight.scale,
  };
}

/** Without a record, or with none that has a value, a line has brought nothing that is known to a total. */
const isWithout = ({ reason }: Figure) => reason === "no_records" || reason === "no_values";
const amountOf = (figure: Figure): Decimal | null =>
  figure.value === null ? (isWithout(figure) ? ZERO : null) : toDecimal(figure.value);
