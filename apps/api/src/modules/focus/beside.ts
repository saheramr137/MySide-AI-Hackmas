import type {
  AnswerText,
  Facts,
  FocusContent,
  FocusMeasure,
  GoalProgress,
  Phrase,
} from "@myside/contracts";
import { wholePeriod, type Span } from "../datasets/calendar.js";
import { monthsNamed } from "../datasets/grounding.js";
import { compare, ofInteger, toDecimal } from "../datasets/decimal.js";
import type { Measure, Plan, SummaryPlan } from "../datasets/plan.js";
import { shownPeriod } from "../datasets/pointing.js";
import type { DatasetProfile } from "../datasets/profile.js";
import type { Desk, Of } from "./desk.js";
import { amountIn, isSame, planMeasure, shortName } from "./measures.js";
import { periodAround, sayPeriod } from "./periods.js";
import { progressOf } from "./progress.js";

/*
 * A question about the data that also asks how the result is beside a target or a limit of their own. What they have set is theirs alone and stays on
 * the server, so no model is told about it: the code puts one sentence under the answer, calculated in the same way as on their page.
 */

const measureIn = (measures: readonly Measure[]): FocusMeasure | null => {
  for (const measure of measures) {
    const { op, field } =
      measure.op === "share" ? measure.of : measure.op === "ratio" ? measure.of : measure;
    if (op === "sum" || op === "avg" || op === "count") return { op, field: field ?? null };
  }
  return null;
};

/** The one sentence. It says for which period, and what the amount is where the answer above is about something else. */
export function besideTarget(desk: Desk, plan: Plan): AnswerText {
  const { profile } = desk;
  const own = desk.of("goal");
  const measure = plan.kind === "summary" ? measureIn(plan.measures) : null;
  const fitting = own.filter(({ content }) => measure && isSame(content.measure, measure));
  const period = shownPeriod(plan, profile);
  const found = (fitting.length > 0 ? fitting : own)
    .map((item) => at(item, period))
    .toSorted((one, other) => Number(other.isHere) - Number(one.isHere))[0];
  const progress = found && progressOf(desk, found.item);
  if (!found || !progress) return [NOTHING_SET];

  const { content } = found.item;
  const { actual, target, apart, facts } = progress;
  const [amount, size, goal] = [actual, apart, target].map(({ value, unit }) =>
    amountIn(value ?? "0", unit),
  ) as [Phrase, Phrase, Phrase];
  const { isComplete } = facts;
  const { period: whole } = wholeOf(facts, content);
  const when = whole ? sayPeriod(whole) : facts.periodName;
  const beside = compare(
    toDecimal(actual.value ?? "0") ?? ofInteger(0),
    toDecimal(target.value ?? "0") ?? ofInteger(0),
  );
  const isOnlyPeriod = period !== null && plan.where.length === 1;
  const isSaid = found.isHere && isOnlyPeriod && fitting.length > 0;
  const name = shortName(content.measure, profile);
  const yet = isComplete ? { en: "", ar: "" } : { en: " so far", ar: " لحد دلوقتي" };
  const start: Phrase = isSaid
    ? { en: "", ar: "" }
    : {
        en: `${name.en} in ${when.en} comes to ${amount.en}. `,
        ar: `${name.ar} في ${when.ar} وصل ${amount.ar}. `,
      };
  const text = sentence();
  return [{ kind: "target", text: { en: start.en + text.en, ar: start.ar + text.ar } }];

  function sentence(): Phrase {
    if (content.isLimit) {
      if (beside === 0)
        return {
          en: `That is exactly the limit of ${goal.en} that you set for ${when.en}${yet.en}.`,
          ar: `ده بالظبط الحد اللي حددته لـ ${when.ar}: ${goal.ar}${yet.ar}.`,
        };
      return beside > 0
        ? {
            en: `That is ${size.en} over the limit of ${goal.en} that you set for ${when.en}${yet.en}.`,
            ar: `كده عديت الحد اللي حددته لـ ${when.ar} (${goal.ar}) بـ ${size.ar}${yet.ar}.`,
          }
        : {
            en: `You have ${size.en} left of the ${goal.en} limit that you set for ${when.en}${yet.en}.`,
            ar: `لسه فاضلك ${size.ar} من الحد اللي حددته لـ ${when.ar} (${goal.ar})${yet.ar}.`,
          };
    }
    if (beside === 0)
      return {
        en: `That is exactly the target of ${goal.en} that you set for ${when.en}${yet.en}.`,
        ar: `ده بالظبط الهدف اللي حددته لـ ${when.ar}: ${goal.ar}${yet.ar}.`,
      };
    return beside > 0
      ? {
          en: `That is ${size.en} above the target of ${goal.en} that you set for ${when.en}${yet.en}.`,
          ar: `كده فوق الهدف اللي حددته لـ ${when.ar} (${goal.ar}) بـ ${size.ar}${yet.ar}.`,
        }
      : {
          en: `That is ${size.en} short of the target of ${goal.en} that you set for ${when.en}${yet.en}.`,
          ar: `لسه ناقص ${size.ar} على الهدف اللي حددته لـ ${when.ar} (${goal.ar})${yet.ar}.`,
        };
  }
}

/** What they have set for the one month that a text names. Null if it names none, or several. */
export function targetsIn(
  desk: Desk,
  text: string,
): { period: Span; found: GoalProgress[] } | null {
  const [month, ...others] = new Set(monthsNamed(text));
  const range = desk.date?.range;
  if (month === undefined || others.length > 0 || !range) return null;
  const two = String(month).padStart(2, "0");
  const named = /(?<!\d)(?:19|20)\d{2}(?!\d)/.exec(text)?.[0];
  const own = desk.of("goal");
  const set = own.flatMap(({ content: { period } }) =>
    period?.kind === "fixed" && period.from.slice(5, 7) === two ? [period.from.slice(0, 4)] : [],
  );
  // Without a year the one that they have set something for, or else the latest in which there are records.
  const last =
    Number(range.to.slice(0, 4)) - (`${range.to.slice(0, 4)}-${two}` <= range.to ? 0 : 1);
  const period = wholePeriod(`${named ?? set.toSorted().at(-1) ?? last}-${two}`);
  if (!period) return null;
  const found = own.flatMap((item) => {
    const here = at(item, period);
    const progress = here.isHere ? progressOf(desk, here.item) : null;
    return progress ? [progress] : [];
  });
  return { period, found };
}
export const notSetFor = (period: Span): Phrase => {
  const when = sayPeriod(period);
  return {
    en: `You have not set a target or a limit for ${when.en}. This is what you have set:`,
    ar: `ما حددتش هدف أو حد لـ ${when.ar}. ده اللي حددته:`,
  };
};

/** One that holds for every month is looked at for the month of the answer. One for a certain month stays what it is. */
function at(
  item: Of<"goal">,
  period: { from: string; to: string } | null,
): { item: Of<"goal">; isHere: boolean } {
  const { content } = item;
  if (!period) return { item, isHere: false };
  const isLike = (span: { from: string; to: string }) =>
    span.from === period.from && span.to === period.to;
  if (content.period?.kind === "fixed") return { item, isHere: isLike(content.period) };
  if (!isLike(periodAround(period.from, content.every))) return { item, isHere: false };
  const { from, to } = period;
  return {
    item: { ...item, content: { ...content, period: { kind: "fixed", from, to } } },
    isHere: true,
  };
}

const NOTHING_SET: AnswerText[number] = {
  kind: "note",
  text: {
    en: "You have not told me a target or a limit for this, so I can't say how it compares.",
    ar: "ما قلتليش على هدف أو حد لده، فمقدرش أقول هو فين منه.",
  },
};

/**
 * What an answer about the person's own page was about, as a plan: the same amount and the same days. Whoever goes on with "and what was most of
 * that?" means these. It can only name what the person may use, and it is checked again each time.
 */
export function scopeBehind(
  { dataset }: DatasetProfile,
  { period, dateField }: Pick<Facts, "period" | "dateField">,
  measure: FocusMeasure,
): SummaryPlan | null {
  if (!period || dateField === null) return null;
  return {
    kind: "summary",
    dataset: { id: dataset.id, version: dataset.version },
    where: [{ field: dateField, op: "between", from: period.from, to: period.to }],
    groupBy: [],
    measures: [planMeasure(measure, "total") as Measure],
    sort: [],
    limit: 50,
  };
}
/** Of several, the one for the month that was named comes first. */
/** All of the month, quarter or year that a target is for, also where the records do not reach its end yet. */
export const wholeOf = (
  facts: Pick<Facts, "period" | "dateField">,
  { every, period }: Extract<FocusContent, { kind: "goal" }>,
): Pick<Facts, "period" | "dateField"> => ({
  dateField: facts.dateField,
  period:
    period?.kind === "fixed"
      ? { from: period.from, to: period.to }
      : facts.period && periodAround(facts.period.from, every),
});
export const isAbout = (facts: Pick<Facts, "period">, months: readonly number[]): boolean =>
  facts.period !== null &&
  facts.period.from.slice(0, 7) === facts.period.to.slice(0, 7) &&
  months.includes(Number(facts.period.from.slice(5, 7)));
