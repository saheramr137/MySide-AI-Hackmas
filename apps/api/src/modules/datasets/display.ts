import type { SummaryPlan, Plan } from "./plan.js";
import type { Comparison, Figure, Result } from "./result.js";

/*
 * The ways in which an answer can be shown without saying anything wrong. It only looks at a finished answer, so how
 * something is shown can never change what is calculated or who may see it.
 */

export const DISPLAYS = ["table", "kpi", "bar", "line", "heat"] as const;
export type Display = (typeof DISPLAYS)[number];

const MAX_BARS = 12;
const MAX_SIDE = 12;
const MIN_POINTS = 3;

/** The best one first. A table is always possible. The defaults are those that the page of the Web area chooses. */
export function displaysFor(plan: Plan, result: Result): readonly [Display, ...Display[]] {
  if (plan.kind === "records" || result.kind === "records") return ["table"];
  if (plan.groupBy.length === 0) return ["kpi", "table"];
  if (plan.groupBy.length === 2) return canBeHeat(plan, result) ? ["heat", "table"] : ["table"];
  const isBar = canBeBars(plan, result.groups);
  if (!plan.groupBy[0]?.bucket) return isBar ? ["bar", "table"] : ["table"];
  const others: [Display, ...Display[]] = isBar ? ["table", "bar"] : ["table"];
  return canBeLine(plan, result) ? ["line", ...others] : others;
}

type Groups = Extract<Result, { kind: "summary" }>["groups"];

const partsOf = (figure: Figure | Comparison): Figure[] =>
  "current" in figure ? [figure.current, figure.previous] : [figure];

/** Whether the figures of one measure can stand on one scale: one unit, and nothing below zero. */
function isDrawable(groups: Groups, measure: string): boolean {
  const figures = groups.flatMap(({ figures: all }) => {
    const figure = all[measure];
    return figure ? partsOf(figure) : [];
  });
  const known = figures.filter(({ value }) => value !== null);
  return (
    known.length >= 2 &&
    known.every(({ value }) => /^\d+(\.\d+)?$/.test(value ?? "")) &&
    new Set(known.map(({ unit }) => unit)).size === 1 &&
    figures.every(({ reason }) => reason !== "mixed_currency")
  );
}

const canBeBars = ({ groupBy, measures }: SummaryPlan, groups: Groups) =>
  groupBy.length === 1 &&
  groups.length >= 2 &&
  groups.length <= MAX_BARS &&
  measures.some(({ as }) => isDrawable(groups, as));

/** Two divisions make a grid, if both are short enough to take in and nothing was cut off. A place without records stays empty, which is not zero. */
function canBeHeat(
  { measures, compare }: SummaryPlan,
  { groups, total }: Extract<Result, { kind: "summary" }>,
): boolean {
  if (compare || groups.length < total) return false;
  const sides = [0, 1].map((side) => new Set(groups.map(({ by }) => by[side] ?? null)));
  return (
    sides.every((side) => side.size >= 2 && side.size <= MAX_SIDE && !side.has(null)) &&
    measures.some(({ as }) => isDrawable(groups, as))
  );
}

/** Not if a record has no date or a period was cut off, because the line would then pass over it. */
const canBeLine = (
  { groupBy, measures, compare }: SummaryPlan,
  { groups, total }: Extract<Result, { kind: "summary" }>,
) =>
  groupBy.length === 1 &&
  !compare &&
  groups.length >= MIN_POINTS &&
  groups.length === total &&
  groups.every(({ by }) => by[0] !== null) &&
  measures.some(({ as }) => isDrawable(groups, as));
