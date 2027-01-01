import { LIMITS } from "./dataset.js";
import { compare as compareAmounts, toDecimal, toText, type Decimal } from "./decimal.js";
import type { Filter } from "./plan.js";
import type { DateBucket, ReadField } from "./profile.js";
import { keyOf, type Reading } from "./read.js";

/* Choosing, grouping and ordering records. They are meant by their position, and never copied or changed. */

export type Rows = readonly number[];

export const readingAt = ({ readings }: ReadField, row: number): Reading =>
  readings[row] ?? { state: "missing" };

/** True or false, or null when the record has no value that could decide it. */
export function decider(filter: Filter): (reading: Reading) => boolean | null {
  if (filter.op === "is_missing") return ({ state }) => state === "missing";
  if (filter.op === "is_present") return ({ state }) => state !== "missing";
  const compareTo = (value: string | number | boolean) => {
    const amount = toDecimal(String(value));
    const key = keyOf(String(value));
    return (reading: Reading): number | null => {
      switch (reading.state) {
        case "amount":
          return amount && compareAmounts(reading.amount, amount);
        case "day":
          return reading.day < key ? -1 : reading.day > key ? 1 : 0;
        case "flag":
          return reading.flag === value ? 0 : 1;
        case "text":
          return reading.key === key ? 0 : 1;
        default:
          return null;
      }
    };
  };
  const test = ((): ((reading: Reading) => boolean | null) => {
    if (filter.op === "in") {
      const all = filter.values.map(compareTo);
      return (reading) => {
        const results = all.map((one) => one(reading));
        return results.includes(null) ? null : results.includes(0);
      };
    }
    if (filter.op === "between") {
      const [from, to] = [compareTo(filter.from), compareTo(filter.to)];
      return (reading) => {
        const [low, high] = [from(reading), to(reading)];
        return low === null || high === null ? null : low >= 0 && high <= 0;
      };
    }
    if (filter.op === "contains") {
      const key = keyOf(String(filter.value));
      return (reading) => (reading.state === "text" ? reading.key.includes(key) : null);
    }
    const against = compareTo(filter.value);
    const accepts = {
      equals: (result: number) => result === 0,
      not_equals: (result: number) => result !== 0,
      less_than: (result: number) => result < 0,
      at_most: (result: number) => result <= 0,
      more_than: (result: number) => result > 0,
      at_least: (result: number) => result >= 0,
    }[filter.op];
    return (reading) => {
      const result = against(reading);
      return result === null ? null : accepts(result);
    };
  })();
  const { currency } = filter;
  return (reading) =>
    currency !== undefined && reading.state === "amount" && reading.currency !== currency
      ? false
      : test(reading);
}

/** A category that is asked for but never occurs is more often a misunderstanding than a finding. */
export function isValueUnknown(filter: Filter, { type, readings }: ReadField): boolean {
  if (type !== "category" || (filter.op !== "equals" && filter.op !== "in")) return false;
  const values = filter.op === "in" ? filter.values : [filter.value];
  return values.some((value) => {
    const key = keyOf(String(value));
    return !readings.some((reading) => reading.state === "text" && reading.key === key);
  });
}

export function within(field: ReadField, { from, to }: { from: string; to: string }) {
  return (row: number): boolean => {
    const reading = readingAt(field, row);
    return reading.state === "day" && reading.day >= from && reading.day <= to;
  };
}

type GroupKey = string | boolean | null;

export function groupRows(
  rows: Rows,
  divisions: readonly { field: ReadField; bucket: DateBucket | undefined }[],
): { by: GroupKey[]; rows: Rows }[] {
  // Without a division there is one answer, also when no record is left.
  if (divisions.length === 0) return [{ by: [], rows }];
  const groups = new Map<string, { by: GroupKey[]; sortKeys: Sortable[]; rows: number[] }>();
  for (const row of rows) {
    const parts = divisions.map(({ field, bucket }) => groupKeyOf(field, row, bucket));
    const id = JSON.stringify(parts.map(({ key }) => key));
    const group = groups.get(id) ?? {
      by: parts.map(({ label }) => label),
      sortKeys: parts.map(({ sortKey }) => sortKey),
      rows: [],
    };
    group.rows.push(row);
    groups.set(id, group);
  }
  // Does not depend on the order of the records.
  return [...groups.values()].sort((one, other) => {
    for (const [index, left] of one.sortKeys.entries()) {
      const result = compareLast(left, other.sortKeys[index] ?? null, "asc");
      if (result !== 0) return result;
    }
    return 0;
  });
}

function groupKeyOf(field: ReadField, row: number, bucket: DateBucket | undefined) {
  const reading = readingAt(field, row);
  switch (reading.state) {
    case "amount": {
      const label = toText(reading.amount);
      return { key: label, label, sortKey: reading.amount };
    }
    case "day": {
      const label = bucketOf(reading.day, bucket);
      return { key: label, label, sortKey: label };
    }
    case "flag":
      return { key: reading.flag, label: reading.flag, sortKey: String(reading.flag) };
    case "text": {
      const original = String(field.cells[row]).trim();
      const label =
        original.length > LIMITS.shownLength
          ? `${original.slice(0, LIMITS.shownLength)}…`
          : original;
      return { key: reading.key, label, sortKey: reading.key };
    }
    default:
      return { key: null, label: null, sortKey: null };
  }
}

export function bucketOf(day: string, bucket: DateBucket = "day"): string {
  const [year, month] = [day.slice(0, 4), day.slice(5, 7)];
  switch (bucket) {
    case "day":
      return day;
    case "month":
      return `${year}-${month}`;
    case "quarter":
      return `${year}-Q${Math.ceil(Number(month) / 3)}`;
    case "year":
      return year;
  }
}

export type Sortable = Decimal | string | null;
const collator = new Intl.Collator("en", { numeric: true });

export function sortable(reading: Reading): Sortable {
  switch (reading.state) {
    case "amount":
      return reading.amount;
    case "day":
      return reading.day;
    case "flag":
      return String(reading.flag);
    case "text":
      return reading.key;
    default:
      return null;
  }
}

export const groupValue = (value: GroupKey | undefined): Sortable =>
  value === null || value === undefined
    ? null
    : typeof value === "string"
      ? (toDecimal(value) ?? keyOf(value))
      : String(value);

/** Records and groups without a value come last in both directions. */
export function compareLast(left: Sortable, right: Sortable, direction: "asc" | "desc"): number {
  if (left === null || right === null) return Number(left === null) - Number(right === null);
  const result =
    typeof left === "object" && typeof right === "object"
      ? compareAmounts(left, right)
      : collator.compare(
          typeof left === "string" ? left : toText(left),
          typeof right === "string" ? right : toText(right),
        );
  return direction === "asc" ? result : -result;
}
