import type { Briefing, FocusContent } from "@myside/contracts";
import { BriefingSchema } from "@myside/contracts";
import { describe, expect, it } from "vitest";
import type { Access } from "../../src/modules/datasets/engine.js";
import { makeBriefing } from "../../src/modules/focus/briefing.js";
import { openDesk } from "../../src/modules/focus/desk.js";
import { open } from "../datasets/examples.js";
import { clinic, plants, studio } from "./tables.js";

/*
 * What somebody finds when they come back. Every expected number was added up by hand from the few records in `tables.ts`.
 * November: income 600, profit 120. December: income 480, profit 72.
 */

const sum = (field: string) => ({ op: "sum" as const, field });
const [INCOME, PROFIT] = [sum("Income (EGP)"), sum("Profit (EGP)")];
const metrics = (...measures: ReturnType<typeof sum>[]): FocusContent => ({
  kind: "metrics",
  measures,
});
const goal = (target: string, more: object = {}): FocusContent => ({
  ...{ kind: "goal", measure: PROFIT, target, every: "month", isLimit: false },
  ...more,
});
/** The clock of the computer. Nothing counts as complete because of it. */
const AFTER = "2027-01-04";
const make = (contents: readonly FocusContent[], access: Access = studio) =>
  makeBriefing(
    openDesk(
      access,
      contents.map((content, index) => ({ id: String(index), content })),
      AFTER,
    ),
  );
const coverage = (through: string): FocusContent => ({ kind: "coverage", through, open: null });
/** As far as the person has confirmed that all records are there. Null if they have not said it. */
function brief(
  contents: readonly FocusContent[],
  through: string | null = "2026-12-31",
  access: Access = studio,
): Briefing {
  const made = make([...contents, ...(through === null ? [] : [coverage(through)])], access);
  if (!made) throw new Error("no briefing");
  return BriefingSchema.parse(made.briefing);
}
const plain = (text: string) => text.replace(/[\u2066-\u2069]/g, "");
const textsOf = ({ observations }: Briefing) =>
  observations.map(({ kind, text }) => `${kind}: ${plain(text.en)}`);

describe("a briefing", () => {
  const all = brief([metrics(PROFIT, INCOME), goal("100")]);

  it("names the latest period with records, and the one before", () => {
    expect(all).toMatchObject({
      ...{ every: "month", isComplete: true, lastRecord: "2026-12-31" },
      period: { from: "2026-12-01", to: "2026-12-31" },
      compared: { from: "2026-11-01", to: "2026-11-30" },
      name: { en: "December 2026" },
      comparedName: { en: "November 2026" },
    });
  });

  it("has what matters in the order of the person, with its change", () => {
    expect(
      all.metrics.map(({ title, current, comparison }) => [
        plain(title.en),
        current.value,
        current.unit,
        comparison?.previous.value,
        comparison?.change.value,
        comparison?.isGood,
      ]),
    ).toEqual([
      ["Total Profit", "72", "EGP", "120", "-48", false],
      // Nobody has said whether more income is what they want.
      ["Total Income", "480", "EGP", "600", "-120", null],
    ]);
  });

  it("says what fell and what rose, and what each part keeps, the most telling first", () => {
    // Blue had 90 in November and has 36. Green had 20 and has 26. Together that is 48 less.
    expect(all.insight).toMatchObject({ kind: "change", tone: "risk", view: "compare" });
    expect([all.insight?.text.en, all.insight?.reason.en].map((one) => plain(one ?? ""))).toEqual([
      "Blue fell most: Profit down 54 EGP (60%) against November 2026.",
      "That is more than the whole change: in all it fell by 48 EGP, and others went the other way.",
    ]);
    expect(textsOf(all)).toEqual([
      "fact: For every 100 EGP of Income, Blue has 30 EGP of Profit, the most, and Red 10 EGP.",
      // 36 of 72.
      "fact: Blue alone makes up 50% of Profit in December 2026.",
      "opportunity: Green grew most: Profit up 6 EGP (30%) against November 2026.",
    ]);
    expect(plain(all.observations[0]?.next?.text.en ?? "")).toMatch(
      /^How much Profit comes with each 1 EGP of Income, by \w+\?$/,
    );
  });

  it("offers only questions that have an answer", () => {
    const made = make([metrics(PROFIT)]);
    const { briefing, insights } = made ?? { insights: [] };
    const known = insights.map(({ id }) => id);
    const offered = [
      ...(briefing?.metrics ?? []).map(({ next }) => next.id),
      ...(briefing?.observations ?? []).flatMap(({ next }) => next?.id ?? []),
      ...(briefing?.insight?.next ? [briefing.insight.next.id] : []),
      ...(briefing?.actions ?? []).map(({ id }) => id),
      ...(briefing?.pictures ?? []).map(({ id }) => id),
    ];
    expect(offered.length).toBeGreaterThan(6);
    expect(offered.filter((id) => !known.includes(id))).toEqual([]);
  });

  it("gives no reasons, forecasts or advice", () => {
    for (const language of ["en", "ar"] as const) {
      const words = [
        all.headline,
        ...all.goals.map(({ text }) => text),
        ...all.observations.map(({ text }) => text),
      ].map((text) => text[language]);
      expect(words.join("\n")).not.toMatch(
        /because|due to|caused|will |expect|forecast|should|recommend|try to|بسبب|متوقع|لازم|ننصح/i,
      );
    }
  });
});

it("says until when something has risen, because the month above it can be another one", () => {
  const months = [
    ["2026-09-10", 100],
    ["2026-10-10", 200],
    ["2026-11-10", 300],
    ["2026-12-10", 350],
  ] as const;
  const rising = open({
    ...{ id: "rising", tenantId: "t1", version: 1, columns: ["Day", "Room", "Income (EGP)"] },
    rows: months.flatMap(([day, amount]) => [
      [day, "Blue", `EGP ${amount}`],
      [day, "Green", `EGP ${amount}`],
    ]),
  });
  const steps = (through: string | null) =>
    textsOf(brief([metrics(INCOME)], through, rising)).filter((text) => text.includes("in a row"));
  // December may not be over, so it is not counted, although the page shows it.
  expect(steps(null)).toEqual([
    "fact: Total Income has risen 2 months in a row, up to November 2026.",
  ]);
  expect(steps("2026-12-31")).toEqual([
    "fact: Total Income has risen 3 months in a row, up to December 2026.",
  ]);
});

it("says what is a risk only if the person has said which way they want it to go", () => {
  // A rising cost is no opportunity, and no column says that it is a cost.
  const told = brief([metrics(PROFIT)]);
  expect(told.observations.length).toBeGreaterThan(1);
  expect(told.observations.every(({ kind }) => kind === "fact")).toBe(true);
  expect(told.metrics[0]?.comparison?.isGood).toBeNull();
});

describe("a goal", () => {
  const first = (contents: FocusContent, through?: string | null, access?: Access) => {
    const [found] = brief([contents], through, access).goals;
    if (!found) throw new Error("no goal");
    return { ...found, text: plain(found.text.en) };
  };

  it("that was missed says by how much", () => {
    expect(first(goal("100"))).toMatchObject({
      ...{ status: "missed", evenPace: null },
      actual: { value: "72", unit: "EGP" },
      target: { value: "100", unit: "EGP" },
      apart: { value: "28", unit: "EGP" },
      reached: { value: "72", unit: "%" },
      text: "28 EGP short.",
    });
  });

  it("is open until somebody says that the month is complete, whatever the last record and the clock say", () => {
    expect(first(goal("100"), null)).toMatchObject({
      ...{ status: "open", evenPace: null, text: "28 EGP still to go." },
      facts: { isComplete: false },
    });
    expect(first(goal("50"), null)).toMatchObject({
      ...{ status: "reached", text: "22 EGP above it so far." },
    });
    expect(first(goal("100", { isLimit: true }), "2026-11-30")).toMatchObject({
      ...{ status: "open", text: "28 EGP still left of your limit." },
    });
  });

  it("that was reached says that", () => {
    expect(first(goal("60"))).toMatchObject({ status: "reached", reached: { value: "120" } });
    expect(first(goal("72"))).toMatchObject({
      ...{ status: "reached", text: "December 2026 is exactly on target." },
    });
  });

  it("in a month that is confirmed up to a day is measured against an even pace, and with as many days of the month before", () => {
    // Up to 15 December: 36 + 6 + 20 = 62 after 15 of 31 days. Up to 15 November: 110.
    const { dataset } = studio;
    const until = (count: number): Access => ({
      ...studio,
      dataset: { ...dataset, rows: dataset.rows.slice(0, count) },
    });
    const running = brief([metrics(PROFIT), goal("100")], "2026-12-15", until(7));
    expect(running).toMatchObject({
      ...{ isComplete: false, name: { en: "1 to 15 December 2026" } },
      period: { from: "2026-12-01", to: "2026-12-15" },
      compared: { from: "2026-11-01", to: "2026-11-15" },
      goals: [
        { status: "on_pace", evenPace: 48.4, actual: { value: "62" }, apart: { value: "38" } },
      ],
      metrics: [{ current: { value: "62" }, comparison: { previous: { value: "110" } } }],
    });
    // 58 in 16 days.
    expect(first(goal("120"), "2026-12-05", until(6))).toMatchObject({
      ...{ status: "on_pace", actual: { value: "42" } },
    });
    expect(first(goal("400"), "2026-12-15", until(7))).toMatchObject({
      status: "behind",
      text: "338 EGP to go with 16 days left. That takes 21.13 EGP a day. Until then it was 4.13 EGP.",
    });
  });

  it("that is a limit is good below it", () => {
    expect(first(goal("100", { isLimit: true }))).toMatchObject({
      ...{ status: "kept", text: "December 2026 stayed 28 EGP under your limit." },
    });
    expect(first(goal("50", { isLimit: true }))).toMatchObject({
      ...{ status: "exceeded", text: "December 2026 is 22 EGP over your limit." },
    });
    const limited = brief([metrics(PROFIT), goal("50", { isLimit: true })]);
    // Less of it is what they want, so a fall is no risk.
    expect(limited.metrics[0]?.comparison?.isGood).toBe(true);
    // So what rose is the one to look at, although it is small and the total went well.
    expect(limited.insight).toMatchObject({ tone: "risk", kind: "change" });
    expect(plain(limited.insight?.text.en ?? "")).toMatch(/^Green grew most/);
    expect(plain(limited.insight?.reason.en ?? "")).toBe(
      "The total does not show it: in all it fell by 48 EGP.",
    );
  });

  it("for a quarter or a year has a period of its own", () => {
    expect(first(goal("200", { every: "quarter" }))).toMatchObject({
      ...{ actual: { value: "192" }, status: "missed", reached: { value: "96" } },
    });
  });
});

describe("two people with the same records", () => {
  it("get different pages", () => {
    const one = brief([metrics(PROFIT, INCOME), goal("100"), { kind: "look", prefer: "charts" }]);
    const other = brief([
      metrics(INCOME),
      { kind: "breakdown", field: "Coach" },
      { kind: "look", prefer: "tables" },
    ]);
    expect(one.headline.en).not.toBe(other.headline.en);
    expect(one.pictures.map(({ title }) => plain(title.en))).toEqual([
      "Total Profit by month",
      "Total Profit by Room",
      "Total Profit by Coach",
      "Total Income by Room",
    ]);
    expect(other.pictures.map(({ title }) => plain(title.en))).toEqual([
      "Total Income by Coach",
      "Total Income by Room",
      "Income by month",
    ]);
    expect(other.pictures.every(({ displays }) => displays[0] === "table")).toBe(true);
    expect(other.goals).toEqual([]);
  });
});

describe("any other table", () => {
  it("has its own columns, units and days", () => {
    const made = brief(
      [metrics(sum("Fee (USD)")), { ...goal("1000"), measure: sum("Fee (USD)") } as FocusContent],
      "2026-12-31",
      clinic,
    );
    // 100 + 110 + … + 150 in November, and 160 + … + 210 in December.
    expect(made.metrics[0]).toMatchObject({
      ...{ current: { value: "1110", unit: "USD" }, comparison: { previous: { value: "750" } } },
    });
    expect(made.goals[0]).toMatchObject({ status: "reached", apart: { value: "110" } });
  });

  it("without days has its totals, and compares with nothing", () => {
    const made = brief([metrics(sum("Sold for"))], null, plants);
    expect(made).toMatchObject({
      ...{ period: null, compared: null, lastRecord: null, goals: [] },
      // 5 + 6 + … + 12
      metrics: [{ current: { value: "68", unit: "EUR" }, comparison: null }],
    });
    expect(made.pictures.length).toBeGreaterThan(0);
  });

  it("is not compared with a time from which it has no records", () => {
    const year = brief([goal("100", { every: "year" })]);
    expect(year).toMatchObject({
      compared: null,
      comparedName: null,
      metrics: [{ comparison: null }],
    });
    expect(textsOf(year).join()).not.toMatch(/grew|fell/);
  });
});

describe("nothing", () => {
  it("is made for somebody who has said nothing about their data, or only about columns that are gone", () => {
    for (const contents of [
      [],
      [{ kind: "answers", length: "short" } as const],
      [metrics(sum("Gone"))],
      [{ kind: "breakdown", field: "Gone" } as const],
    ]) {
      expect(make(contents)).toBeNull();
    }
  });
});
