import type { Filter, Plan } from "./plan.js";
import type { Evidence, Result, Warning } from "./result.js";

/*
 * Says in words how an answer was calculated. It is made from the evidence of the calculation, and no model takes part.
 * It is for logs, tests and a first interface. An interface in several languages words the evidence itself.
 */

/** What kind of question the plan answers. */
export type Operation = "list" | "total" | "breakdown" | "comparison";

export const operationOf = (plan: Plan): Operation =>
  plan.kind === "records"
    ? "list"
    : plan.compare
      ? "comparison"
      : plan.groupBy.length > 0
        ? "breakdown"
        : "total";

/** Names and values are quoted, because others wrote them. */
const quote = (value: unknown) => JSON.stringify(value);

const FILTERS: Record<Filter["op"], string> = {
  equals: "is",
  not_equals: "is not",
  in: "is one of",
  contains: "contains",
  less_than: "is less than",
  at_most: "is at most",
  more_than: "is more than",
  at_least: "is at least",
  between: "is between",
  is_missing: "has no value",
  is_present: "has a value",
};

function valueOf(filter: Filter): string {
  const currency = "currency" in filter && filter.currency ? ` ${filter.currency}` : "";
  if ("value" in filter) return ` ${quote(filter.value)}${currency}`;
  if ("values" in filter) return ` ${filter.values.map(quote).join(", ")}${currency}`;
  if ("from" in filter) return ` ${quote(filter.from)} and ${quote(filter.to)}${currency}`;
  return "";
}

const METHODS: Record<
  Exclude<Evidence["calculations"][number]["method"], "total_divided_by_total" | "share_of_total">,
  (fields: readonly string[]) => string
> = {
  count_of_records: () => "the number of records",
  count_of_values: ([field]) => `the number of records with a value in ${quote(field)}`,
  sum: ([field]) => `the sum of ${quote(field)}`,
  sum_divided_by_count: ([field]) =>
    `the sum of ${quote(field)}, divided by the number of its values`,
  lowest: ([field]) => `the lowest ${quote(field)}`,
  highest: ([field]) => `the highest ${quote(field)}`,
};

const WARNINGS: Record<Warning["code"], (warning: Warning) => string> = {
  missing_values: ({ count, field }) => `Records without a value in ${quote(field)}: ${count}.`,
  conflicting_values: ({ count, field }) =>
    `Values in ${quote(field)} that could not be read, and were not used: ${count}.`,
  assumed_interpretation: ({ field }) =>
    `The values of ${quote(field)} can be read in more than one way. The usual one was used.`,
  mixed_currency: ({ measure }) => `${quote(measure)} has several currencies, which are not added.`,
  zero_denominator: ({ measure }) =>
    `${quote(measure)} has no value where it would divide by zero.`,
  rounded: ({ measure }) => `${quote(measure)} is rounded.`,
  average_of_percentages: ({ measure }) =>
    `${quote(measure)} is an average of percentages, whatever the size of each record.`,
  sum_of_unit_values: ({ field }) =>
    `Each value of ${quote(field)} is for one unit, so their sum is not a total amount.`,
  sum_over_time: ({ field }) =>
    `Each value of ${quote(field)} is how much there was at one moment, so a sum over several moments is not a total amount.`,
  spellings_merged: ({ field }) =>
    `Values of ${quote(field)} that differ only in case or spaces were taken together.`,
  value_not_found: ({ field }) => `A value that was asked for does not occur in ${quote(field)}.`,
  groups_withheld: ({ measure, count }) =>
    `${quote(measure)} is withheld to protect single records. Groups without it: ${count}.`,
  text_shortened: ({ field }) => `Long texts in ${quote(field)} are shortened.`,
  result_shortened: ({ count }) => `Lines that are not shown: ${count}.`,
  no_records: () => "No record fits.",
};

function ratioOf(plan: Plan, name: string): string {
  const measure = plan.kind === "summary" && plan.measures.find((one) => one.as === name);
  if (!measure || measure.op !== "ratio") throw new Error("the evidence is of another plan");
  const [of, per] = [measure.of, measure.per].map((part) =>
    part.op === "sum" ? METHODS.sum([part.field]) : countOf(part.field),
  );
  return `${of}, divided by ${per}, over the records that have both`;
}
function shareOf(plan: Plan, { measure: name, wholes = [], beyond = [] }: Calculation): string {
  const measure = plan.kind === "summary" && plan.measures.find((one) => one.as === name);
  if (!measure || measure.op !== "share") throw new Error("the evidence is of another plan");
  const { of } = measure;
  const part = of.op === "sum" ? METHODS.sum([of.field]) : countOf(of.field);
  const whole = wholes.map(({ value, unit }) => `${value ?? "no value"}${unit ? ` ${unit}` : ""}`);
  return `${part}, in percent of the same for all of these records${beyond.length > 0 ? `, whatever their ${beyond.map(quote).join(" and ")} is` : ""} (${whole.join(", and before ")})`;
}
type Calculation = Evidence["calculations"][number];
const countOf = (field: string | undefined) =>
  field === undefined ? METHODS.count_of_records([]) : METHODS.count_of_values([field]);

export function explain(plan: Plan, { evidence }: Result): string[] {
  const { rows, calculations, warnings } = evidence;
  const { byFilters, outsidePeriods } = rows.excluded;
  const lines = [
    `${rows.used} of the ${rows.considered} records that you may see were used.`,
    ...plan.where.map(
      (filter) => `Only where ${quote(filter.field)} ${FILTERS[filter.op]}${valueOf(filter)}.`,
    ),
  ];
  if (byFilters > 0) lines.push(`Records that do not fit these conditions: ${byFilters}.`);
  const undecided = evidence.filters.reduce((sum, filter) => sum + filter.undecided, 0);
  if (undecided > 0) {
    lines.push(
      `Of these, a value is missing or unreadable, so that nobody can tell: ${undecided}.`,
    );
  }
  for (const calculation of calculations) {
    const { measure, method, fields } = calculation;
    const how =
      method === "total_divided_by_total"
        ? ratioOf(plan, measure)
        : method === "share_of_total"
          ? shareOf(plan, calculation)
          : METHODS[method](fields);
    lines.push(`${quote(measure)} is ${how}.`);
  }
  if (plan.kind === "summary") {
    if (plan.groupBy.length > 0) {
      const names = plan.groupBy.map(
        ({ field, bucket }) => `${quote(field)}${bucket ? ` (${bucket})` : ""}`,
      );
      lines.push(`Calculated for each ${names.join(" and ")}.`);
    }
    if (plan.compare) {
      const { field, current, previous } = plan.compare;
      lines.push(
        `${current.from} to ${current.to} is compared with ${previous.from} to ${previous.to}, by ${quote(field)}.`,
      );
    }
    if (outsidePeriods > 0) lines.push(`Records in neither period: ${outsidePeriods}.`);
  }
  return [...lines, ...warnings.map((warning) => WARNINGS[warning.code](warning))];
}
