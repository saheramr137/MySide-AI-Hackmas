import { z } from "zod";
import { DatasetError, LIMITS } from "./dataset.js";
import { toDecimal } from "./decimal.js";
import type { DatasetProfile, FieldProfile } from "./profile.js";
import { isDay } from "./read.js";

/*
 * What a question asks of a dataset, as closed data. There is deliberately no place for an expression, a formula,
 * SQL or code. A plan is checked against the profile that this person gets, so it can only name what they may use.
 */

export const PLAN_LIMITS = {
  fields: 20,
  filters: 10,
  groups: 2,
  measures: 8,
  sorts: 2,
  values: 50,
  rows: 200,
} as const;

const Field = z.string().min(1).max(LIMITS.nameLength);
/** Amounts can be texts, so that every digit is kept. Days are written "2026-01-31". */
const Value = z.union([z.string().max(200), z.number(), z.boolean()]);
/** Needed when a field has several currencies. */
const Currency = z.string().min(1).max(3).optional();
const Day = z.string().refine(isDay, "must be a day such as 2026-01-31");

const FilterSchema = z.discriminatedUnion("op", [
  z.strictObject({
    field: Field,
    op: z.enum([
      "equals",
      "not_equals",
      "contains",
      "less_than",
      "at_most",
      "more_than",
      "at_least",
    ]),
    value: Value,
    currency: Currency,
  }),
  z.strictObject({
    field: Field,
    op: z.literal("in"),
    values: z.array(Value).min(1).max(PLAN_LIMITS.values),
    currency: Currency,
  }),
  /** Includes both ends. */
  z.strictObject({
    field: Field,
    op: z.literal("between"),
    from: Value,
    to: Value,
    currency: Currency,
  }),
  z.strictObject({ field: Field, op: z.literal("is_missing") }),
  z.strictObject({ field: Field, op: z.literal("is_present") }),
]);
export type Filter = z.infer<typeof FilterSchema>;

/** Without a field, "count" counts records. */
const CountSchema = z.strictObject({ op: z.literal("count"), field: Field.optional() });
const SumSchema = z.strictObject({ op: z.literal("sum"), field: Field });
const PartSchema = z.discriminatedUnion("op", [CountSchema, SumSchema]);
const as = z.string().regex(/^[a-z][a-z0-9_]{0,30}$/);

const MeasureSchema = z.discriminatedUnion("op", [
  CountSchema.extend({ as }),
  SumSchema.extend({ as }),
  z.strictObject({ as, op: z.enum(["avg", "min", "max"]), field: Field }),
  /** One total divided by another, over the records that have both. */
  z.strictObject({ as, op: z.literal("ratio"), of: PartSchema, per: PartSchema }),
  /**
   * What part of the whole each line is, in percent. The whole is the same total of every record that the conditions leave, whatever the limit
   * is. `beyond` names fields whose conditions narrow only the part: Home, of everything that was spent in December.
   */
  z.strictObject({
    as,
    op: z.literal("share"),
    of: PartSchema,
    beyond: z.array(Field).min(1).max(PLAN_LIMITS.filters).optional(),
  }),
]);
export type Measure = z.infer<typeof MeasureSchema>;

const PeriodSchema = z
  .strictObject({ from: Day, to: Day })
  .refine(({ from, to }) => from <= to, "a period cannot end before it starts");
export type Period = z.infer<typeof PeriodSchema>;

const direction = z.enum(["asc", "desc"]);
const common = {
  dataset: z.strictObject({ id: z.string().min(1).max(200), version: z.int().min(0) }),
  /** All of them must hold. */
  where: z.array(FilterSchema).max(PLAN_LIMITS.filters).default([]),
  limit: z.int().min(1).max(PLAN_LIMITS.rows).default(50),
};
const isUnique = (values: readonly string[]) => new Set(values).size === values.length;

export const PlanSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("records"),
    ...common,
    select: z.array(Field).min(1).max(PLAN_LIMITS.fields).refine(isUnique, "fields cannot repeat"),
    sort: z
      .array(z.strictObject({ field: Field, direction }))
      .max(PLAN_LIMITS.sorts)
      .default([]),
  }),
  z.strictObject({
    kind: z.literal("summary"),
    ...common,
    groupBy: z
      .array(
        z.strictObject({
          field: Field,
          bucket: z.enum(["day", "month", "quarter", "year"]).optional(),
        }),
      )
      .max(PLAN_LIMITS.groups)
      .refine((groups) => isUnique(groups.map(({ field }) => field)), "groups cannot repeat")
      .default([]),
    measures: z
      .array(MeasureSchema)
      .min(1)
      .max(PLAN_LIMITS.measures)
      .refine((measures) => isUnique(measures.map((one) => one.as)), "names cannot repeat"),
    /** Calculates everything for two periods, and the change from `previous` to `current`. */
    compare: z
      .strictObject({ field: Field, current: PeriodSchema, previous: PeriodSchema })
      .refine(
        ({ current, previous }) => current.to < previous.from || previous.to < current.from,
        "periods cannot overlap",
      )
      .optional(),
    sort: z
      .array(
        z.union([
          z.strictObject({ field: Field, direction }),
          z.strictObject({
            measure: as,
            direction,
            /** Only with `compare`. Otherwise by the current period. */
            of: z.enum(["current", "previous", "change"]).optional(),
          }),
        ]),
      )
      .max(PLAN_LIMITS.sorts)
      .default([]),
  }),
]);
export type Plan = z.infer<typeof PlanSchema>;
export type SummaryPlan = Extract<Plan, { kind: "summary" }>;
export type RecordsPlan = Extract<Plan, { kind: "records" }>;

const refuse = (...reason: ConstructorParameters<typeof DatasetError>) =>
  new DatasetError(...reason);

/** The fields that a measure calculates with. */
export const fieldsOf = (measure: Measure): string[] =>
  partsOf(measure).flatMap(({ field }) => (field === undefined ? [] : [field]));

/** What a measure takes from the records, before it divides anything. */
const partsOf = (
  measure: Measure,
): { op: "count" | "sum" | "avg" | "min" | "max"; field?: string | undefined }[] =>
  measure.op === "ratio"
    ? [measure.of, measure.per]
    : measure.op === "share"
      ? [measure.of]
      : [measure];

/** An amount divided by itself is one for every line, and never what somebody wants to know. */
export const isSelfDivision = (measure: Measure): boolean =>
  measure.op === "ratio" &&
  measure.of.op === measure.per.op &&
  measure.of.field === measure.per.field;

/** Validates untrusted input and everything it wants to do. Throws a `DatasetError` that says what is wrong. */
export function checkPlan(input: unknown, profile: DatasetProfile): Plan {
  const { data: plan, error } = PlanSchema.safeParse(input);
  if (!plan) {
    const parts = error.issues.slice(0, 4).map(({ path, code }) => {
      const place = path.filter((part) => typeof part !== "symbol").join(".") || "plan";
      return `${place}: ${code === "unrecognized_keys" ? "has something that does not belong there" : "is missing or has another form"}`;
    });
    throw refuse("invalid_plan", z.prettifyError(error), null, parts);
  }
  if (plan.dataset.id !== profile.dataset.id) {
    throw refuse("invalid_plan", "The plan is for another dataset.");
  }
  if (plan.dataset.version !== profile.dataset.version) {
    throw refuse("stale_version", "The dataset has changed since this plan was made.");
  }
  const find = (name: string): FieldProfile => {
    const field = profile.fields.find((one) => one.name === name);
    if (!field) throw refuse("unknown_field", `There is no field ${JSON.stringify(name)}.`);
    return field;
  };
  const demand = (isPossible: boolean, field: FieldProfile, what: string) => {
    if (isPossible) return;
    const { name, type, totalsOnly, ambiguities } = field;
    const quoted = JSON.stringify(name);
    if (totalsOnly) {
      throw refuse(
        "totals_only",
        `Only counts, sums and averages over enough records are available for ${quoted}.`,
      );
    }
    const open = ambiguities.find(({ assumed }) => assumed === null);
    if (open?.kind === "currency_symbol") {
      throw refuse(
        "interpretation_needed",
        `The amounts of ${quoted} have a symbol that several currencies use. Someone has to confirm which one is meant, by its code of three letters, before it can be used for ${what}.`,
        name,
      );
    }
    if (open) {
      throw refuse(
        "interpretation_needed",
        `${quoted} can be read as ${open.options.join(" or ")}. Someone has to confirm which, before it can be used for ${what}.`,
        name,
      );
    }
    throw refuse(
      "not_supported",
      `${quoted} is a ${type} field and cannot be used for ${what}.`,
      name,
    );
  };

  plan.where.forEach((filter) => checkFilter(filter, find(filter.field), demand));

  if (plan.kind === "records") {
    for (const name of plan.select) demand(find(name).can.list, find(name), "a list");
    for (const { field: name } of plan.sort) {
      const field = find(name);
      demand(field.can.list && !isValueUnclear(field), field, "sorting");
      demandOneCurrency(field, "sorting");
    }
    return plan;
  }

  for (const { field: name, bucket } of plan.groupBy) {
    const field = find(name);
    demand(field.can.group, field, "groups");
    if (bucket) demand(field.can.buckets.includes(bucket), field, `groups by ${bucket}`);
  }
  for (const measure of plan.measures) {
    for (const { op, field: name } of partsOf(measure)) {
      if (name === undefined) continue;
      demand(find(name).can.measure.includes(op), find(name), op);
    }
    checkWhole(measure, plan);
  }
  if (plan.compare) {
    const field = find(plan.compare.field);
    demand(field.can.buckets.length > 0, field, "periods");
    const { current, previous } = plan.compare;
    const days = [current.from, current.to, previous.from, previous.to];
    if (plan.where.some((filter) => filter.field === field.name && cutsOff(filter, days))) {
      throw refuse(
        "invalid_plan",
        `A filter on ${JSON.stringify(field.name)} removes days of the two periods in "compare", which already say what days count. Leave that filter out, or leave "compare" out if only one period is wanted.`,
      );
    }
  }
  checkTotalsOnly(plan, find);
  plan.measures.forEach((measure) => checkUnit(measure, find));
  for (const sort of plan.sort) {
    if ("field" in sort) {
      if (!plan.groupBy.some(({ field }) => field === sort.field)) {
        throw refuse("invalid_plan", "Groups can be sorted only by what they are grouped by.");
      }
      continue;
    }
    if (!plan.measures.some((measure) => measure.as === sort.measure)) {
      throw refuse("invalid_plan", `There is no measure "${sort.measure}" to sort by.`);
    }
    if (sort.of && !plan.compare) {
      throw refuse("invalid_plan", `Sorting by "${sort.of}" needs two periods to compare.`);
    }
  }
  return plan;
}

/** A part needs a whole that is larger than it can be itself. */
function checkWhole(measure: Measure, { where, groupBy }: SummaryPlan): void {
  if (isSelfDivision(measure)) {
    throw refuse(
      "invalid_plan",
      `"${measure.as}" divides an amount by itself. What part of the whole something is, is op "share".`,
    );
  }
  if (measure.op !== "share") return;
  const { beyond = [] } = measure;
  if (beyond.some((name) => !where.some(({ field }) => field === name))) {
    throw refuse("invalid_plan", `"beyond" of "${measure.as}" names a field without a condition.`);
  }
  if (groupBy.length === 0 && beyond.length === 0) {
    throw refuse(
      "invalid_plan",
      `"${measure.as}" is a part of everything, so it needs "groupBy", or in "beyond" the field whose condition says which part is meant.`,
    );
  }
}

/** "Leads for each EGP" has no unit that an answer can name. It is refused for all groups, whichever have amounts. */
function checkUnit(measure: Measure, find: (name: string) => FieldProfile): void {
  if (measure.op !== "ratio") return;
  const isMoney = (part: { op: string; field?: string | undefined }) =>
    part.op === "sum" && part.field !== undefined && find(part.field).type === "money";
  const { of, per } = measure;
  if (isMoney(per) && !isMoney(of) && find(per.field ?? "").currencies?.some(Boolean)) {
    throw refuse(
      "not_supported",
      `"${measure.as}" divides by money, and a number of things for each unit of a currency is not supported. If the person asks what each thing costs, divide the money by the things. Otherwise decline with "not_supported", and do not answer the opposite question.`,
    );
  }
}

/** Whether a filter on a date refuses the first or last day of a period. Then a period would look empty or smaller. */
function cutsOff(filter: Filter, days: readonly string[]): boolean {
  return days.some((day) => {
    switch (filter.op) {
      case "less_than":
        return day >= String(filter.value);
      case "at_most":
        return day > String(filter.value);
      case "more_than":
        return day <= String(filter.value);
      case "at_least":
        return day < String(filter.value);
      case "between":
        return day < String(filter.from) || day > String(filter.to);
      case "equals":
        return day !== filter.value;
      case "in":
        return !filter.values.includes(day);
      case "is_missing":
        return true;
      default:
        return false;
    }
  });
}

/** A day or an amount that could be several cannot be put in order. */
const isValueUnclear = ({ ambiguities }: FieldProfile) =>
  ambiguities.some(
    ({ kind, assumed }) =>
      assumed === null && (kind === "date_order" || kind === "currency_symbol"),
  );

function demandOneCurrency({ name, currencies = [] }: FieldProfile, what: string): void {
  if (currencies.length > 1) {
    throw refuse(
      "mixed_currency",
      `${JSON.stringify(name)} has amounts in several currencies, which cannot be compared. Name one "currency" in a filter, or leave out ${what}.`,
    );
  }
}

function checkFilter(
  filter: Filter,
  field: FieldProfile,
  demand: (isPossible: boolean, field: FieldProfile, what: string) => void,
): void {
  demand(field.can.filter.includes(filter.op), field, `the filter "${filter.op}"`);
  if (filter.op === "is_missing" || filter.op === "is_present") return;
  const quoted = JSON.stringify(field.name);
  if (filter.currency !== undefined) {
    if (field.type !== "money") {
      throw refuse("invalid_plan", `${quoted} has no currency.`);
    }
    if (!field.currencies?.includes(filter.currency)) {
      throw refuse("invalid_plan", `${quoted} has no amounts in ${filter.currency}.`);
    }
  } else {
    demandOneCurrency(field, "this filter");
  }
  const values =
    filter.op === "in"
      ? filter.values
      : filter.op === "between"
        ? [filter.from, filter.to]
        : [filter.value];
  for (const value of values) {
    const fits = {
      number: () => typeof value !== "boolean" && toDecimal(String(value)) !== null,
      date: () => typeof value === "string" && isDay(value),
      boolean: () => typeof value === "boolean",
      text: () => typeof value === "string" && value.trim() !== "",
    };
    const { type } = field;
    const [isFit, wanted] =
      type === "date"
        ? [fits.date(), "a day such as 2026-01-31"]
        : type === "boolean"
          ? [fits.boolean(), "true or false"]
          : type === "category" || type === "text"
            ? [fits.text(), "a text"]
            : [fits.number(), "a number"];
    if (!isFit) throw refuse("invalid_plan", `A filter on ${quoted} needs ${wanted}.`);
  }
}

/**
 * Where only totals are allowed, one difference between two answers could give away a single value. So there is one
 * fixed division of all records, and nothing that would select, split or combine them in another way.
 */
function checkTotalsOnly(plan: SummaryPlan, find: (name: string) => FieldProfile): void {
  for (const measure of plan.measures) {
    for (const field of fieldsOf(measure).map(find)) {
      if (!field.totalsOnly) continue;
      const { by } = field.totalsOnly;
      const isDivided = plan.groupBy.length > 0;
      const isAllowedDivision =
        plan.groupBy.length === 1 && plan.groupBy[0]?.field === by && !plan.groupBy[0].bucket;
      if (
        measure.op === "ratio" ||
        measure.op === "share" ||
        plan.where.length > 0 ||
        plan.compare ||
        (isDivided && !isAllowedDivision)
      ) {
        const name = JSON.stringify(field.name);
        throw refuse(
          "totals_only",
          `Totals of ${name} are available for all records${by === null ? "" : ` or for each ${JSON.stringify(by)}`}, without filters, periods, ratios or other groups.`,
        );
      }
    }
  }
}
