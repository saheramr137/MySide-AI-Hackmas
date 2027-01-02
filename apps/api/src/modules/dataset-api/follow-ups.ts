import type { FocusContent, Phrase } from "@myside/contracts";
import { DatasetError } from "../datasets/dataset.js";
import { answerOf } from "../datasets/discovery.js";
import { driversOf } from "../datasets/drivers.js";
import { isNameable } from "../datasets/phrasing.js";
import {
  checkPlan,
  fieldsOf,
  type Measure,
  type Plan,
  type RecordsPlan,
  type SummaryPlan,
} from "../datasets/plan.js";
import { shownPeriod } from "../datasets/pointing.js";
import type { DatasetProfile, FieldProfile } from "../datasets/profile.js";
import type { Figure, Result } from "../datasets/result.js";
import { digits, isolated, plainName, WORDS } from "./answer-words.js";

/*
 * What somebody could ask next. It follows from the plan of the answer and from the columns, so it needs no model, and each has been
 * answered before it is offered. The plans stay on the server, and the browser gets their words and an ID.
 */

export interface FollowUp {
  text: Phrase;
  plan: Plan;
}

const LIMITS = {
  offered: 3,
  categories: 12,
  months: 3,
  columns: 6,
  records: 20,
  rows: 200,
} as const;
/** A limit that somebody has asked for. More lines than this are only cut for the page. */
const USUAL = 50;

export function followUpsOf(
  plan: Plan,
  result: Result,
  profile: DatasetProfile,
  run: (plan: unknown) => Result,
  /** What the person has confirmed about themselves. What they look at comes first. */
  personal: readonly FocusContent[] = [],
): FollowUp[] {
  const usual = personal.flatMap((one) =>
    one.kind === "breakdown" ? [one.field] : one.kind === "flag" && one.by ? [one.by] : [],
  );
  const own = new Map(profile.fields.map((field) => [field.name, usual.includes(field.name)]));
  /** Some groups, that one can take in at a glance. */
  const isHandy = ({ type, values = [] }: FieldProfile) =>
    type === "category" && values.length >= 3 && values.length <= 8;
  const rankOf = (field: FieldProfile) => (own.get(field.name) ? 2 : 0) + Number(isHandy(field));
  const fields = profile.fields.toSorted((one, other) => rankOf(other) - rankOf(one));
  const ordered = { ...profile, fields };
  const drafts =
    plan.kind === "summary"
      ? afterSummary(plan, result, ordered, personal)
      : afterRecords(plan, result, ordered);
  const offered: FollowUp[] = [];
  const known = [questionOf(plan)];
  for (const { text, draft } of drafts) {
    if (offered.length === LIMITS.offered) break;
    let next: Plan;
    try {
      next = checkPlan(draft, profile);
    } catch (error) {
      if (error instanceof DatasetError) continue;
      throw error;
    }
    const key = questionOf(next);
    if (known.includes(key) || !saysSomething(answerOf(run, next))) continue;
    known.push(key);
    offered.push({ text, plan: next });
  }
  return offered;
}

/** What is asked, whatever the order, the names of its results and how many lines fit. The same again is no next question, unless it shows more. */
function questionOf(plan: Plan): string {
  const sorted = (parts: readonly unknown[]) => parts.map((one) => JSON.stringify(one)).toSorted();
  if (plan.kind === "records") return JSON.stringify(plan);
  const { where, groupBy, measures, compare, sort, limit } = plan;
  const own = measures.map(({ as, ...measure }) => {
    void as;
    return measure;
  });
  const [first] = sort;
  const by =
    first && "measure" in first
      ? [measures.findIndex(({ as }) => as === first.measure), first.of ?? null, first.direction]
      : null;
  return JSON.stringify([sorted(where), sorted(groupBy), sorted(own), compare, by, limit]);
}

/** Two periods say something together only if one line has a value in both. */
function saysSomething(result: Result | null): boolean {
  if (result?.kind !== "summary") return result !== null;
  const figures = result.groups.flatMap((group) => Object.values(group.figures));
  const compared = figures.flatMap((figure) => ("current" in figure ? [figure] : []));
  const isKnown = ({ value, byCurrency }: Figure) => value !== null || byCurrency !== undefined;
  return (
    compared.length === 0 ||
    compared.some(({ current, previous }) => isKnown(current) && isKnown(previous))
  );
}

type Draft = { text: Phrase; draft: object };

/** Columns that divide the records into some groups, and that no condition has made one of already. */
function categoriesFor(plan: Plan, { fields, rowCount }: DatasetProfile): FieldProfile[] {
  const used = new Set([
    ...plan.where.flatMap(({ op, field }) =>
      op === "equals" || op === "is_missing" ? [field] : [],
    ),
    ...(plan.kind === "summary" ? plan.groupBy.map(({ field }) => field) : []),
  ]);
  return fields.filter(
    ({ name, type, can, values = [], present = 0 }) =>
      can.group &&
      !used.has(name) &&
      isNameable(name) &&
      present * 2 >= rowCount &&
      (type === "boolean" ||
        (type === "category" && values.length >= 2 && values.length <= LIMITS.categories)),
  );
}

function afterSummary(
  plan: SummaryPlan,
  result: Result,
  profile: DatasetProfile,
  personal: readonly FocusContent[],
): Draft[] {
  const { measures, groupBy, sort, compare } = plan;
  const drafts: Draft[] = [];
  const add = (en: string, ar: string, draft: object) => drafts.push({ text: { en, ar }, draft });
  const nameOf = (name: string) => {
    const field = profile.fields.find((one) => one.name === name);
    return isolated(field ? plainName(field) : name);
  };
  const [first] = measures;
  if (!first) return [];
  const byFirst = { sort: [{ measure: first.as, direction: "desc" as const }] };
  const isTime = groupBy.some(({ bucket }) => bucket !== undefined);
  const [nextDivision] = categoriesFor(plan, profile);
  const lead = isTime ? null : leadOf(plan, result, profile, personal);
  if (lead && nextDivision) {
    // Into the line that the answer names first. That is where somebody looks next.
    const [name, by] = [isolated(lead.name), isolated(nextDivision.name)];
    const drill = {
      ...plan,
      limit: undefined,
      where: [...plan.where, { field: lead.field, op: "equals", value: lead.value }],
      groupBy: [{ field: nextDivision.name }],
    };
    if (compare) {
      add(`What changed in ${name}, by ${by}?`, `إيه اللي اتغير في ${name} حسب ${by}؟`, {
        ...drill,
        sort: [{ measure: first.as, direction: lead.isMore ? "desc" : "asc", of: "change" }],
      });
    } else
      add(`What is behind ${name}, by ${by}?`, `إيه اللي ورا ${name} حسب ${by}؟`, {
        ...drill,
        ...byFirst,
      });
  }
  const count = digits(String(result.total), false);

  const ownOf = () => [
    ...plan.where.filter(({ field }) => field !== compare?.field),
    { field: lead?.field ?? "", op: "equals", value: lead?.value ?? "" },
  ];
  if (lead && compare) {
    // How it got there, also where nothing else divides it.
    const name = isolated(lead.name);
    add(`How did ${name} go, month by month?`, `${name} مشي إزاي شهر بشهر؟`, {
      ...{ ...plan, compare: undefined, where: ownOf(), limit: LIMITS.rows },
      groupBy: [{ field: compare.field, bucket: "month" }],
      sort: [{ field: compare.field, direction: "asc" }],
    });
  }

  const shown = result.kind === "summary" ? result.groups.length : 0;
  if (shown < result.total && plan.limit < USUAL && result.total <= LIMITS.rows) {
    add(`Show all ${count}`, `وريني الـ ${count} كلهم`, { ...plan, limit: LIMITS.rows });
  }
  const sorted = sort[0] && "measure" in sort[0] ? sort[0] : null;
  const ranked = sorted && measures.find(({ as }) => as === sorted.measure);
  // An amount and its part of everything have the same order.
  const isSameOrder = (one: Measure) =>
    [one, ranked].some((share) => share?.op === "share") &&
    JSON.stringify(ranked && fieldsOf(ranked)) === JSON.stringify(fieldsOf(one));
  const other = sorted && measures.find((one) => one.as !== sorted.measure && !isSameOrder(one));
  if (sorted && other && groupBy.length > 0) {
    const names = ([WORDS.en, WORDS.ar] as const).map((say) => say.what(other, nameOf, false));
    add(`Rank by ${names[0]} instead`, `رتبهم حسب ${names[1]}`, {
      ...plan,
      sort: [{ ...sorted, measure: other.as }],
    });
  }

  const period = compare || isTime ? null : shownPeriod(plan, profile);
  const range = period && profile.fields.find(({ name }) => name === period.field)?.range;
  if (period && range && range.from <= period.before.to) {
    const { field, from, to, before } = period;
    add(`Compare with ${WORDS.en.period(before)}`, `قارن بـ ${WORDS.ar.period(before)}`, {
      ...plan,
      where: plan.where.filter((filter) => filter.field !== field),
      compare: { field, current: { from, to }, previous: before },
    });
  }

  const [category] = categoriesFor(plan, profile);
  const [division] = groupBy;
  if (category && division && !isTime && !compare && groupBy.length === 1) {
    // Both divisions at once, where it can be seen in which place it comes together.
    const name = isolated(category.name);
    add(`Split it by ${name} as well`, `قسّمها حسب ${name} كمان`, {
      ...plan,
      ...{ limit: LIMITS.rows, groupBy: [division, { field: category.name }], ...byFirst },
    });
  }
  if (category && !isTime && groupBy.length < 2) {
    const name = isolated(category.name);
    const [en, ar] =
      groupBy.length === 0
        ? [`Split by ${name}`, `قسّمهم حسب ${name}`]
        : [`The same by ${name}`, `نفس الحاجة حسب ${name}`];
    add(en, ar, {
      ...plan,
      // Of all groups. The limit was for others.
      limit: undefined,
      groupBy: [{ field: category.name }],
      ...(compare ? {} : byFirst),
    });
  }

  const date = profile.fields.find(
    ({ name, type, can, range: days }) =>
      type === "date" &&
      can.group &&
      days &&
      isNameable(name) &&
      (!period || period.field === name),
  );
  const days = period ?? date?.range;
  if (date && days && !isTime && !compare && monthsBetween(days) >= LIMITS.months) {
    add("Show it month by month", "وريني شهر بشهر", {
      ...plan,
      groupBy: [{ field: date.name, bucket: "month" }],
      sort: [{ field: date.name, direction: "asc" }],
      limit: LIMITS.rows,
    });
  }

  const [behind] = measures.flatMap(fieldsOf);
  const select = columnsFor(profile, [
    ...groupBy.map(({ field }) => field),
    ...measures.flatMap(fieldsOf),
    ...plan.where.map(({ field }) => field),
  ]);
  if (lead && compare) {
    const name = isolated(lead.name);
    const listed = columnsFor(profile, [compare.field, ...measures.flatMap(fieldsOf)]);
    if (listed.length > 0)
      add(`Show the records of ${name}`, `وريني سجلات ${name}`, {
        ...{ kind: "records", dataset: plan.dataset, select: listed, limit: LIMITS.records },
        where: [...ownOf(), { field: compare.field, op: "between", ...compare.current }],
        sort: listed.includes(compare.field) ? [{ field: compare.field, direction: "asc" }] : [],
      });
  }
  if (!compare && select.length > 0) {
    add("Show the records behind this", "وريني السجلات نفسها", {
      kind: "records",
      dataset: plan.dataset,
      where: plan.where,
      select,
      sort: behind && select.includes(behind) ? [{ field: behind, direction: "desc" }] : [],
      limit: LIMITS.records,
    });
  }
  return drafts;
}

/** The line that an answer names first: the one that made the difference, or the one at the top. Null for records without a value. */
function leadOf(
  { groupBy, measures, sort }: SummaryPlan,
  result: Result,
  { fields }: DatasetProfile,
  personal: readonly FocusContent[],
): { field: string; value: string | boolean; name: string; isMore: boolean } | null {
  const [division, ...others] = groupBy;
  const [by] = sort;
  const measure =
    measures.find(({ as }) => by && "measure" in by && as === by.measure) ?? measures[0];
  if (!division || others.length > 0 || !measure || result.kind !== "summary") return null;
  const lines = result.groups.flatMap(({ by: [name = null], figures }) => {
    const figure = figures[measure.as];
    return name !== null && figure ? [{ name, figure }] : [];
  });
  if (lines.length < 2) return null;
  const compared = lines.flatMap(({ name, figure }) =>
    "current" in figure ? [{ name, figure }] : [],
  );
  const drivers = compared.length > 0 ? driversOf(compared) : null;
  // With a target or a limit it is known which way is the wrong one. Otherwise it is the line that made the difference.
  const aim = personal.flatMap((one) =>
    one.kind === "goal" &&
    one.measure.op === measure.op &&
    one.measure.field === (fieldsOf(measure)[0] ?? null)
      ? [!one.isLimit]
      : [],
  )[0];
  const wrong = drivers
    ? [...drivers.most, ...drivers.against].find(
        ({ change }) => aim !== undefined && change.units > 0n !== aim,
      )
    : undefined;
  const moved = wrong ?? drivers?.most[0];
  const name = compared.length > 0 ? moved?.name : lines[0]?.name;
  if (name === undefined || (compared.length === 0 && !(by && "measure" in by))) return null;
  const isFlag = fields.find((field) => field.name === division.field)?.type === "boolean";
  return {
    field: division.field,
    value: isFlag ? name === "true" || name === true : name,
    name: isFlag ? `${division.field}: ${String(name)}` : String(name),
    isMore: (moved?.change.units ?? 0n) > 0n,
  };
}

function afterRecords(plan: RecordsPlan, result: Result, profile: DatasetProfile): Draft[] {
  const { dataset, where } = plan;
  const drafts: Draft[] = [];
  const add = (en: string, ar: string, draft: object) => drafts.push({ text: { en, ar }, draft });
  const count = digits(String(result.total), false);
  const shown = result.kind === "records" ? result.rows.length : 0;
  if (shown < result.total && result.total <= LIMITS.rows) {
    add(`Show all ${count}`, `وريني الـ ${count} كلهم`, { ...plan, limit: LIMITS.rows });
  }
  const summary = { kind: "summary", dataset, where };
  const money = profile.fields.find(
    ({ name, type, can, unadded, level, repeats, currencies = [] }) =>
      ((type === "money" && currencies.length === 1) ||
        (type === "number" && plan.select.includes(name))) &&
      can.measure.includes("sum") &&
      !unadded &&
      !level &&
      !repeats &&
      isNameable(name),
  );
  if (money?.type === "money") {
    const name = isolated(plainName(money));
    add(`What is the total ${name}?`, `إجمالي ${name} كام؟`, {
      ...summary,
      measures: [{ as: "total", op: "sum", field: money.name }],
    });
  }
  const [category] = categoriesFor(plan, profile);
  if (category) {
    const name = isolated(category.name);
    add(`How many for each ${name}?`, `كام سجل لكل ${name}؟`, {
      ...summary,
      measures: [{ as: "records", op: "count" }],
      groupBy: [{ field: category.name }],
      sort: [{ measure: "records", direction: "desc" }],
    });
  }
  return drafts;
}

/** The columns that matter for an answer, and then the first ones of the table. */
function columnsFor({ fields }: DatasetProfile, wanted: readonly string[]): string[] {
  const listed = fields.filter(({ can }) => can.list).map(({ name }) => name);
  if (listed.length === 0) return [];
  const own = wanted.filter((name) => listed.includes(name));
  return [...new Set([...listed.slice(0, 1), ...own, ...listed])].slice(0, LIMITS.columns);
}

const monthsBetween = ({ from, to }: { from: string; to: string }) =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
  Number(to.slice(5, 7)) -
  Number(from.slice(5, 7)) +
  1;
