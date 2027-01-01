import type { DatasetFigure, ExceptionsView, FileChange, FlagOp, Phrase } from "@myside/contracts";
import { isolated, percent } from "../dataset-api/answer-words.js";
import {
  add,
  compare,
  divide,
  ofInteger,
  roundTo,
  subtract,
  toDecimal,
  toText,
  type Decimal,
} from "../datasets/decimal.js";
import type { FieldProfile } from "../datasets/profile.js";
import {
  amountOf,
  capital,
  countWords,
  during,
  factsOf,
  fieldNamed,
  groupsOf,
  labelOf,
  type Desk,
  type Of,
} from "./desk.js";
import { dateIn, describeFocus, limitOf, sayOp, unitOf } from "./measures.js";
import { sayPeriod } from "./periods.js";
import { lengthWord } from "./words.js";
import { periodOfGoal } from "./progress.js";
import { watchNow } from "./watching.js";

/* Records that somebody wants to see: those over a limit of theirs. What has no value is counted on its own, and never as if it were fine. */

const MOST_VALUES = 12;
const BINS = 8;
const FILTER: Record<FlagOp, string> = {
  more_than: "more_than",
  at_least: "at_least",
  less_than: "less_than",
  at_most: "at_most",
};
export const isOver = (op: FlagOp, value: Decimal, limit: Decimal): boolean => {
  const order = compare(value, limit);
  return {
    more_than: order > 0,
    at_least: order >= 0,
    less_than: order < 0,
    at_most: order <= 0,
  }[op];
};
export const flagFilter = (field: string, op: FlagOp, value: string): object => ({
  ...{ field, op: FILTER[op], value },
});

/** Fewer than this are no pattern. */
const FEWEST = 5;
const HALF_OF_ALL = 0.5;
const CLEARLY_MORE = 1.3;
/** In percent, with one digit after the point. */
function partOf(part: number, whole: number): DatasetFigure {
  const share = whole > 0 ? divide(ofInteger(part * 100), ofInteger(whole)) : null;
  return share
    ? { value: toText(roundTo(share.value, 1)), unit: "%" }
    : { value: null, unit: "%", reason: "zero_denominator" };
}

interface Counts {
  exceptions: number;
  known: number;
  unknown: number;
}
function countIn(desk: Desk, field: string, op: FlagOp, value: string, where: object[]): Counts {
  const count = (more: object[]) => {
    const figure = groupsOf(
      desk.run({
        kind: "summary",
        where: [...where, ...more],
        measures: [
          { as: "m1", op: "count" },
          { as: "m2", op: "count", field },
        ],
      }),
    )[0]?.figures;
    return [figure?.m1, figure?.m2].map((one) => Number(toText(amountOf(one) ?? ofInteger(0))));
  };
  const [all = 0, known = 0] = count([]);
  const [exceptions = 0] = count([flagFilter(field, op, value)]);
  return { exceptions, known, unknown: all - known };
}

/** `value` is a limit that somebody tries: the stored rule stays as it is. */
export function exceptionsView(
  desk: Desk,
  item: Of<"flag">,
  value = item.content.value,
): ExceptionsView | null {
  const { id, content, basis, watch } = item;
  const { field: name, op, by } = content;
  const field = fieldNamed(desk, name);
  const date = dateIn(desk.profile, basis?.dateField);
  const reported = periodOfGoal(desk, item);
  const limit = toDecimal(value);
  if (!field || !date || !reported || !limit) return null;
  const { span, compared, isComplete } = reported;
  const where = during(date, span);
  const counts = countIn(desk, name, op, value, where);
  const { exceptions, known, unknown } = counts;
  if (known + unknown === 0) return null;
  const unit = unitOf(desk.profile, { op: "sum", field: name });
  const periodName = sayPeriod(span);
  const own = nameFor(desk, name);
  const words = limitOf({ ...content, value, unit }, own.name, own.length);
  const rate = known > 0 ? divide(ofInteger(exceptions * 100), ofInteger(known)) : null;
  const before = previous();
  const groups = by === null ? [] : groupsBy(by);
  const title: Phrase = {
    en: `${words.en} in ${periodName.en}`,
    ar: `${words.ar} في ${periodName.ar}`,
  };
  const result = desk.run({
    kind: "summary",
    where,
    measures: [{ as: "m1", op: "count", field: name }],
  });
  return {
    itemId: id,
    title,
    rule: describeFocus({ ...content, value, unit }, desk.profile),
    field: name,
    value: { value, unit },
    savedValue: value === content.value ? null : { value: content.value, unit },
    ...{ exceptions, known, unknown },
    rate: rate
      ? { value: toText(roundTo(rate.value, 1)), unit: "%" }
      : { value: null, unit: "%", reason: "zero_denominator" },
    text: sayCounts(counts, isComplete),
    ...{ by, groups },
    concentration: concentrationIn(groups),
    distribution: distributionOf(desk, field, where, op, limit),
    comparison: before,
    fileChange: fileChange(),
    facts: factsOf(desk, {
      measure: { op: "count", field: null },
      title: { en: `Records with ${words.en}`, ar: `السجلات اللي فيها ${words.ar}` },
      result,
      period: span,
      periodName,
      dateField: date.name,
      isComplete,
      comparedName: before?.name ?? null,
      filters: [words],
      calculation: {
        en: `${exceptions} ÷ ${known} with a known ${isolated(name)}${rate ? ` = ${percent(toText(rate.value))}` : ""}`,
        ar: `${exceptions} ÷ ${known} فيهم ${isolated(name)} معروف${rate ? ` = ${percent(toText(rate.value))}` : ""}`,
      },
    }),
  };

  function groupsBy(division: string): ExceptionsView["groups"] {
    const measures = [
      { as: "m1", op: "count" },
      { as: "m2", op: "count", field: name },
    ];
    const plan = { kind: "summary", groupBy: [{ field: division }], measures, limit: 200 };
    const all = groupsOf(desk.run({ ...plan, where }));
    const over = groupsOf(desk.run({ ...plan, where: [...where, flagFilter(name, op, value)] }));
    const number = (figure: Parameters<typeof amountOf>[0]) =>
      Number(toText(amountOf(figure) ?? ofInteger(0)));
    return all
      .map(({ by: [label = null], figures }) => {
        const own = over.find((one) => one.by[0] === label);
        const [here, knownHere] = [number(own?.figures.m1), number(figures.m2)];
        return {
          label,
          exceptions: here,
          known: knownHere,
          unknown: number(figures.m1) - knownHere,
          rate: partOf(here, knownHere),
          share: partOf(here, exceptions),
        };
      })
      .toSorted(
        (one, other) =>
          other.exceptions - one.exceptions ||
          other.known - one.known ||
          String(one.label).localeCompare(String(other.label)),
      );
  }

  /**
   * One line can have many of them because it has many records. So it is only called a concentration if its part of the exceptions is clearly larger than
   * its part of the records.
   */
  function concentrationIn(lines: ExceptionsView["groups"]): ExceptionsView["concentration"] {
    const [first, second] = lines;
    const division = by === null ? undefined : fieldNamed(desk, by);
    if (!first || !second || !division || first.label === null) return null;
    if (exceptions < FEWEST || first.exceptions === second.exceptions) return null;
    const others = { exceptions: exceptions - first.exceptions, known: known - first.known };
    if (others.known === 0 || first.known === 0) return null;
    const [share, part] = [first.exceptions / exceptions, first.known / known];
    if (share < HALF_OF_ALL && share * lines.length < 2) return null;
    if (share < part * CLEARLY_MORE) return null;
    const elsewhere = partOf(others.exceptions, others.known);
    const name = labelOf(division, first.label);
    const [all, rateHere, rateThere] = [first.share, first.rate, elsewhere].map(({ value }) =>
      percent(value ?? "0"),
    );
    return {
      ...{ label: first.label, rate: first.rate, share: first.share, elsewhere },
      text: {
        en: `${name.en} has ${first.exceptions} of the ${exceptions}, which is ${all} of all of them. Of its own ${first.known} known values ${rateHere} are ${sayOp(op).en} the limit, against ${rateThere} elsewhere.`,
        ar: `${name.ar} عنده ${first.exceptions} من الـ ${exceptions}، يعني ${all} منهم كلهم. ومن ${first.known} قيمة معروفة عنده، ${rateHere} ${sayOp(op).ar} الحد، مقابل ${rateThere} في الباقي.`,
      },
    };
  }

  function previous(): ExceptionsView["comparison"] {
    const reach = date?.range?.from;
    if (!reach || reach > compared.to) return null;
    const then = countIn(desk, name, op, value, during(date, compared));
    return then.known === 0
      ? null
      : { name: sayPeriod(compared), exceptions: then.exceptions, known: then.known };
  }

  function fileChange(): FileChange | null {
    const { earlier: version, isNew } = watchNow(watch, desk.version);
    if (version === null) return null;
    const older = desk.earlier(version);
    const then = older && dateIn(older.profile, basis?.dateField);
    const isSame =
      older &&
      then &&
      fieldNamed(older, name)?.can.filter.includes("more_than") &&
      unitOf(older.profile, { op: "sum", field: name }) === unit;
    if (!isSame) {
      return {
        ...{ earlierVersion: version, earlier: null, change: null, isNew },
        text: {
          en: "Your earlier file can't be compared with this one, because the column, its unit or its days are not the same.",
          ar: "الملف السابق مش ممكن يتقارن بده، لأن العمود أو وحدته أو الأيام مختلفة.",
        },
      };
    }
    const was = countIn(older, name, op, value, during(then, span));
    if (was.known + was.unknown === 0) {
      return {
        ...{ earlierVersion: version, earlier: null, change: null, isNew },
        text: {
          en: `Your earlier file had no records of ${periodName.en}.`,
          ar: `الملف السابق مكانش فيه سجلات لـ ${periodName.ar}.`,
        },
      };
    }
    const difference = exceptions - was.exceptions;
    return {
      earlierVersion: version,
      earlier: { value: String(was.exceptions), unit: null },
      change: { value: String(difference), unit: null },
      text:
        difference === 0 && was.known === known
          ? {
              en: `The same as in your earlier file: ${was.exceptions} of ${was.known}.`,
              ar: `زي الملف السابق بالظبط: ${was.exceptions} من ${was.known}.`,
            }
          : {
              en: `It was ${was.exceptions} of ${was.known} in your earlier file.`,
              ar: `كان ${was.exceptions} من ${was.known} في الملف السابق.`,
            },
      isNew: isNew && (difference !== 0 || was.known !== known),
    };
  }
}

function sayCounts({ exceptions, known, unknown }: Counts, isComplete: boolean): Phrase {
  const yet = isComplete ? { en: "", ar: "" } : { en: " so far", ar: " لحد دلوقتي" };
  const gap =
    unknown === 0
      ? { en: "", ar: "" }
      : {
          en: ` ${countWords(unknown).en} ${unknown === 1 ? "has" : "have"} no value, so nobody can tell.`,
          ar: ` ${countWords(unknown).ar} من غير قيمة، فمحدش يقدر يحكم.`,
        };
  if (known === 0)
    return { en: `No record has a value${yet.en}.`, ar: `مفيش سجل فيه قيمة${yet.ar}.` };
  return {
    en: `${exceptions === 0 ? "None" : exceptions} of ${known} with a known value${yet.en}.${gap.en}`,
    ar: `${exceptions === 0 ? "ولا واحد" : exceptions} من ${known} فيهم قيمة معروفة${yet.ar}.${gap.ar}`,
  };
}

/** What the person calls a column, with the length of time that it is in: "delivery duration" in days. */
export function nameFor(desk: Desk, field: string): { name: string; length: string | null } {
  const meaning = desk.of("meaning").find(({ content }) => content.field === field)?.content;
  return meaning
    ? { name: capital(meaning.means), length: lengthWord(field) }
    : { name: field, length: null };
}

/** How often each value is there. With many values, ranges that begin and end at the limit, so that none is on both sides of it. */
function distributionOf(
  desk: Desk,
  field: FieldProfile,
  where: object[],
  op: FlagOp,
  limit: Decimal,
): ExceptionsView["distribution"] {
  const { name } = field;
  const isHeld = (where_: object[]) =>
    groupsOf(
      desk.run({
        kind: "summary",
        where: where_,
        measures: [{ as: "m1", op: "count", field: name }],
      }),
    )[0]?.figures.m1;
  if (field.can.group) {
    const result = desk.run({
      kind: "summary",
      groupBy: [{ field: name }],
      measures: [{ as: "m1", op: "count" }],
      where: [...where, { field: name, op: "is_present" }],
      limit: MOST_VALUES,
    });
    if (result?.kind === "summary" && result.total <= MOST_VALUES) {
      return result.groups
        .flatMap(({ by: [value], figures }) => {
          const number = typeof value === "string" ? toDecimal(value) : null;
          const count = Number(toText(amountOf(figures.m1) ?? ofInteger(0)));
          return number ? [{ number, count }] : [];
        })
        .toSorted((one, other) => compare(one.number, other.number))
        .map(({ number, count }) => ({
          ...{ from: toText(number), to: toText(number), count },
          isException: isOver(op, number, limit),
        }));
    }
  }
  const ends = groupsOf(
    desk.run({
      kind: "summary",
      where,
      measures: [
        { as: "low", op: "min", field: name },
        { as: "high", op: "max", field: name },
      ],
    }),
  )[0]?.figures;
  const [low, high] = [amountOf(ends?.low), amountOf(ends?.high)];
  if (!low || !high) return [];
  const step = niceStep(Number(toText(subtract(high, low))) / BINS);
  const edges: Decimal[] = [limit];
  while (edges.length < BINS * 3 && compare(edges[0] ?? limit, low) > 0)
    edges.unshift(subtract(edges[0] ?? limit, step));
  while (edges.length < BINS * 3 && compare(edges.at(-1) ?? limit, high) < 0)
    edges.push(add(edges.at(-1) ?? limit, step));
  // "More than 4" and "at most 4" belong to ranges that include their end, the others to those that include their beginning.
  const isUpTo = op === "more_than" || op === "at_most";
  return edges.slice(1).flatMap((to, index) => {
    const from = edges[index];
    if (!from) return [];
    const bounds = isUpTo
      ? [
          { field: name, op: index === 0 ? "at_least" : "more_than", value: toText(from) },
          { field: name, op: "at_most", value: toText(to) },
        ]
      : [
          { field: name, op: "at_least", value: toText(from) },
          {
            field: name,
            op: index === edges.length - 2 ? "at_most" : "less_than",
            value: toText(to),
          },
        ];
    const count = Number(toText(amountOf(isHeld([...where, ...bounds])) ?? ofInteger(0)));
    const middle = divide(add(from, to), ofInteger(2))?.value ?? to;
    return [{ from: toText(from), to: toText(to), count, isException: isOver(op, middle, limit) }];
  });
}
/** 1, 2 or 5 and zeros, so that people can read the ranges. */
function niceStep(rough: number): Decimal {
  if (!(rough > 0) || !Number.isFinite(rough)) return ofInteger(1);
  const exponent = Math.floor(Math.log10(rough));
  const base = rough / 10 ** exponent;
  const nice = base <= 1 ? 1 : base <= 2 ? 2 : base <= 5 ? 5 : 10;
  return toDecimal((nice * 10 ** exponent).toFixed(Math.max(0, -exponent))) ?? ofInteger(1);
}
