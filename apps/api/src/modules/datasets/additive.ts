import type { ReadField } from "./profile.js";

/*
 * Whether adding up a column says anything. The price of one piece is an amount of money like any other, but the sum of 5,000 prices is
 * nothing that anybody has paid. The records themselves show it: where one amount times a number gives another amount, the first is
 * for one unit. No kind of business is known here. Without such a third column, only general words in a name can tell.
 */

/** Enough records to tell a rule from a coincidence, and few enough to look at every pair of columns. */
const SAMPLE = 200;
const ENOUGH = 8;
/** So many of them have to follow the rule. A few can be wrong or rounded in another way. */
const SHARE = 0.95;
/** A cent of rounding for each unit is not a different price. */
const TOLERANCE = 0.011;

/** For numbers without a currency, where "units per day" can be added up from day to day. */
const RATED =
  /(?<![\p{L}\p{N}])(?:averages?|avg|mean|rate)(?![\p{L}\p{N}])|(?<!\p{L})(?:ال)?(?:متوسط|معدل)(?!\p{L})/iu;
/** Which of two numbers that are multiplied is the price of one. Only for them, because "total cost" adds up. */
const PRICED =
  /(?<![\p{L}\p{N}])(?:prices?|rates?|costs?|fees?|wages?|per|each|unit)(?![\p{L}\p{N}])|(?<!\p{L})(?:ال)?(?:سعر|[أا]جر|معدل|تكلف[ةه])(?!\p{L})|(?<!\p{L})لكل(?!\p{L})/iu;

/** "Fee per hour", "Unit cost", "سعر الوحدة". Words for one of many, in any trade. */
const FOR_ONE =
  /(?<![\p{L}\p{N}])(?:per|each|unit|average|avg|mean|rate|apiece)(?![\p{L}\p{N}])|(?<!\p{L})(?:ال|لل)?(?:وحده|وحدة|متوسط|معدل)(?!\p{L})|(?<!\p{L})لكل(?!\p{L})/iu;

export interface Unadded {
  /** The column with the whole amount, if the records show one. */
  whole: string | null;
  /** What the price is multiplied by, where there is a whole amount. */
  count?: string;
}

/** The columns whose values are for one unit each, or that somebody has confirmed as values that do not add up. */
export function unaddedFields(fields: readonly ReadField[]): Map<string, Unadded> {
  const found = new Map<string, Unadded>();
  const readable = fields.filter(({ access }) => access === "read");
  const numbersOf = ({ readings }: ReadField, rows: readonly number[]) =>
    rows.map((row) => {
      const reading = readings[row];
      // For a comparison only. No result is ever calculated from these.
      return reading?.state === "amount"
        ? Number(reading.amount.units) / 10 ** reading.amount.scale
        : null;
    });
  const money = readable.filter(({ type }) => type === "money");
  const counts = readable.filter(({ type }) => type === "number");
  const rowCount = fields[0]?.readings.length ?? 0;
  const step = Math.max(1, Math.floor(rowCount / SAMPLE));
  const rows = Array.from({ length: Math.min(rowCount, SAMPLE) }, (_, index) => index * step);
  const values = new Map([...money, ...counts].map((field) => [field, numbersOf(field, rows)]));

  for (const one of money) {
    for (const count of counts) {
      const whole = money.find(
        (other) =>
          other !== one && isProduct(values.get(one), values.get(count), values.get(other)),
      );
      if (whole) found.set(one.name, { whole: whole.name, count: count.name });
    }
    if (!found.has(one.name) && FOR_ONE.test(one.name.replace(/_/g, " "))) {
      found.set(one.name, { whole: null });
    }
  }
  // Without a currency both are numbers, and either could be the price. A name says which, or a fraction: pieces are counted.
  const hasFraction = (field: ReadField) =>
    (values.get(field) ?? []).some((value) => value !== null && !Number.isInteger(value));
  for (const [index, one] of counts.entries()) {
    for (const other of counts.slice(index + 1)) {
      const isPriced = [one, other].map(({ name }) => PRICED.test(name.replace(/_/g, " ")));
      const isFraction = [one, other].map(hasFraction);
      const signs = isPriced[0] === isPriced[1] ? isFraction : isPriced;
      if (signs[0] === signs[1]) continue;
      const whole = [...counts, ...money].find(
        (third) =>
          third !== one &&
          third !== other &&
          isProduct(values.get(one), values.get(other), values.get(third)),
      );
      const [price, count] = signs[0] ? [one, other] : [other, one];
      if (whole) found.set(price.name, { whole: whole.name, count: count.name });
    }
  }
  for (const { name, interpretation } of counts) {
    const adds = interpretation?.type === "number" ? interpretation.adds : undefined;
    // "Values to average, such as grades": the person has said so.
    if (
      adds === false ||
      (adds === undefined && !found.has(name) && RATED.test(name.replace(/_/g, " ")))
    ) {
      found.set(name, found.get(name) ?? { whole: null });
    }
  }
  return found;
}

type Values = readonly (number | null)[] | undefined;

/** Whether `one` times `count` is `whole`. A count of one, or an amount of zero, shows nothing. */
function isProduct(one: Values = [], count: Values = [], whole: Values = []): boolean {
  let seen = 0;
  let wrong = 0;
  for (const [row, amount] of one.entries()) {
    const [times, product] = [count[row], whole[row]];
    if (amount === null || times == null || product == null) continue;
    if (amount === 0 || times === 0 || times === 1) continue;
    seen++;
    if (Math.abs(amount * times - product) > TOLERANCE * Math.max(1, Math.abs(times))) wrong++;
    // Most pairs have nothing to do with each other, and show it at once.
    if (wrong > SAMPLE * (1 - SHARE) || (wrong > 1 && wrong * 2 > seen)) return false;
  }
  return seen >= ENOUGH && wrong <= seen * (1 - SHARE);
}
