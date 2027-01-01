import type { FocusPeriod, GoalPeriod, Phrase } from "@myside/contracts";
import { WORDS } from "../dataset-api/answer-words.js";
import { daysLater, periodsBeside, wholePeriod, type Span } from "../datasets/calendar.js";

/*
 * Which month, quarter or year something is about, and whether all of it is there. The records show how far they go, and never that nothing is
 * missing. So a period is complete only once the person has said so, whatever the last record and the clock of this computer say.
 */

const DAY_MS = 86_400_000;
export const daysIn = ({ from, to }: Span) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;

/** What the person has said about how complete the data is. */
export interface Coverage {
  /** Everything up to this day is there. */
  through: string | null;
  /** The end of a period that they have called incomplete, so that nobody asks again. */
  notYet: string | null;
}
export const UNKNOWN_COVERAGE: Coverage = { through: null, notYet: null };

/** "Q4 2026" is shorter than "the fourth quarter of 2026", and can begin a sentence. */
export function sayPeriod(span: Span): Phrase {
  const quarter = [1, 2, 3, 4].find((one) => {
    const whole = wholePeriod(`${span.from.slice(0, 4)}-Q${one}`);
    return whole?.from === span.from && whole.to === span.to;
  });
  const isInOneMonth = span.from.slice(0, 7) === span.to.slice(0, 7) && span.from !== span.to;
  const words = WORDS.en.period(span);
  return {
    en:
      quarter !== undefined
        ? `Q${quarter} ${span.from.slice(0, 4)}`
        : isInOneMonth
          ? // "1 to 15 December 2026" says the month once.
            words.replace(/^(\d+) \p{L}+ \d{4} to /u, "$1 to ")
          : words,
    ar: WORDS.ar.period(span),
  };
}

/** The month, quarter or year that a day is in. */
export function periodAround(day: string, every: GoalPeriod): Span {
  const [year = "", month = "01"] = day.split("-");
  const text =
    every === "year"
      ? year
      : every === "month"
        ? `${year}-${month}`
        : `${year}-Q${Math.ceil(Number(month) / 3)}`;
  return wholePeriod(text) ?? { from: day, to: day };
}

export interface Reported {
  /** As far as there are records. */
  span: Span;
  /** All of it. */
  whole: Span;
  /** As many days of the one before, or all of it if this one is complete. */
  compared: Span;
  yearBefore: Span;
  isComplete: boolean;
  /** How much of it is there for certain, in days. Null if nobody has said it. */
  confirmedDays: number | null;
}

const LATEST: FocusPeriod = { kind: "latest" };
/** Null for "the latest complete one" while no period is known to be complete. */
export function resolvePeriod(
  period: FocusPeriod = LATEST,
  every: GoalPeriod,
  range: Span,
  today: string,
  { through }: Coverage,
): Reported | null {
  const whole = wholeOf();
  if (!whole) return null;
  const isComplete = through !== null && whole.to <= through;
  const span =
    isComplete || range.to >= whole.to || range.to < whole.from
      ? whole
      : { from: whole.from, to: range.to };
  const beside = periodsBeside(whole);
  const isShort = span.to !== whole.to;
  const asLong = (other: Span): Span => {
    const end = daysLater(other.from, daysIn(span) - 1);
    return isShort && end < other.to ? { from: other.from, to: end } : other;
  };
  return {
    ...{ span, whole, isComplete },
    compared: asLong(beside.before),
    yearBefore: asLong(beside.yearBefore),
    confirmedDays:
      through === null || through < whole.from
        ? null
        : daysIn({ from: whole.from, to: isComplete ? whole.to : through }),
  };

  function wholeOf(): Span | null {
    if (period.kind === "fixed") return { from: period.from, to: period.to };
    if (period.kind === "latest") {
      // Plans for later are in some tables. The latest period is one that has begun.
      const last = range.to < today || today < range.from ? range.to : today;
      return periodAround(last, every);
    }
    if (through === null) return null;
    const last = periodAround(through, every);
    return last.to <= through ? last : periodsBeside(last).before;
  }
}

/** The periods that a table reaches over, the latest first. */
export function periodsOf(range: Span, every: GoalPeriod, most: number): Span[] {
  const all: Span[] = [];
  let next = periodAround(range.to, every);
  while (next.to >= range.from && all.length < most) {
    all.push(next);
    next = periodsBeside(next).before;
  }
  return all;
}
