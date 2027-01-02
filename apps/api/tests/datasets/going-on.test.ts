import { describe, expect, it } from "vitest";
import { goingOn } from "../../src/modules/datasets/going-on.js";
import { profileFor } from "../../src/modules/datasets/engine.js";
import { asksForAdvice, asksForTarget, rankLeftOut } from "../../src/modules/datasets/parts.js";
import { checkPlan } from "../../src/modules/datasets/plan.js";
import { studio } from "../focus/tables.js";

/* What a next question keeps of the answer before. The table is about lessons, and no rule here knows that. */

const profile = profileFor(studio);
const DAYS = { field: "Day", op: "between", from: "2026-11-01", to: "2026-11-30" };
const MONA = { field: "Coach", op: "equals", value: "Mona" };
const planOf = (where: object[], more: object = {}) =>
  checkPlan(
    {
      kind: "summary",
      dataset: profile.dataset,
      where,
      groupBy: [{ field: "Room" }],
      measures: [{ as: "total", op: "sum", field: "Income (EGP)" }],
      ...more,
    },
    profile,
  );
const next = (text: string, where: object[] = [], more: object = {}) =>
  goingOn(planOf(where, more), {
    ...{ profile, previousPlan: planOf([DAYS, MONA]), today: "2027-01-02" },
    ...{ turns: [{ from: "person", text }], isShared: () => true },
  }).where;

describe("what stays of the answer before", () => {
  it.each([
    "Which room brought most of that amount?",
    "Group those records by room",
    "أنهي أوضة جابت أكتر حاجة من المبلغ ده؟",
    "وريني السجلات دي حسب الأوضة",
  ])("is everything for: %s", (text) => expect(next(text)).toEqual([DAYS, MONA]));

  it.each([
    "And by room?",
    "What about rooms in the same period?",
    "Which room was first that month?",
    "حسب الأوضة في الشهر ده",
    "طب وحسب الأوضة؟",
  ])("is the time for: %s", (text) => expect(next(text)).toEqual([DAYS]));

  it.each([
    "Which room has the highest income?",
    "And by room over all time?",
    "And by room in October 2026?",
    "وريني الأوض كلها",
    "وكل الشهور؟",
  ])("is nothing for: %s", (text) => expect(next(text)).toEqual([]));

  it("is no second condition on what has one now", () => {
    const KARIM = { field: "Coach", op: "equals", value: "Karim" };
    expect(next("And Karim's part of that amount?", [KARIM])).toEqual([KARIM, DAYS]);
  });

  it("is the month beside it, whatever month the model has taken", () => {
    const october = { ...DAYS, from: "2026-10-01", to: "2026-10-31" };
    expect(next("And the month before that?", [DAYS])).toEqual([october]);
    expect(next("والشهر اللي قبله؟")).toEqual([october]);
    const december = { ...DAYS, from: "2026-12-01", to: "2026-12-31" };
    expect(next("and the following month?")).toEqual([december]);
    // A quarter beside a month is no month beside it.
    expect(next("Which room was best in the previous quarter?", [december])).toEqual([december]);
  });
});

describe("what else one text asks", () => {
  const said = (text: string) => [{ from: "person" as const, text }];
  it("is a target of their own, and not a column or a limit in a condition", () => {
    const target = (text: string, columns: string[] = []) => asksForTarget(said(text), columns);
    expect(target("What did I spend, and am I within my budget?")).toBe(true);
    expect(target("صرفت كام وفاضلي كام من ميزانيتي؟")).toBe(true);
    expect(target("Total by room in November")).toBe(false);
    expect(target("Show my Budget by room", ["Budget"])).toBe(false);
  });
  it("is advice only where somebody asks what to do", () => {
    expect(asksForAdvice(said("Which costs should I reduce?"))).toBe(true);
    expect(asksForAdvice(said("أقلل إيه من المصاريف؟"))).toBe(true);
    expect(asksForAdvice(said("Which room has the most reductions?"))).toBe(false);
  });
  it("is which one was the most, if only a total is planned", () => {
    const total = planOf([DAYS], { groupBy: [] });
    const TEXT = "How much was it in November? And which room was the highest?";
    expect(rankLeftOut(total, said(TEXT))).toBe("And which room was the highest");
    expect(rankLeftOut(planOf([DAYS]), said(TEXT))).toBeNull();
    expect(rankLeftOut(total, said("How much was it in November?"))).toBeNull();
  });
});
