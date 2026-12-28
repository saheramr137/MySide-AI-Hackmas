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
