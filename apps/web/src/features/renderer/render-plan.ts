import { z } from "zod";
import type { Messages } from "@/i18n/en";
import type { DataRecord, Dataset, FieldValue } from "./dataset";
import { isComponentName, type ComponentName } from "./registry";

/**
 * The renderer's own input: which component, which fields, what order. It is internal to the web app.
 * `adapters/assessed-view.ts` maps ViewSpec to it. Visibility rules and batches never appear here: the
 * server applies them before the data arrives.
 */
const RenderPlanSchema = z.strictObject({
  component: z.string(),
  fields: z.array(z.string()).refine((keys) => new Set(keys).size === keys.length),
  sort: z.strictObject({ field: z.string(), direction: z.enum(["asc", "desc"]) }).optional(),
});

export type RenderPlan = z.infer<typeof RenderPlanSchema> & { component: ComponentName };

export type PlanProblem = "malformed" | "unknown-component" | "unknown-field";

export interface ResolvedPlan {
  /** Always safe to render. When there is a problem, this is the default plan. */
  plan: RenderPlan;
  problem: PlanProblem | null;
}

/** Every record and field in a table, in the source order. Valid for any dataset. */
export function defaultPlan(dataset: Dataset): RenderPlan {
  return { component: "table", fields: dataset.fields.map((field) => field.key) };
}

/** Treats a plan as untrusted input and never throws. */
export function resolvePlan(input: unknown, dataset: Dataset): ResolvedPlan {
  const reject = (problem: PlanProblem) => ({ plan: defaultPlan(dataset), problem });

  const parsed = RenderPlanSchema.safeParse(input);
  if (!parsed.success) return reject("malformed");

  const { component, fields, sort } = parsed.data;
  if (!isComponentName(component)) return reject("unknown-component");

  const find = (key: string) => dataset.fields.find((field) => field.key === key);
  if (!fields.every(find) || (sort && !find(sort.field)?.sortLabels)) {
    return reject("unknown-field");
  }
  return { plan: { ...parsed.data, component }, problem: null };
}

/** Returns records in display order without changing the dataset. Ties keep their source order. */
export function arrangeRecords(dataset: Dataset, { sort }: RenderPlan): readonly DataRecord[] {
  if (!sort) return dataset.records;
  const sign = sort.direction === "asc" ? 1 : -1;
  return dataset.records.toSorted((a, b) => {
    const [left, right] = [a.values[sort.field], b.values[sort.field]];
    // Records without a value go last in either direction.
    if (!left || !right) return Number(!left) - Number(!right);
    return sign * compareValues(left, right);
  });
}

function compareValues(left: FieldValue, right: FieldValue): number {
  if (left.kind === "text" && right.kind === "text") return left.text.localeCompare(right.text);
  return sortKey(left) - sortKey(right);
}

function sortKey(value: FieldValue): number {
  switch (value.kind) {
    case "text":
      return 0;
    case "status":
      return value.rank;
    case "time":
      return Number(value.value.replace(":", ""));
    case "progress":
      return value.total - value.done;
    case "slots":
      return value.capacity - value.groups.reduce((sum, group) => sum + group.count, 0);
  }
}

/** The plan in plain words, e.g. "cards, urgent first". */
export function describePlan(
  { component, sort }: RenderPlan,
  dataset: Dataset,
  { view: t }: Messages,
): string {
  const shape = t.components[component];
  const field = dataset.fields.find(({ key }) => key === sort?.field);
  return sort && field?.sortLabels
    ? t.sorted(shape, field.sortLabels[sort.direction])
    : t.originalOrder(shape);
}
