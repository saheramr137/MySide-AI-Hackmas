import { DatasetError } from "./dataset.js";
import { daysLater, periodsBeside, wholePeriod, type Span } from "./calendar.js";
import type { Filter, Plan } from "./plan.js";
import type { DatasetProfile } from "./profile.js";
import type { Result } from "./result.js";

/*
 * "The second one", "those two" and "the month before that" are about an answer that only the person sees. The model says "line-2",
 * and the code looks up which one that is. So nobody has to tell the model what the lines are, or how many there are.
 */

const LINE = /^lines?(?:-(\d{1,3}))?$/;
export const isPointer = (value: unknown): value is string =>
  typeof value === "string" && LINE.test(value);

/** What somebody points at that is not there. */
export class NoSuchLine extends Error {
  constructor(readonly line: number) {
    super("There is no such line");
  }
}

type Draft = { field: string; op: string; value?: unknown; values?: unknown } & object;
type Cell = string | number | boolean | null;

/** What stands in this field on each line of the answer. */
function cellsOf(field: string, plan: Plan, result: Result): Cell[] {
  if (result.kind === "records") {
    const index = result.columns.indexOf(field);
    return index < 0 ? [] : result.rows.map((row) => row[index] ?? null);
  }
  const index = plan.kind === "summary" ? plan.groupBy.findIndex((one) => one.field === field) : -1;
  return index < 0 ? [] : result.groups.map(({ by }) => by[index] ?? null);
}

/** Puts what stands on the lines into a condition that points at them. Anything else stays as it is. */
export function pointedAt(
  filter: Draft,
  profile: DatasetProfile,
  shown: { plan: Plan; result: Result } | null,
): Draft[] {
  const given = Array.isArray(filter.values) ? (filter.values as unknown[]) : [filter.value];
  if (!given.some(isPointer)) return [filter];
  const cells = shown ? cellsOf(filter.field, shown.plan, shown.result) : [];
  const found = given.flatMap((one): Cell[] => {
    if (!isPointer(one)) return [one as Cell];
    const number = LINE.exec(one)?.[1];
    if (number === undefined) {
      if (cells.length === 0) throw new NoSuchLine(1);
      return cells;
    }
    const cell = cells[Number(number) - 1];
    if (cell === undefined) throw new NoSuchLine(Number(number));
    return [cell];
  });
  const { field, op } = filter;
  const type = profile.fields.find(({ name }) => name === field)?.type;
  // An amount is not what somebody means by a line, and a cell with one has a currency in it.
  if (type === "money" || type === "percent") throw notPossible(field);
  const isWithout = op === "not_equals";
  if (found.includes(null)) {
    // The line of the records without a value. Together with others, no single condition can say it.
    if (found.length > 1 && !isWithout) throw notPossible(field);
    const others = found.filter((cell) => cell !== null);
    return [
      { field, op: isWithout ? "is_present" : "is_missing" },
      ...others.map((value) => ({ field, op, value })),
    ];
  }
  if (type === "date") {
    const spans = found.map((cell) => spanOf(String(cell)));
    const span = joined(spans);
    if (!span || isWithout) throw notPossible(field);
    return [{ field, op: "between", ...span }];
  }
  const values = found.map((cell) =>
    type === "boolean" && typeof cell === "string" ? cell === "true" : cell,
  );
  if (isWithout) return values.map((value) => ({ field, op, value }));
  return values.length === 1
    ? [{ field, op: "equals", value: values[0] }]
    : [{ field, op: "in", values }];
}

const notPossible = (field: string) =>
  new DatasetError("not_supported", "These lines cannot be one condition.", field);
const spanOf = (text: string): Span => wholePeriod(text) ?? { from: text, to: text };

/** One period if these follow each other, or null. */
function joined(spans: readonly Span[]): Span | null {
  const sorted = spans.toSorted((one, other) => (one.from < other.from ? -1 : 1));
  const [first] = sorted;
  const last = sorted.at(-1);
  if (!first || !last) return null;
  const follows = sorted.every(
    (span, index) => index === 0 || daysLater(sorted[index - 1]?.to ?? "", 1) === span.from,
  );
  return follows ? { from: first.from, to: last.to } : null;
}

/** The days that an answer is about, with the periods beside them. Null if it is about all days, or has several conditions on days. */
export function shownPeriod(plan: Plan, profile: DatasetProfile) {
  const isDate = (name: string) =>
    profile.fields.some((field) => field.name === name && field.type === "date");
  const spans = plan.where.flatMap((filter: Filter) => {
    if (!isDate(filter.field)) return [];
    if (filter.op === "between") {
      return [{ field: filter.field, from: String(filter.from), to: String(filter.to) }];
    }
    if (filter.op === "equals") {
      return [{ field: filter.field, from: String(filter.value), to: String(filter.value) }];
    }
    return [];
  });
  const compared = plan.kind === "summary" && plan.compare;
  const [only, ...others] = [
    ...spans,
    ...(compared ? [{ field: compared.field, ...compared.current }] : []),
  ];
  if (!only || others.length > 0) return null;
  const { field, from, to } = only;
  return { field, from, to, ...periodsBeside({ from, to }) };
}
