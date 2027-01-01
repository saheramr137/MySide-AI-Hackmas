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
  for (const { name, figure } of lines) {
    const [now, before] = [amountOf(figure.current), amountOf(figure.previous)];
    if (!now || !before) return null;
    all.push({ name, now, before, change: subtract(now, before) });
  }
  if (all.length < 2 || all.every(({ change }) => change.units === 0n)) return null;
  const sum = (of: (line: Line<Name>) => Decimal) =>
    all.reduce((total, line) => add(total, of(line)), ZERO);
  const [before, now] = [sum((line) => line.before), sum((line) => line.now)];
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
      against.length === 0
        ? (divide({ ...first.change, units: first.change.units * 100n }, change)?.value ?? null)
        : null,
    weight: Number(weight.units) / 10 ** weight.scale,
  };
}

/** A line that had no records in one of the periods has brought nothing to a total there. */
function amountOf({ value, reason }: Figure): Decimal | null {
  if (value === null) return reason === "no_values" ? ZERO : null;
  return toDecimal(value);
}
