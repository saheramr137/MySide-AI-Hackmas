import { z } from "zod";
import type { Person } from "./access.js";
import { DatasetError, LIMITS } from "./dataset.js";
import { DISPLAYS, displaysFor, type Display } from "./display.js";
import { examine, type Access } from "./engine.js";
import { PlanSchema, type Plan } from "./plan.js";
import type { DatasetProfile } from "./profile.js";
import type { Result } from "./result.js";

/*
 * "Keep this view": a checked plan that one person can open again, without a model. It holds no result and no
 * permission. Each time, access is decided anew and the figures are calculated from what is there now.
 */

/** How it looks. It can be changed freely, because nothing in it takes part in access or in a calculation. */
export const PresentationSchema = z.strictObject({
  title: z
    .string()
    .trim()
    .min(1)
    .max(100)
    // Invisible letters and those that turn the direction of a text.
    .refine((text) => !/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(text), "not a title"),
  /** `auto` is the best one for the answer of that day. */
  display: z.enum(["auto", ...DISPLAYS]),
});
export type Presentation = z.infer<typeof PresentationSchema>;

/** What a column meant when the view was kept. */
const MeaningSchema = z.strictObject({
  name: z.string().min(1).max(LIMITS.nameLength),
  type: z.enum(["number", "money", "percent", "date", "boolean", "text"]),
  /** What a person had confirmed, and what was assumed, in a fixed form. */
  reading: z.string(),
  /** Null if the person may not know them. */
  currencies: z.array(z.string().nullable()).nullable(),
});
type Meaning = z.infer<typeof MeaningSchema>;

/** For the server's store only. The plan can hold names of clients and the like that the person asked about. */
export const SavedViewSchema = z.strictObject({
  viewVersion: z.literal(1),
  owner: z.strictObject({ tenantId: z.string().min(1), userId: z.string().min(1) }),
  /** With the dataset, and the version that was seen when it was kept. */
  plan: PlanSchema,
  fields: z.array(MeaningSchema),
  presentation: PresentationSchema,
});
export type SavedView = z.infer<typeof SavedViewSchema>;

export type OpenedView =
  | {
      status: "ready";
      /** For the version of today. */
      plan: Plan;
      result: Result;
      display: Display;
      displays: readonly Display[];
      notices: readonly Notice[];
    }
  /** Never says whether it was deleted, is somebody else's or may not be seen any more. */
  | { status: "not_available" }
  /** These columns are gone, or this person may not use them like this any more. Which of both is not said. */
  | { status: "fields_not_available"; fields: readonly string[] }
  /** The same plan would answer another question today. Nothing was calculated. */
  | { status: "changed"; fields: readonly { name: string; change: Change }[] }
  /** The data is older than what the view was made with, for example from a backup. */
  | { status: "older_data" };

export type Change = "type" | "reading" | "currency";
export type Notice =
  /** It names days, so "this month" stays the month in which it was asked. */
  | "fixed_days"
  /** Today's answer cannot be shown in the way that the person prefers. */
  | "other_display";

/**
 * Makes a view from the plan of an answer. The plan has to come from the server's own conversation or suggestions, never
 * from a browser. Throws a `DatasetError` if this person cannot get the answer now.
 */
export function keepView(
  access: Access,
  input: { plan: unknown; presentation: unknown },
): SavedView {
  const { profile, run } = examine(access);
  const result = run(input.plan);
  const plan = PlanSchema.parse(input.plan);
  const { data: presentation } = PresentationSchema.safeParse(input.presentation);
  const isPossible =
    presentation?.display === "auto" ||
    displaysFor(plan, result).some((one) => one === presentation?.display);
  if (!presentation || !isPossible) {
    throw new DatasetError("not_supported", "This answer cannot be kept like this.");
  }
  const { tenantId, userId } = access.person;
  return {
    viewVersion: 1,
    owner: { tenantId, userId },
    plan,
    fields: result.evidence.fields.map(({ name }) => meaningOf(name, profile, access)),
    presentation,
  };
}

/** `stored` is not trusted either: it may be from an earlier version of this code. */
export function openView(access: Access, stored: unknown): OpenedView {
  const { data: view } = SavedViewSchema.safeParse(stored);
  if (!view || !isOwner(view, access.person) || view.plan.dataset.id !== access.dataset.id) {
    return { status: "not_available" };
  }
  let examined;
  try {
    examined = examine(access);
  } catch (error) {
    if (error instanceof DatasetError) return { status: "not_available" };
    throw error;
  }
  const { profile, run } = examined;
  if (profile.dataset.version < view.plan.dataset.version) return { status: "older_data" };

  const known = new Set(profile.fields.map(({ name }) => name));
  const gone = view.fields.map(({ name }) => name).filter((name) => !known.has(name));
  if (gone.length > 0) return { status: "fields_not_available", fields: gone };
  const changed = view.fields.flatMap((before) => {
    const change = changeOf(before, meaningOf(before.name, profile, access));
    return change ? [{ name: before.name, change }] : [];
  });
  if (changed.length > 0) return { status: "changed", fields: changed };

  // Only now, when every column still means the same.
  const plan: Plan = { ...view.plan, dataset: profile.dataset };
  let result;
  try {
    result = run(plan);
  } catch (error) {
    if (!(error instanceof DatasetError)) throw error;
    // The columns are the same, so what this person may do with them is not.
    return { status: "fields_not_available", fields: restricted(view, profile) };
  }
  const displays = displaysFor(plan, result);
  const { display: preferred } = view.presentation;
  const display = displays.find((one) => one === preferred) ?? displays[0];
  const notices: Notice[] = [];
  if (hasFixedDays(view)) notices.push("fixed_days");
  if (preferred !== "auto" && preferred !== display) notices.push("other_display");
  return { status: "ready", plan, result, display, displays, notices };
}

const isOwner = ({ owner }: SavedView, { tenantId, userId }: Person) =>
  owner.tenantId === tenantId && owner.userId === userId;

const restricted = ({ fields }: SavedView, profile: DatasetProfile) =>
  fields
    .map(({ name }) => name)
    .filter((name) => profile.fields.some((field) => field.name === name && field.totalsOnly));

function meaningOf(name: string, profile: DatasetProfile, { dataset }: Access): Meaning {
  const field = profile.fields.find((one) => one.name === name);
  if (!field) throw new Error("the plan names a field that the profile does not have");
  const { interpretations = {} } = dataset;
  const confirmed = Object.hasOwn(interpretations, name) ? interpretations[name] : undefined;
  const assumed = field.ambiguities
    // A time beside a day never moves the day.
    .filter(({ kind }) => kind !== "time_of_day")
    .map((one) => [one.kind, one.assumed]);
  return {
    name,
    // More values can turn a category into a text. Both are used in the same way.
    type: field.type === "category" ? "text" : field.type,
    reading: JSON.stringify([Object.entries(confirmed ?? {}).sort(), assumed.sort()]),
    currencies: field.currencies ? [...field.currencies].sort() : null,
  };
}

function changeOf(before: Meaning, now: Meaning): Change | null {
  if (before.type !== now.type) return "type";
  if (before.reading !== now.reading) return "reading";
  // Fewer currencies are only other data. A new one would change what "more than 1,000" or a total means.
  const isNew = now.currencies?.some((currency) => !before.currencies?.includes(currency));
  return before.currencies && isNew ? "currency" : null;
}

const hasFixedDays = ({ plan, fields }: SavedView) => {
  const isDate = (field: string) =>
    fields.some(({ name, type }) => name === field && type === "date");
  return (
    (plan.kind === "summary" && plan.compare !== undefined) ||
    plan.where.some(({ field, op }) => op !== "is_missing" && op !== "is_present" && isDate(field))
  );
};
