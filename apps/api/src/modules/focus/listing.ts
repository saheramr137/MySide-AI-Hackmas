import type { ExploreRequest, Phrase, RecordsView } from "@myside/contracts";
import { isolated } from "../dataset-api/answer-words.js";
import { PLAN_LIMITS } from "../datasets/plan.js";
import type { Scope } from "./contrast.js";
import {
  ALL_RECORDS,
  capital,
  countWords,
  during,
  factsOf,
  fieldNamed,
  isLine,
  labelOf,
  type Desk,
} from "./desk.js";
import { flagFilter, nameFor } from "./exceptions.js";
import { COUNT, dateIn, limitOf, unitOf } from "./measures.js";
import { sayPeriod } from "./periods.js";
import { periodOfGoal } from "./progress.js";

/* The records themselves, as far as this person may read them. Which ones is always said, and nothing is left out in silence. */

type Request = Extract<ExploreRequest, { view: "records" }>;
export type Subset = Request["subset"];

/** What can be listed for this person. Columns of which they only get totals are not among them. */
export const listedIn = ({ profile }: Desk) =>
  profile.fields.filter(({ can }) => can.list).slice(0, PLAN_LIMITS.fields);

export function recordsView(
  desk: Desk,
  scope: Scope,
  subset: Subset,
  sort?: Request["sort"],
): RecordsView | null {
  const fields = listedIn(desk);
  if (fields.length === 0) return null;
  const about = conditionsOf();
  if (!about) return null;
  const { where, filters, period, dateField, title, isComplete } = about;
  const isListed = fields.some(({ name }) => name === sort?.field);
  const order = isListed && sort ? sort : about.sort;
  const result = desk.run(
    {
      kind: "records",
      select: fields.map(({ name }) => name),
      where,
      sort: order ? [order] : [],
      limit: PLAN_LIMITS.rows,
    },
    { positions: true },
  );
  if (result?.kind !== "records") return null;
  const { rows, total, positions = [] } = result;
  return {
    title,
    columns: fields.map(({ name, type }) => ({
      name,
      isNumeric: type === "number" || type === "money" || type === "percent",
    })),
    rows: rows.map((cells, index) => ({
      id: `${desk.version}-${positions[index] ?? index}`,
      cells: [...cells],
    })),
    total,
    sort: order ?? null,
    facts: factsOf(desk, {
      measure: COUNT,
      result,
      period,
      periodName: period ? sayPeriod(period) : ALL_RECORDS,
      dateField,
      isComplete,
      filters,
      calculation: {
        en: `${capital(countWords(total).en)}${rows.length < total ? `, of which ${rows.length} are here` : ""}.`,
        ar: `${countWords(total).ar}${rows.length < total ? `، منهم ${rows.length} هنا` : ""}.`,
      },
    }),
  };

  interface About {
    where: object[];
    filters: Phrase[];
    period: { from: string; to: string } | null;
    dateField: string | null;
    title: Phrase;
    isComplete: boolean;
    sort?: NonNullable<Request["sort"]>;
  }
  function conditionsOf(): About | null {
    if (subset.kind === "exceptions") {
      const item = desk.of("flag").find(({ id }) => id === subset.itemId);
      const reported = item && periodOfGoal(desk, item);
      if (!item || !reported) return null;
      const { field, op, by } = item.content;
      const date = dateIn(desk.profile, item.basis?.dateField);
      const value = subset.value ?? item.content.value;
      const unit = unitOf(desk.profile, { op: "sum", field });
      const isUnknown = subset.of === "unknown";
      const called = nameFor(desk, field);
      const condition: Phrase = isUnknown
        ? {
            en: `without a value in ${isolated(field)}`,
            ar: `من غير قيمة في ${isolated(field)}`,
          }
        : limitOf({ ...item.content, value, unit }, called.name, called.length);
      const division = by !== null && subset.label !== undefined ? fieldNamed(desk, by) : undefined;
      const line = division && labelOf(division, subset.label ?? null);
      const during_ = sayPeriod(reported.span);
      return {
        where: [
          ...during(date, reported.span),
          isUnknown ? { field, op: "is_missing" } : flagFilter(field, op, value),
          ...(division ? [isLine(division.name, subset.label ?? null)] : []),
        ],
        filters: [condition, ...(line ? [line] : [])],
        period: reported.span,
        dateField: date?.name ?? null,
        isComplete: reported.isComplete,
        title: {
          en: `${isUnknown ? `Records ${condition.en}` : capital(condition.en)}${line ? `, ${line.en}` : ""}, ${during_.en}`,
          ar: `${isUnknown ? `سجلات ${condition.ar}` : condition.ar}${line ? `، ${line.ar}` : ""}، ${during_.ar}`,
        },
        ...(!isUnknown && {
          sort: { field, direction: op === "more_than" || op === "at_least" ? "desc" : "asc" },
        }),
      };
    }
    const { period } = subset;
    const date = dateIn(desk.profile, scope.dateField);
    if (period && !date) return null;
    const name = period ? sayPeriod(period) : ALL_RECORDS;
    const field = subset.kind === "group" ? fieldNamed(desk, subset.by) : undefined;
    if (subset.kind === "group" && !field?.can.group) return null;
    const line = field && subset.kind === "group" ? labelOf(field, subset.label) : null;
    const through = desk.coverage.through;
    return {
      where: [
        ...during(date, period),
        ...(field && subset.kind === "group" ? [isLine(field.name, subset.label)] : []),
      ],
      filters: line ? [line] : [],
      period,
      dateField: period ? (date?.name ?? null) : null,
      isComplete: period === null || (through !== null && period.to <= through),
      title: line
        ? { en: `${capital(line.en)}, ${name.en}`, ar: `${line.ar}، ${name.ar}` }
        : {
            en: period ? `Records of ${name.en}` : name.en,
            ar: period ? `سجلات ${name.ar}` : name.ar,
          },
    };
  }
}
