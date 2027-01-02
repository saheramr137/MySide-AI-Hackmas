import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AMOUNT,
  askTarget,
  byCategory,
  byItself,
  december,
  EXPENSES,
  mostFirst,
  setLimit,
  total,
  WARDS,
  type Talk,
} from "./expenses.js";
import { answerIn, plan, startTalk, textOf, type Answer } from "./talk.js";

/* What people have asked on the public page, with the plans that the model gave. Every number is checked by hand. */

let talk: Talk;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-02T09:00:00Z") });
});
afterEach(async () => {
  await talk.close();
  vi.useRealTimers();
});

const groupsIn = ({ result }: Answer) => {
  if (result.kind !== "summary") throw new Error("no summary");
  return result.groups.map(({ by, figures }) => [
    by[0],
    ...Object.values(figures).map((one) => {
      const figure = "current" in one ? one.current : one;
      const value =
        figure.value === null
          ? (figure.reason ?? "")
          : /\.\d{3}/.test(figure.value)
            ? Number(figure.value).toFixed(2)
            : figure.value;
      return `${value}${figure.unit ? ` ${figure.unit}` : ""}`;
    }),
  ]);
};
const methodsIn = ({ result }: Answer) => result.evidence.calculations.map(({ method }) => method);
/** 7800, 1502.10 and 680 of 9982.10. */
const SHARES = ["78.14 %", "15.05 %", "6.81 %"];

describe("what part of the whole something is", () => {
  beforeEach(async () => {
    talk = await startTalk(EXPENSES);
  });

  it("never shows the same amount twice and calls one of them a percentage", async () => {
    const answer = answerIn(
      await talk.ask(
        "Analyze my December 2026 expenses by category, rank them from highest to lowest, and show each category's percentage of my total spending.",
        plan({
          kind: "summary",
          where: [december],
          groupBy: [byCategory()],
          measures: [total(), { ...total("percentage") }],
          sort: mostFirst(),
        }),
      ),
    );
    expect(groupsIn(answer)).toEqual([
      ["Home", "7800 EGP", SHARES[0]],
      ["Food", "1502.1 EGP", SHARES[1]],
      ["Fun", "680 EGP", SHARES[2]],
    ]);
    expect(methodsIn(answer)).toEqual(["sum", "share_of_total"]);
    expect(answer.result.evidence.calculations[1]?.wholes).toMatchObject([
      { value: "9982.1", unit: "EGP", used: 3 },
    ]);
    expect(textOf(answer)).toMatch(/7,800 EGP for Home, 78\.1% of the total/);
    expect(textOf(answer)).toContain("1 record has no Amount and is not counted");
  });

  it("never divides an amount by itself", async () => {
    const answer = answerIn(
      await talk.ask(
        "What percentage of my total December 2026 spending does each category represent?",
        byItself,
      ),
    );
    expect(groupsIn(answer).map(([name, share]) => [name, share])).toEqual([
      ["Home", SHARES[0]],
      ["Food", SHARES[1]],
      ["Fun", SHARES[2]],
    ]);
    expect(textOf(answer)).toMatch(/Home is 78\.1% of .*9,982\.10 EGP/);
    expect(textOf(answer, "ar")).toMatch(/Home .*78\.1%.*9,982\.10 جنيه/);
  });

  it("adds the share where the model has forgotten it, also in Arabic", async () => {
    const answer = answerIn(
      await talk.ask(
        "قسملي مصاريف ديسمبر 2026 حسب البند، وكل بند بيمثل كام في المية من إجمالي مصاريفي؟",
        plan({
          kind: "summary",
          where: [december],
          groupBy: [byCategory("البند")],
          measures: [total()],
          sort: mostFirst(),
        }),
      ),
    );
    expect(groupsIn(answer).map((line) => line[2])).toEqual(SHARES);
    expect(answer.language).toBe("ar");
  });

  it("takes the whole before it cuts the lines off", async () => {
    const answer = answerIn(
      await talk.ask(
        "Show only the top category in December 2026 and its share of the total.",
        plan({
          kind: "summary",
          where: [december],
          groupBy: [byCategory()],
          measures: [total(), { as: "part", op: "share", of: { op: "sum", field: AMOUNT } }],
          sort: mostFirst(),
          limit: 1,
        }),
      ),
    );
    expect(groupsIn(answer)).toEqual([["Home", "7800 EGP", SHARES[0]]]);
  });

  it("asks of everything where only one part is named", async () => {
    const answer = answerIn(
      await talk.ask(
        "What percentage of my total December 2026 spending is Home?",
        plan({
          kind: "summary",
          where: [december, { field: "Category", op: "equals", value: "Home", said: "Home" }],
          measures: [{ as: "part", op: "share", of: { op: "sum", field: AMOUNT } }],
        }),
      ),
    );
    expect(groupsIn(answer)).toEqual([[undefined, SHARES[0]]]);
  });

  it("leaves a real ratio as it is", async () => {
    const answer = answerIn(
      await talk.ask(
        "How much did I spend per record in December 2026?",
        plan({
          kind: "summary",
          where: [december],
          measures: [
            {
              as: "per_record",
              op: "ratio",
              of: { op: "sum", field: AMOUNT },
              per: { op: "count" },
            },
          ],
        }),
      ),
    );
    expect(groupsIn(answer)).toEqual([[undefined, "3327.37 EGP"]]);
  });
});

describe("a whole of another kind", () => {
  it("divides hours and records of a ward as well", async () => {
    talk = await startTalk(WARDS);
    const answer = answerIn(
      await talk.ask(
        "What share of all nurse hours did each ward have in October 2026?",
        plan({
          kind: "summary",
          where: [{ field: "Started", op: "equals", value: "2026-10" }],
          groupBy: [{ field: "Ward", said: "ward", names: ["ward"] }],
          measures: [
            { as: "hours", op: "sum", field: "Nurse hours", asked: "whole" },
            { as: "share", op: "share", of: { op: "count" } },
          ],
          sort: [{ by: "hours", direction: "desc" }],
        }),
      ),
    );
    expect(groupsIn(answer)).toEqual([
      ["South", "50", "33.33 %"],
      ["North", "30", "33.33 %"],
      ["East", "20", "33.33 %"],
    ]);
  });
});

describe("going on from an answer", () => {
  beforeEach(async () => {
    talk = await startTalk(EXPENSES);
    await setLimit(talk);
  });

  const FIRST = "هو أنا كنت محدد ميزانية كام لشهر ديسمبر؟ وفاضلي منها كام؟";
  const SECOND = "طب وإيه أكتر بند صرفت عليه من المبلغ ده؟ وبيمثل كام في المية من إجمالي مصاريفي؟";
  /** What the model gave: every month, because nobody had told it about December. */
  const everything = plan({
    kind: "summary",
    groupBy: [byCategory("بند")],
    measures: [total()],
    sort: mostFirst(),
  });

  it("stays in the month of a limit that was asked for", async () => {
    const first = await talk.ask(FIRST, askTarget(FIRST));
    expect(first).toMatchObject({ kind: "focus", about: "goal", language: "ar" });
    if (first.kind !== "focus") return;
    expect(first.lines[0]?.ar).toMatch(/9,982\.10.*12,000/);

    const second = answerIn(await talk.ask(SECOND, everything));
    expect(groupsIn(second)[0]).toEqual(["Home", "7800 EGP", SHARES[0]]);
    expect(second.result.evidence.rows).toMatchObject({ used: 4 });
    expect(second.result.evidence.filters).toMatchObject([
      { field: "Date", op: "between", from: "2026-12-01", to: "2026-12-31" },
    ]);
  });

  it("forgets the month when the person starts over", async () => {
    await talk.ask(FIRST, askTarget(FIRST));
    talk.startAnew();
    const answer = answerIn(await talk.ask("إيه أكتر بند صرفت عليه؟", everything));
    expect(groupsIn(answer)[0]?.[1]).toBe("30720 EGP");
    // What was saved stays.
    expect(await talk.ask(FIRST, askTarget(FIRST))).toMatchObject({ about: "goal" });
  });
});
