import type { DatasetFigure, GoalProgress, GoalView, Phrase } from "@myside/contracts";
import { asSaid, percent } from "../dataset-api/answer-words.js";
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
import {
  absolute,
  amountOf,
  during,
  factsOf,
  figureOf,
  groupsOf,
  summary,
  totalOf,
  type Desk,
  type Of,
} from "./desk.js";
import { amountIn, breakdownsIn, dateIn, EVERY, goalName, shortName, unitOf } from "./measures.js";
import { daysIn, resolvePeriod, sayPeriod, type Reported } from "./periods.js";
import { fileChangeOf } from "./watching.js";

/* How far a goal is. A result is only called final where the person has confirmed that all records of the period are there. */

const ZERO = ofInteger(0);
const HUNDRED = 100n;
const MOST_PARTS = 8;
const times100 = ({ units, scale }: Decimal): Decimal => ({ units: units * HUNDRED, scale });

export function periodOfGoal(
  desk: Desk,
  { content, basis }: Pick<Of<"goal"> | Of<"flag">, "content" | "basis">,
): Reported | null {
  const range = dateIn(desk.profile, basis?.dateField)?.range;
  return range
    ? resolvePeriod(content.period, content.every, range, desk.today, desk.coverage)
    : null;
}

/** Null if there is no amount to measure. `target` is one that somebody tries: nothing that is stored changes. */
export function progressOf(desk: Desk, item: Of<"goal">, target?: string): GoalProgress | null {
  const { id, content, basis, watch } = item;
  const { measure, isLimit } = content;
  const { profile } = desk;
  const date = dateIn(profile, basis?.dateField);
  const reported = periodOfGoal(desk, item);
  const wanted = toDecimal(target ?? content.target);
  if (!date || !reported || !wanted || wanted.units <= 0n) return null;
  const { span, whole, isComplete, confirmedDays } = reported;
  const found = totalOf(desk, measure, during(date, span));
  const actual = amountOf(found?.figure);
  // Without any value there is no result, and that is not zero.
  if (!found || !actual) return null;
  const unit = unitOf(profile, measure);
  const apart = absolute(subtract(wanted, actual));
  const share = divide(times100(actual), wanted)?.value ?? ZERO;
  const total = daysIn(whole);
  const pace =
    isComplete || confirmedDays === null ? null : Math.round((confirmedDays / total) * 1000) / 10;
  const isPast = compare(actual, wanted) >= 0;
  const isOver = compare(actual, wanted) > 0;
  const reachedShare = Number(toText(share));
  const status = statusOf();
  const figure = (value: Decimal): DatasetFigure => ({ value: toText(value), unit });
  const name = sayPeriod(span);
  const left = confirmedDays === null ? 0 : total - confirmedDays;
  const perDay = (value: Decimal, days: number) => {
    const daily = days > 0 && measure.op !== "avg" ? divide(value, ofInteger(days)) : null;
    return daily && amountIn(toText(asSaid(daily.value)), unit);
  };
  const [amount, goal] = [amountIn(toText(actual), unit), amountIn(toText(wanted), unit)];
  const comparison = against();
  return {
    itemId: id,
    title: titleOf(item, desk),
    actual: figure(actual),
    target: figure(wanted),
    apart: figure(apart),
    reached: { value: toText(roundTo(share, 1)), unit: "%" },
    evenPace: pace,
    status,
    text: sayGoal(status, {
      ...{ isLimit, isComplete, left },
      apart: amountIn(toText(apart), unit),
      period: name,
      isExact: apart.units === 0n,
      needed: status === "behind" || status === "on_pace" ? perDay(apart, left) : null,
      soFar: confirmedDays === null ? null : perDay(actual, confirmedDays),
    }),
    comparison,
    fileChange: fileChangeOf(desk, watch, measure, span, basis?.dateField, name),
    facts: factsOf(desk, {
      measure,
      result: found.result,
      period: span,
      periodName: name,
      dateField: date.name,
      isComplete,
      comparedName: comparison?.name ?? null,
      calculation: {
        en: `${amount.en} ÷ ${goal.en} = ${percent(toText(share))}`,
        ar: `${amount.ar} ÷ ${goal.ar} = ${percent(toText(share))}`,
      },
    }),
  };

  function statusOf(): GoalProgress["status"] {
    if (isLimit) {
      if (isOver) return "exceeded";
      if (isComplete) return "kept";
      return pace === null ? "open" : reachedShare > pace ? "behind" : "on_pace";
    }
    if (isPast) return "reached";
    if (isComplete) return "missed";
    return pace === null ? "open" : reachedShare >= pace ? "on_pace" : "behind";
  }

  /** As many days of the period before, if the records reach back to it. */
  function against(): GoalProgress["comparison"] {
    const { compared } = reported as Reported;
    const reach = date?.range?.from;
    if (!reach || reach > compared.to) return null;
    const result = desk.run(
      summary([], [measure], {
        compare: { field: date.name, current: span, previous: compared },
      }),
    );
    const both = groupsOf(result)[0]?.figures.m1;
    if (!both || !("current" in both) || both.previous.value === null) return null;
    return {
      name: sayPeriod(compared),
      previous: figureOf(both.previous),
      change: figureOf(both.change),
      changePercent: figureOf(both.changePercent),
    };
  }
}

export function titleOf({ content }: Pick<Of<"goal">, "content">, { profile }: Desk): Phrase {
  const { measure, every, isLimit, period } = content;
  const name = shortName(measure, profile);
  // One that was set for a single month does not hold for every one.
  if (period?.kind === "fixed")
    return {
      en: `Your ${goalName(name.en)} ${isLimit ? "limit" : "target"}`,
      ar: `${isLimit ? "حدّ" : "هدف"} ${name.ar}`,
    };
  return {
    en: `Your ${EVERY[every].adverb} ${goalName(name.en)} ${isLimit ? "limit" : "target"}`,
    ar: `${isLimit ? "حدّ" : "هدف"} ${name.ar} كل ${EVERY[every].ar}`,
  };
}

/** A goal with what each part has brought to it. The parts and what is left over are always the whole. */
export function goalView(
  desk: Desk,
  item: Of<"goal">,
  chosenBy: string | null,
  target?: string,
): GoalView | null {
  const progress = progressOf(desk, item, target);
  const reported = periodOfGoal(desk, item);
  if (!progress || !reported) return null;
  const { measure, period } = item.content;
  const unit = unitOf(desk.profile, measure);
  const date = dateIn(desk.profile, item.basis?.dateField);
  const field = breakdownsIn(desk.profile).find(({ name }) => name === chosenBy);
  const actual = toDecimal(progress.actual.value ?? "") ?? ZERO;
  const groups =
    field && measure.op !== "avg"
      ? groupsOf(
          desk.run(
            summary([{ field: field.name }], [measure], {
              where: during(date, reported.span),
              sort: [{ measure: "m1", direction: "desc" }],
              limit: 200,
            }),
          ),
        )
      : [];
  const parts = groups.flatMap(({ by, figures }) => {
    const value = amountOf(figures.m1);
    return value ? [{ label: by[0] ?? null, value }] : [];
  });
  // A share of a whole says something only while nothing is below zero.
  const areParts = actual.units > 0n && parts.every(({ value }) => value.units >= 0n);
  const shown = parts.slice(0, MOST_PARTS);
  const rest = subtract(
    actual,
    shown.reduce((sum, { value }) => add(sum, value), ZERO),
  );
  return {
    progress,
    by: shown.length > 0 ? (field?.name ?? null) : null,
    contributors: shown.map(({ label, value }) => {
      const share = areParts ? divide(times100(value), actual) : null;
      return {
        label,
        value: { value: toText(value), unit },
        share: share && { value: toText(roundTo(share.value, 1)), unit: "%" },
      };
    }),
    remainder: shown.length > 0 && rest.units !== 0n ? { value: toText(rest), unit } : null,
    savedTarget: target === undefined ? null : { value: item.content.target, unit },
    periodKind: period?.kind ?? "latest",
  };
}

interface GoalWords {
  isLimit: boolean;
  isComplete: boolean;
  apart: Phrase;
  period: Phrase;
  isExact: boolean;
  /** Days of the period that nobody has confirmed. */
  left: number;
  needed: Phrase | null;
  soFar: Phrase | null;
}
function sayGoal(status: GoalProgress["status"], words: GoalWords): Phrase {
  const { isLimit, isComplete, apart, period, isExact, left, needed, soFar } = words;
  const days = {
    en: `${left} ${left === 1 ? "day" : "days"}`,
    ar: left === 1 ? "يوم واحد" : `${left} يوم`,
  };
  const yet = isComplete ? { en: "", ar: "" } : { en: " so far", ar: " لحد دلوقتي" };
  /** What an even pace would take. It is a division, and no forecast. */
  const pace =
    needed && soFar
      ? {
          en: ` That ${isLimit ? "leaves" : "takes"} ${needed.en} a day. Until then it was ${soFar.en}.`,
          ar: ` ده ${isLimit ? "يسيب" : "محتاج"} ${needed.ar} في اليوم. لحد كده كان ${soFar.ar}.`,
        }
      : { en: "", ar: "" };
  switch (status) {
    case "open":
      return isLimit
        ? {
            en: `${apart.en} still left of your limit.`,
            ar: `فاضل ${apart.ar} من حدّك لحد دلوقتي.`,
          }
        : { en: `${apart.en} still to go.`, ar: `فاضل ${apart.ar} لحد دلوقتي.` };
    case "on_pace":
      return isLimit
        ? {
            en: `${apart.en} left of your limit, for ${days.en}.`,
            ar: `فاضل ${apart.ar} من حدّك لـ ${days.ar}.`,
          }
        : {
            en: `${apart.en} to go with ${days.en} left, ahead of an even pace.`,
            ar: `فاضل ${apart.ar} و ${days.ar}، وإنت سابق المعدل المنتظم.`,
          };
    case "behind":
      return isLimit
        ? {
            en: `${apart.en} left of your limit, for ${days.en}.${pace.en}`,
            ar: `فاضل ${apart.ar} من حدّك لـ ${days.ar}.${pace.ar}`,
          }
        : {
            en: `${apart.en} to go with ${days.en} left.${pace.en}`,
            ar: `فاضل ${apart.ar} و ${days.ar}.${pace.ar}`,
          };
    case "reached":
      return isExact
        ? {
            en: `${period.en} is exactly on target${yet.en}.`,
            ar: `${period.ar} على الهدف بالظبط${yet.ar}.`,
          }
        : { en: `${apart.en} above it${yet.en}.`, ar: `أعلى منه بـ ${apart.ar}${yet.ar}.` };
    case "missed":
      return { en: `${apart.en} short.`, ar: `ناقص ${apart.ar}.` };
    case "kept":
      return isExact
        ? {
            en: `${period.en} is exactly at your limit.`,
            ar: `${period.ar} عند حدّك بالظبط.`,
          }
        : {
            en: `${period.en} stayed ${apart.en} under your limit.`,
            ar: `${period.ar} أقل من حدّك بـ ${apart.ar}.`,
          };
    case "exceeded":
      return {
        en: `${period.en} is ${apart.en} over your limit${yet.en}.`,
        ar: `${period.ar} فوق حدّك بـ ${apart.ar}${yet.ar}.`,
      };
  }
}
