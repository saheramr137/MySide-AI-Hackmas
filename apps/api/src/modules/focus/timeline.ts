import type { FocusMeasure, GoalPeriod, Phrase, TimelineView } from "@myside/contracts";
import { wholePeriod } from "../datasets/calendar.js";
import { subtract, toText } from "../datasets/decimal.js";
import { amountOf, factsOf, groupsOf, summary, totalOf, type Desk } from "./desk.js";
import type { Scope } from "./contrast.js";
import { dateIn, EVERY, isSame, measuresIn, nameOf, unitOf } from "./measures.js";
import { periodsOf, sayPeriod } from "./periods.js";

/* One amount over all periods. A period without records stays a gap: nobody knows whether nothing happened or nothing was written down. */

export const LEAST_POINTS = 3;
const MOST_POINTS = 40;
const LENGTHS: readonly GoalPeriod[] = ["month", "quarter", "year"];

/** Why there is none, or nothing if there is one. */
export type NoTimeline = { missing: Phrase };

export function timelineView(
  desk: Desk,
  scope: Scope,
  measure: FocusMeasure = scope.measure,
): TimelineView | NoTimeline {
  const date = dateIn(desk.profile, scope.dateField);
  const range = date?.range;
  if (!date || !range)
    return { missing: { en: "No column says when.", ar: "مفيش عمود بيقول امتى." } };
  // Longer steps for a long time, so that every point can still be read.
  const every =
    LENGTHS.slice(LENGTHS.indexOf(scope.every)).find(
      (one) => periodsOf(range, one, MOST_POINTS + 1).length <= MOST_POINTS,
    ) ?? "year";
  const result = desk.run(
    summary([{ field: date.name, bucket: every }], [measure], { limit: 200 }),
  );
  const counts = desk.run({
    kind: "summary",
    groupBy: [{ field: date.name, bucket: every }],
    measures: [{ as: "m1", op: "count" }],
    limit: 200,
  });
  const keyed = (all: ReturnType<typeof groupsOf>) =>
    new Map(
      all.flatMap(({ by: [key], figures }) => {
        const span = typeof key === "string" ? wholePeriod(key) : null;
        return span ? [[span.from, figures.m1] as const] : [];
      }),
    );
  const [values, records] = [keyed(groupsOf(result)), keyed(groupsOf(counts))];
  const unit = unitOf(desk.profile, measure);
  const spans = periodsOf(range, every, MOST_POINTS).toReversed();
  const points = spans.map((period, index) => {
    const value = amountOf(values.get(period.from));
    const earlier = spans[index - 1];
    const before = earlier && amountOf(values.get(earlier.from));
    return {
      key: period.from,
      name: sayPeriod(period),
      period,
      figure: value && { value: toText(value), unit },
      records: Number(toText(amountOf(records.get(period.from)) ?? { units: 0n, scale: 0 })),
      isComplete: desk.coverage.through !== null && period.to <= desk.coverage.through,
      change: value && before ? { value: toText(subtract(value, before)), unit } : null,
    };
  });
  const known = points.filter(({ figure }) => figure !== null).length;
  if (known < LEAST_POINTS) {
    const { en, ar } = EVERY[every];
    return {
      missing: {
        en: `Only ${known} ${known === 1 ? `${en} has` : `${en}s have`} a value, and a timeline needs ${LEAST_POINTS}.`,
        ar: `فيه قيمة لـ ${known} بس (كل ${ar})، والخط الزمني محتاج ${LEAST_POINTS}.`,
      },
    };
  }
  // A target for one named month says nothing about the others.
  const goal = desk
    .of("goal")
    .find(
      ({ content }) =>
        isSame(content.measure, measure) &&
        content.every === every &&
        content.period?.kind !== "fixed",
    );
  const span = { from: spans[0]?.from ?? range.from, to: spans.at(-1)?.to ?? range.to };
  const title = nameOf(measure, desk.profile);
  return {
    ...{ measure, title, every, points },
    measures: measuresIn(desk.profile)
      .slice(0, 8)
      .map((one) => ({ measure: one, title: nameOf(one, desk.profile) })),
    target: goal ? { value: goal.content.target, unit } : null,
    facts: factsOf(desk, {
      measure,
      result: totalOf(desk, measure, [])?.result ?? null,
      period: range,
      periodName: sayPeriod(range),
      dateField: date.name,
      isComplete: desk.coverage.through !== null && span.to <= desk.coverage.through,
      calculation: {
        en: `${title.en} for each ${EVERY[every].en}. One without records stays empty.`,
        ar: `${title.ar} لكل ${EVERY[every].ar}. اللي من غير سجلات بيفضل فاضي.`,
      },
    }),
  };
}
