import type { Phrase } from "@myside/contracts";
import { DatasetError } from "../datasets/dataset.js";
import { answerOf } from "../datasets/discovery.js";
import { isNameable } from "../datasets/phrasing.js";
import {
  checkPlan,
  fieldsOf,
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
): FollowUp[] {
  const drafts =
    plan.kind === "summary"
      ? afterSummary(plan, result, profile)
      : afterRecords(plan, result, profile);
  const offered: FollowUp[] = [];
  const known = [JSON.stringify(plan)];
  for (const { text, draft } of drafts) {
    if (offered.length === LIMITS.offered) break;
    let next: Plan;
    try {
      next = checkPlan(draft, profile);
    } catch (error) {
      if (error instanceof DatasetError) continue;
      throw error;
    }
    const key = JSON.stringify(next);
    if (known.includes(key) || !saysSomething(answerOf(run, next))) continue;
    known.push(key);
    offered.push({ text, plan: next });
  }
  return offered;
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

function afterSummary(plan: SummaryPlan, result: Result, profile: DatasetProfile): Draft[] {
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
  const count = digits(String(result.total), false);

  const shown = result.kind === "summary" ? result.groups.length : 0;
  if (shown < result.total && plan.limit < USUAL && result.total <= LIMITS.rows) {
    add(`Show all ${count}`, `وريني الـ ${count} كلهم`, { ...plan, limit: LIMITS.rows });
  }
  const sorted = sort[0] && "measure" in sort[0] ? sort[0] : null;
  const other = sorted && measures.find(({ as }) => as !== sorted.measure);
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
