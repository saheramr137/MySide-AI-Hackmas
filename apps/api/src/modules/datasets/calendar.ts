import { isDay } from "./read.js";

/*
 * Days that follow from today. The model names them, and the code calculates them.
 */

const DAY_MS = 24 * 60 * 60 * 1_000;

export interface Span {
  from: string;
  to: string;
}

/** The day in this time zone, such as "2026-03-15". */
export function dayIn(timeZone: string, now: Date): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((one) => one.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** "today", "today-30" or "today+7" as a day. Anything else stays as it is. */
export function resolveDay(value: string, today: string): string {
  const match = /^today(?:([+-])(\d{1,5}))?$/.exec(value.trim().toLowerCase());
  if (!match) return value;
  const days = Number(`${match[1] ?? "+"}${match[2] ?? "0"}`);
  return new Date(Date.parse(`${today}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

const DAY_LENGTH = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const pad = (value: number) => String(value).padStart(2, "0");

/** All days of "2026-11", "2026-Q4", "2026-H2" or "2026". Null for anything else, also for a single day. */
export function wholePeriod(text: string): Span | null {
  const [, digits, part, number, month] =
    /^((?:19|20)\d{2})(?:-(?:([QH])([1-4])|(\d{2})))?$/.exec(text.trim()) ?? [];
  if (digits === undefined) return null;
  const year = Number(digits);
  const length = part === "Q" ? 3 : part ? 6 : month ? 1 : 12;
  const first = month ? Number(month) : (Number(number ?? 1) - 1) * length + 1;
  const last = first + length - 1;
  if (first < 1 || last > 12) return null;
  return { from: `${year}-${pad(first)}-01`, to: `${year}-${pad(last)}-${DAY_LENGTH(year, last)}` };
}

const partsOf = (day: string) => day.split("-").map(Number) as [number, number, number];
/** Whole months stay whole, so that the month before March has all days of February. */
const monthsLater = (day: string, count: number, isEnd: boolean) => {
  const [year, month, date] = partsOf(day);
  const at = new Date(Date.UTC(year, month - 1 + count, 1));
  const length = DAY_LENGTH(at.getUTCFullYear(), at.getUTCMonth() + 1);
  return `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}-${pad(isEnd ? length : Math.min(date, length))}`;
};
export const daysLater = (day: string, count: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);

/** How many whole months a period has, or null if it does not begin and end with one. */
function monthsIn({ from, to }: Span): number | null {
  const [firstYear, firstMonth, firstDay] = partsOf(from);
  const [lastYear, lastMonth, lastDay] = partsOf(to);
  if (firstDay !== 1 || lastDay !== DAY_LENGTH(lastYear, lastMonth)) return null;
  return (lastYear - firstYear) * 12 + lastMonth - firstMonth + 1;
}

/** The periods next to one, just as long, and the same one a year earlier. */
export function periodsBeside(span: Span): Record<"before" | "after" | "yearBefore", Span> {
  const months = monthsIn(span);
  const days = Math.round((Date.parse(span.to) - Date.parse(span.from)) / DAY_MS) + 1;
  const moved = (times: number): Span =>
    months === null
      ? { from: daysLater(span.from, times * days), to: daysLater(span.to, times * days) }
      : {
          from: monthsLater(span.from, times * months, false),
          to: monthsLater(span.to, times * months, true),
        };
  return {
    before: moved(-1),
    after: moved(1),
    yearBefore: {
      from: monthsLater(span.from, -12, false),
      to: monthsLater(span.to, -12, months !== null),
    },
  };
}

/** The months, quarters and years around today, whole. */
export function periodsAround(today: string): Record<string, Span> {
  if (!isDay(today)) throw new Error("today must be a day such as 2026-01-31");
  const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1];
  const quarter = month - (month % 3);
  const text = (time: number) => new Date(time).toISOString().slice(0, 10);
  const months = (start: number, length: number): Span => ({
    from: text(Date.UTC(year, start, 1)),
    to: text(Date.UTC(year, start + length, 0)),
  });
  return {
    thisMonth: months(month, 1),
    lastMonth: months(month - 1, 1),
    monthBeforeLast: months(month - 2, 1),
    thisQuarter: months(quarter, 3),
    lastQuarter: months(quarter - 3, 3),
    thisYear: months(0, 12),
    lastYear: months(-12, 12),
  };
}
