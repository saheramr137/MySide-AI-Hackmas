import type { AuthorizedData, AuthorizedField } from "./access.js";
import { unaddedFields, type Unadded } from "./additive.js";
import { levelFields, regularPeriod, type Level } from "./levels.js";
import { isPresent, readColumn, type Ambiguity, type Column, type FieldType } from "./read.js";

/*
 * What may be told about a dataset, to a person or to a model: only what `authorize` left in it. Names and the
 * values of categories were written by others, so they are data to choose from and never instructions.
 */

export type FilterOp =
  | "equals"
  | "not_equals"
  | "in"
  | "contains"
  | "less_than"
  | "at_most"
  | "more_than"
  | "at_least"
  | "between"
  | "is_missing"
  | "is_present";
export type AggregateOp = "count" | "sum" | "avg" | "min" | "max";
export type DateBucket = "day" | "month" | "quarter" | "year";

/** What can be done with a field. It follows from its type and from the person's access, and from nothing else. */
export interface Capabilities {
  /** Its values can be listed, and records can be sorted by them. */
  list: boolean;
  filter: readonly FilterOp[];
  group: boolean;
  /** For dates, which can be grouped by one of these. */
  buckets: readonly DateBucket[];
  measure: readonly AggregateOp[];
}

export interface FieldProfile {
  name: string;
  type: FieldType;
  can: Capabilities;
  ambiguities: readonly Ambiguity[];
  /** Only totals over enough records, with the field that they can be divided by. */
  totalsOnly?: { by: string | null };
  /** Left out where only totals are allowed, because they say something about single records. */
  present?: number;
  missing?: number;
  /** Values that do not fit the type. They are listed, but never calculated with. */
  conflicts?: number;
  /** "$" stands for itself until somebody confirms which currency it is. Null is an amount without a currency. */
  currencies?: readonly (string | null)[];
  range?: { from: string; to: string };
  /** Set if a sum of its values says nothing, because each is for one unit. */
  unadded?: Unadded;
  /** Set if its values say how much there was at one moment, so that a sum over several of them says nothing. */
  level?: Level;
  /**
   * Set if each thing has one value in every period, and nothing shows whether they are what came in, which adds up, or how much there
   * was, which does not. Only somebody who understands the name can tell.
   */
  repeats?: Level;
  /** The different values of a category. */
  values?: readonly string[];
}

export interface DatasetProfile {
  profileVersion: 1;
  dataset: { id: string; version: number };
  rowCount: number;
  fields: readonly FieldProfile[];
}

/** A field with its values as they were read. It stays inside this folder. */
export interface ReadField extends AuthorizedField, Column {
  unadded?: Unadded | undefined;
  level?: Level | undefined;
  repeats?: Level | undefined;
}

export function readFields({ fields }: AuthorizedData): ReadField[] {
  const read: ReadField[] = fields.map((field) => ({
    ...field,
    ...readColumn(field.name, field.cells, field.interpretation),
  }));
  const [unadded, levels] = [unaddedFields(read), levelFields(read)];
  const isAmount = ({ name, type, access }: ReadField) =>
    access === "read" &&
    (type === "money" || type === "number") &&
    !unadded.has(name) &&
    !levels.has(name);
  const period = read.some(isAmount) ? regularPeriod(read) : null;
  return read.map((field) => ({
    ...field,
    unadded: unadded.get(field.name),
    level: levels.get(field.name),
    ...(period && isAmount(field) && { repeats: period }),
  }));
}

export function describe(data: AuthorizedData, fields: readonly ReadField[]): DatasetProfile {
  return {
    profileVersion: 1,
    dataset: { id: data.id, version: data.version },
    rowCount: data.rowCount,
    fields: fields.map(describeField),
  };
}

function describeField(field: ReadField): FieldProfile {
  const { name, type, access, ambiguities, readings, cells, unadded, level, repeats } = field;
  const about = { name, type, can: capabilitiesOf(field) };
  if (access !== "read") return { ...about, ambiguities: [], totalsOnly: { by: access.totalsBy } };

  const count = (state: string) => readings.filter((reading) => reading.state === state).length;
  const range = rangeOf(field);
  return {
    ...about,
    ambiguities,
    present: readings.filter(isPresent).length,
    missing: count("missing"),
    conflicts: count("invalid"),
    ...(type === "money" && { currencies: currenciesOf(field) }),
    ...(range && { range }),
    ...(unadded && { unadded }),
    ...(level && { level }),
    ...(repeats && { repeats }),
    ...(type === "category" && {
      values: [
        ...new Map(
          readings.flatMap((reading, index) =>
            reading.state === "text" ? [[reading.key, String(cells[index])] as const] : [],
          ),
        ).values(),
      ].sort(),
    }),
  };
}

/** The first and the last day. */
export function rangeOf({ readings }: Column): { from: string; to: string } | undefined {
  const days = readings.flatMap((reading) => (reading.state === "day" ? [reading.day] : [])).sort();
  const [from, to] = [days[0], days.at(-1)];
  return from && to ? { from, to } : undefined;
}

export const currenciesOf = ({ readings }: Column): (string | null)[] => [
  ...new Set(readings.flatMap((reading) => (reading.state === "amount" ? [reading.currency] : []))),
];

const PRESENCE = ["is_missing", "is_present"] as const;
const EQUALITY = ["equals", "not_equals", "in"] as const;
const ORDER = ["less_than", "at_most", "more_than", "at_least", "between"] as const;
const BUCKETS = ["day", "month", "quarter", "year"] as const;

const BY_TYPE: Record<FieldType, Omit<Capabilities, "list">> = {
  number: {
    filter: [...EQUALITY, ...ORDER, ...PRESENCE],
    group: true,
    buckets: [],
    measure: ["count", "sum", "avg", "min", "max"],
  },
  money: {
    filter: [...EQUALITY, ...ORDER, ...PRESENCE],
    group: false,
    buckets: [],
    measure: ["count", "sum", "avg", "min", "max"],
  },
  // Percentages of different wholes cannot be added.
  percent: {
    filter: [...EQUALITY, ...ORDER, ...PRESENCE],
    group: false,
    buckets: [],
    measure: ["count", "avg", "min", "max"],
  },
  date: {
    filter: [...EQUALITY, ...ORDER, ...PRESENCE],
    group: true,
    buckets: BUCKETS,
    measure: ["count", "min", "max"],
  },
  boolean: { filter: ["equals", ...PRESENCE], group: true, buckets: [], measure: ["count"] },
  category: {
    filter: [...EQUALITY, "contains", ...PRESENCE],
    group: true,
    buckets: [],
    measure: ["count"],
  },
  text: {
    filter: [...EQUALITY, "contains", ...PRESENCE],
    group: true,
    buckets: [],
    measure: ["count"],
  },
};

export function capabilitiesOf({ type, access, ambiguities }: ReadField): Capabilities {
  const isOpen = (kind: Ambiguity["kind"]) =>
    ambiguities.some((one) => one.kind === kind && one.assumed === null);
  // Adding up numbers that may be names, such as those of invoices, has to wait for someone to confirm them.
  const isQuantity = !isOpen("quantity_or_identifier");
  const can = {
    ...BY_TYPE[type],
    measure: BY_TYPE[type].measure.filter((op) => isQuantity || (op !== "sum" && op !== "avg")),
  };
  if (access !== "read") {
    // The lowest and the highest value belong to one record.
    const measure = can.measure.filter(
      (op) => op === "count" || (op !== "min" && op !== "max" && !isOpen("currency_symbol")),
    );
    return { list: false, filter: [], group: false, buckets: [], measure };
  }
  // An amount without a known currency cannot be compared or added, like a day that could be two.
  if (isOpen("date_order") || isOpen("currency_symbol")) {
    return { list: true, filter: PRESENCE, group: false, buckets: [], measure: ["count"] };
  }
  return { ...can, list: true };
}
