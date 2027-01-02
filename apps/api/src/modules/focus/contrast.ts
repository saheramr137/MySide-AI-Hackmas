import type {
  Baseline,
  CompareView,
  DatasetFigure,
  FocusMeasure,
  GoalPeriod,
  Phrase,
} from "@myside/contracts";
import { percent, WORDS } from "../dataset-api/answer-words.js";
import {
  add,
  compare,
  divide,
  ofInteger,
  subtract,
  toDecimal,
  toText,
  type Decimal,
} from "../datasets/decimal.js";
import { driversOf } from "../datasets/drivers.js";
import type { Comparison, Figure } from "../datasets/result.js";
import {
  absolute,
  ALL_RECORDS,
  amountOf,
  during,
  factsOf,
  figureOf,
  groupsOf,
  labelOf,
  signed,
  summary,
  totalOf,
  type Desk,
} from "./desk.js";
import { amountIn, breakdownsIn, dateIn, isSame, measuresIn, nameOf, unitOf } from "./measures.js";
import { resolvePeriod, sayPeriod, type Reported } from "./periods.js";

/* Two periods beside each other, or the same period in this file and the one before. Each change belongs to a line, and the lines are the whole. */

const ROWS = 200;
/** As many as one can follow from the left to the right. The smaller ones go together. */
const STEPS = 8;
const ZERO = ofInteger(0);

/** What the page is about: the period of the first goal or rule, and otherwise the latest one. */
export interface Scope {
  reported: Reported | null;
  every: GoalPeriod;
  dateField: string | null;
  measure: FocusMeasure;
  /** What it is divided by first. */
  by: string | null;
  wantsMore: boolean | null;
}
export function scopeOf(desk: Desk): Scope {
  const [goal, flag] = [desk.of("goal")[0], desk.of("flag")[0]];
  const first = goal ?? flag;
  const date = dateIn(desk.profile, first?.basis?.dateField) ?? desk.date;
  const range = date?.range;
  const days = range ? (Date.parse(range.to) - Date.parse(range.from)) / 86_400_000 : 0;
  const every: GoalPeriod = first?.content.every ?? (days > 3 * 366 ? "year" : "month");
  const resolved =
    range && resolvePeriod(first?.content.period, every, range, desk.today, desk.coverage);
  const stated = desk.of("metrics")[0]?.content.measures[0];
  const measure = goal?.content.measure ?? stated ?? measuresIn(desk.profile)[0] ?? COUNT;
  const own = desk.of("goal").find(({ content }) => isSame(content.measure, measure));
  return {
    ...{ every, measure },
    reported: resolved ?? null,
    dateField: date?.name ?? null,
    by: desk.of("breakdown")[0]?.content.field ?? flag?.content.by ?? divisionsOf(desk)[0] ?? null,
    wantsMore: own ? !own.content.isLimit : null,
  };
}
const COUNT: FocusMeasure = { op: "count", field: null };

/** The ways to divide a table, those that say most first: some groups, and not dozens. */
export function divisionsOf({ profile }: Desk): string[] {
  const sizeOf = ({ type, values = [] }: ReturnType<typeof breakdownsIn>[number]) =>
    type === "boolean" ? 2 : values.length;
  return breakdownsIn(profile)
    .toSorted(
      (one, other) =>
        Number(sizeOf(one) > 12) - Number(sizeOf(other) > 12) ||
        Number(sizeOf(one) < 3) - Number(sizeOf(other) < 3),
    )
    .map(({ name }) => name);
}

export function baselinesOf(desk: Desk, { reported, dateField }: Scope): CompareView["baselines"] {
  const from = dateIn(desk.profile, dateField)?.range?.from;
  const reaches = (to: string) => from !== undefined && from <= to;
  return [
    ...(reported && reaches(reported.compared.to)
      ? [{ baseline: "period_before" as const, name: sayPeriod(reported.compared) }]
      : []),
    ...(reported &&
    reaches(reported.yearBefore.to) &&
    reported.yearBefore.from !== reported.compared.from
      ? [{ baseline: "year_before" as const, name: sayPeriod(reported.yearBefore) }]
      : []),
    ...(desk.previousVersion !== null && desk.earlier(desk.previousVersion)
      ? [
          {
            baseline: "earlier_file" as const,
            name: { en: "Your earlier file", ar: "الملف السابق" },
          },
        ]
      : []),
  ];
}

export interface Wish {
  baseline?: Baseline | undefined;
  by?: string | undefined;
  measure?: FocusMeasure | undefined;
}
/** Null if there is nothing to compare with, or nothing to divide by. */
export function compareView(desk: Desk, scope: Scope, wish: Wish = {}): CompareView | null {
  const measure = wish.measure ?? scope.measure;
  const divisions = divisionsOf(desk);
  const by = wish.by ?? scope.by;
  const baselines = baselinesOf(desk, scope);
  const chosen = wish.baseline
    ? baselines.find(({ baseline }) => baseline === wish.baseline)
    : baselines[0];
  const field = breakdownsIn(desk.profile).find(({ name }) => name === by);
  if (!chosen || !field) return null;
  const { reported } = scope;
  const date = dateIn(desk.profile, scope.dateField);
  const span = reported?.span ?? null;
  const unit = unitOf(desk.profile, measure);
  const both = chosen.baseline === "earlier_file" ? betweenFiles() : betweenPeriods();
  if (!both) return null;
  const { rows, total } = both;
  const periodName = span ? sayPeriod(span) : ALL_RECORDS;
  const [now, then, change] = [total.current, total.previous, total.change].map(
    ({ value }) => value && amountIn(value, unit),
  );
  const share = total.changePercent.value;
  const own = wish.measure
    ? desk.of("goal").find(({ content }) => isSame(content.measure, measure))
    : undefined;
  return {
    ...{ measure, by: field.name, divisions, baselines, rows, total },
    steps: stepsOf(),
    driver: driverOf(),
    title: nameOf(measure, desk.profile),
    baseline: chosen.baseline,
    wantsMore: wish.measure ? (own ? !own.content.isLimit : null) : scope.wantsMore,
    facts: factsOf(desk, {
      measure,
      result: both.result,
      period: span,
      periodName,
      dateField: date?.name ?? null,
      isComplete: reported?.isComplete ?? true,
      comparedName: chosen.name,
      calculation:
        now && then && change
          ? {
              en: `${now.en} − ${then.en} = ${signed(change.en)}${share ? ` (${signed(percent(share))})` : ""}`,
              ar: `${now.ar} − ${then.ar} = ${signed(change.ar)}${share ? ` (${signed(percent(share))})` : ""}`,
            }
          : { en: "One of the two has no value.", ar: "واحد منهم مالوش قيمة." },
    }),
  };

  /** From the one total to the other. Exact: the lines have to come to what the total has changed by. */
  function stepsOf(): CompareView["steps"] {
    const all = toDecimal(total.change.value ?? "");
    const changes = rows.flatMap(({ label, change: own }) => {
      const value = own.value === null ? null : toDecimal(own.value);
      return value ? [{ label, value }] : [];
    });
    const isWhole =
      measure.op !== "avg" &&
      all !== null &&
      changes.length === rows.length &&
      compare(
        changes.reduce((sum, { value }) => add(sum, value), ZERO),
        all,
      ) === 0;
    const moved = changes.filter(({ value }) => value.units !== 0n);
    if (!isWhole || moved.length < 2) return null;
    const shown = moved.length > STEPS ? moved.slice(0, STEPS - 1) : moved;
    const rest = subtract(
      all,
      shown.reduce((sum, { value }) => add(sum, value), ZERO),
    );
    return [
      { kind: "start", label: null, figure: total.previous },
      ...shown.map(({ label, value }) => ({
        ...{ kind: "change" as const, label },
        figure: { value: toText(value), unit },
      })),
      ...(shown.length < moved.length
        ? [{ kind: "others" as const, label: null, figure: { value: toText(rest), unit } }]
        : []),
      { kind: "end", label: null, figure: total.current },
    ];
  }

  function driverOf(): CompareView["driver"] {
    const found =
      measure.op === "avg" || !field
        ? null
        : driversOf(
            rows.map(({ label, previous, current, change: own }) => ({
              name: label,
              figure: { previous, current, change: own, changePercent: own },
            })),
          );
    const [most] = found?.most ?? [];
    if (!found || !most || !field) return null;
    const say = (value: Decimal) => amountIn(toText(absolute(value)), unit);
    const went = (value: Decimal) =>
      value.units > 0n ? { en: "up", ar: "زيادة" } : { en: "down", ar: "نقص" };
    const names = (lines: typeof found.most) => {
      const all = lines.slice(0, 3).map((line) => labelOf(field, line.name));
      return {
        en: WORDS.en.list(all.map(({ en }) => en)),
        ar: WORDS.ar.list(all.map(({ ar }) => ar)),
      };
    };
    const [first, size] = [names(found.most), say(most.change)];
    const [other] = found.against;
    const second = other && {
      ...{ name: names(found.against), size: say(other.change), went: went(other.change) },
    };
    return {
      en: `${first.en} made the biggest difference: ${went(most.change).en} ${size.en}${second ? `. ${second.name.en} went the other way: ${second.went.en} ${second.size.en}` : ""}.`,
      ar: `أكبر فرق كان من ${first.ar}: ${went(most.change).ar} ${size.ar}${second ? `. و${second.name.ar} في الاتجاه التاني: ${second.went.ar} ${second.size.ar}` : ""}.`,
    };
  }

  function betweenPeriods() {
    if (!reported || !date || !span) return null;
    const previous = chosen?.baseline === "year_before" ? reported.yearBefore : reported.compared;
    const draft = { compare: { field: date.name, current: span, previous } };
    const result = desk.run(summary([], [measure], draft));
    const all = groupsOf(result)[0]?.figures.m1;
    if (!all || !("current" in all)) return null;
    const lines = groupsOf(
      desk.run(summary([{ field: field?.name }], [measure], { ...draft, limit: ROWS })),
    );
    return {
      result,
      total: totalIn(all),
      rows: sorted(
        lines.flatMap(({ by: [label = null], figures }) => {
          const figure = figures.m1;
          return figure && "current" in figure
            ? [{ label, ...changeIn(figure.previous, figure.current) }]
            : [];
        }),
      ),
    };
  }

  /** The same days in two versions. What a line of one of them lacks is nothing there, and not a loss of knowledge. */
  function betweenFiles() {
    const older = desk.previousVersion === null ? null : desk.earlier(desk.previousVersion);
    const then = older && dateIn(older.profile, scope.dateField);
    if (!older || (span && !then) || unitOf(older.profile, measure) !== unit || !field) return null;
    if (!breakdownsIn(older.profile).some(({ name }) => name === field.name)) return null;
    const own = { where: during(date, span) };
    const past = { where: during(then ?? undefined, span) };
    const [now_, before] = [totalOf(desk, measure, own.where), totalOf(older, measure, past.where)];
    if (!now_ || !before) return null;
    const group = (one: Desk, where: object[]) =>
      groupsOf(one.run(summary([{ field: field.name }], [measure], { where, limit: ROWS })));
    const [lines, earlier] = [group(desk, own.where), group(older, past.where)];
    const labels = [...new Set([...lines, ...earlier].map(({ by: [label = null] }) => label))];
    const of = (all: typeof lines, label: string | boolean | null): Figure => {
      const figure = all.find(({ by: [one = null] }) => one === label)?.figures.m1;
      return figure && "value" in figure ? figure : { value: null, reason: "no_records", unit };
    };
    const change = changeIn(before.figure, now_.figure);
    return {
      result: now_.result,
      total: { ...change, changePercent: shareOf(before.figure, now_.figure) },
      rows: sorted(
        labels.map((label) => ({ label, ...changeIn(of(earlier, label), of(lines, label)) })),
      ),
    };
  }

  function changeIn(previous: Figure, current: Figure) {
    const [before, after] = [amountOf(previous), amountOf(current)];
    const isTotal = measure.op !== "avg";
    // A group that had no records at all brought nothing to a total, so its change is all of what it has now. To an average it says nothing.
    const isKnown =
      (before && after) ||
      (isTotal &&
        (before || after) &&
        [previous, current].every(
          ({ value, reason }) => value !== null || reason === "no_records",
        ));
    const difference = isKnown ? subtract(after ?? ZERO, before ?? ZERO) : null;
    return {
      previous: figureOf(previous),
      current: figureOf(current),
      change: difference
        ? { value: toText(difference), unit }
        : ({ value: null, unit, reason: "no_values" } satisfies DatasetFigure),
    };
  }
}

const totalIn = ({ previous, current, change, changePercent }: Comparison) => ({
  previous: figureOf(previous),
  current: figureOf(current),
  change: figureOf(change),
  changePercent: figureOf(changePercent),
});
/** From zero, or from something below it, a percentage says nothing. */
function shareOf(previous: Figure, current: Figure): DatasetFigure {
  const [before, after] = [amountOf(previous), amountOf(current)];
  const share =
    before && after && before.units > 0n ? divide(times100(subtract(after, before)), before) : null;
  return share
    ? { value: toText(share.value), unit: "%", ...(share.rounded && { rounded: true as const }) }
    : { value: null, unit: "%", reason: "zero_denominator" };
}
const times100 = ({ units, scale }: Decimal): Decimal => ({ units: units * 100n, scale });

/** The largest change first, whichever way it went. Of two that are the same, by name, so that the order never jumps. */
function sorted(rows: CompareView["rows"]): CompareView["rows"] {
  const sizeOf = ({ change }: CompareView["rows"][number]) =>
    absolute((change.value === null ? null : toDecimal(change.value)) ?? ZERO);
  return rows.toSorted(
    (one, other) =>
      compare(sizeOf(other), sizeOf(one)) || String(one.label).localeCompare(String(other.label)),
  );
}

/** The line that changed most, in words. Null if nothing did. */
export function biggestChange({ rows }: CompareView): CompareView["rows"][number] | null {
  const [first] = rows;
  return first?.change.value && first.change.value !== "0" ? first : null;
}
export const sayAgainst = (name: Phrase): Phrase => ({
  en: `against ${name.en}`,
  ar: `مقابل ${name.ar}`,
});
