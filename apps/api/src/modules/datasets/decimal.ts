/*
 * Exact decimal numbers. With JavaScript's own, 0.1 + 0.2 is not 0.3, which is wrong for money.
 */

/** `units` divided by ten to the power of `scale`. */
export interface Decimal {
  units: bigint;
  scale: number;
}

/** Digits after the point in the result of a division. */
export const DIVISION_PLACES = 6;

const power = (exponent: number) => 10n ** BigInt(exponent);
const absolute = (value: bigint) => (value < 0n ? -value : value);

export const ofInteger = (value: number): Decimal => ({ units: BigInt(value), scale: 0 });

/** Reads "-12.50" or "1e-7", as JavaScript writes numbers. Null for anything else. */
export function toDecimal(text: string): Decimal | null {
  const match = /^(-?)(\d{1,40})(?:\.(\d{1,40}))?(?:e([+-]?\d{1,2}))?$/i.exec(text);
  if (!match) return null;
  const [, sign = "", whole = "", fraction = "", exponent = "0"] = match;
  const units = BigInt(sign + whole + fraction);
  const scale = fraction.length - Number(exponent);
  return scale < 0 ? { units: units * power(-scale), scale: 0 } : { units, scale };
}

function align(one: Decimal, other: Decimal): [bigint, bigint, number] {
  const scale = Math.max(one.scale, other.scale);
  return [one.units * power(scale - one.scale), other.units * power(scale - other.scale), scale];
}

export function add(one: Decimal, other: Decimal): Decimal {
  const [left, right, scale] = align(one, other);
  return { units: left + right, scale };
}

export function subtract(one: Decimal, other: Decimal): Decimal {
  return add(one, { units: -other.units, scale: other.scale });
}

export function compare(one: Decimal, other: Decimal): number {
  const [left, right] = align(one, other);
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Null when dividing by zero. Halves are rounded away from zero, and `rounded` says if that happened. */
export function divide(one: Decimal, other: Decimal): { value: Decimal; rounded: boolean } | null {
  if (other.units === 0n) return null;
  const top = one.units * power(other.scale + DIVISION_PLACES);
  const bottom = other.units * power(one.scale);
  const isNegative = top < 0n !== bottom < 0n;
  const [dividend, divisor] = [absolute(top), absolute(bottom)];
  const rest = dividend % divisor;
  const units = dividend / divisor + (rest * 2n >= divisor ? 1n : 0n);
  return {
    value: { units: isNegative ? -units : units, scale: DIVISION_PLACES },
    rounded: rest !== 0n,
  };
}

/** Without zeros at the end, so that equal numbers have equal texts. */
export function toText({ units, scale }: Decimal): string {
  const digits = absolute(units)
    .toString()
    .padStart(scale + 1, "0");
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale).replace(/0+$/, "");
  return `${units < 0n ? "-" : ""}${whole}${fraction && `.${fraction}`}`;
}

/** With fewer digits after the point. Halves go away from zero. */
export function roundTo({ units, scale }: Decimal, places: number): Decimal {
  if (scale <= places) return { units, scale };
  const divisor = power(scale - places);
  const whole = (absolute(units) + divisor / 2n) / divisor;
  return { units: units < 0n ? -whole : whole, scale: places };
}
