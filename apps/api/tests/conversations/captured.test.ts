import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EXPENSES, setLimit, type Talk } from "./expenses.js";
import { answerIn, plan, startTalk, textOf, type Answer } from "./talk.js";

/*
 * What the real model has answered, word for word, in a live run that went wrong. Each was the first answer, and each says clearly what was meant. So
 * none of them may cost a second request.
 */

let talk: Talk;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-02T09:00:00Z") });
  talk = await startTalk(EXPENSES);
});
afterEach(async () => {
  await talk.close();
  vi.useRealTimers();
});

const AMOUNT = "Amount (EGP)";
const during = (month: string, last: number) => ({
  ...{ from: `2026-${month}-01`, field: "Date", op: "between", to: `2026-${month}-${last}` },
});
const grouped = {
  ...{ said: "category", field: "Category", orElse: [], names: ["category", "بند", "فئة"] },
};
const total = { field: AMOUNT, as: "total_amount", op: "sum" };
const most = [{ by: "total_amount", direction: "desc" }];
const sharesIn = ({ result }: Answer) =>
  result.kind === "summary"
    ? result.groups.map(({ by, figures }) => {
        const one = Object.values(figures).find(
          (figure) => !("current" in figure) && figure.unit === "%",
        );
        return [by[0], one && "value" in one ? Number(one.value).toFixed(2) : null];
      })
    : [];
const DECEMBER = [
  ["Home", "78.14"],
  ["Food", "15.05"],
  ["Fun", "6.81"],
];

describe("a plan that says what is meant and is not written as it should be", () => {
  const ANALYZE =
    "Analyze my December 2026 expenses by category, rank them from highest to lowest, and show each category's percentage of my total spending.";

  it("has a share that does not say of what, beside the one amount", async () => {
    const answer = answerIn(
      await talk.ask(
        ANALYZE,
        plan({
          measures: [
            { ...total, asked: "whole" },
            { as: "percentage", op: "share" },
          ],
          where: [during("12", 31)],
          sort: most,
          kind: "summary",
          groupBy: [grouped],
        }),
      ),
    );
    expect(sharesIn(answer)).toEqual(DECEMBER);
  });

  it("names the field twice, and a whole that is none", async () => {
    const answer = answerIn(
      await talk.ask(
        "What percentage of my total December 2026 spending does each category represent?",
        plan({
          groupBy: [grouped],
          measures: [
            {
              of: { field: AMOUNT, op: "sum" },
              as: "spending_share",
              beyond: ["Category"],
              op: "share",
              field: AMOUNT,
            },
          ],
          where: [during("12", 31)],
          kind: "summary",
          sort: [{ direction: "desc", by: "spending_share" }],
        }),
      ),
    );
    expect(sharesIn(answer)).toEqual(DECEMBER);
  });

  it.each([
    ["a divisor without a field", { per: { op: "sum" } }],
    ["a divisor in place of the amount", { per: { field: AMOUNT, op: "sum" } }],
    ["nothing at all", {}],
  ])("has %s in a share", async (_, more) => {
    await talk.ask(
      ANALYZE,
      plan({
        ...{ kind: "summary", where: [during("12", 31)], groupBy: [grouped], sort: most },
        measures: [total, { as: "share_of_total", op: "share", of: { op: "sum", field: AMOUNT } }],
      }),
    );
    const answer = answerIn(
      await talk.ask(
        "And by category in October 2026?",
        plan({
          ...{ kind: "summary", groupBy: [grouped], sort: most, where: [during("10", 31)] },
          measures: [total, { as: "share_of_total", op: "share", ...more }],
        }),
      ),
    );
    // 7500 and 1385.50 of 8885.50.
    expect(sharesIn(answer)).toEqual([
      ["Home", "84.41"],
      ["Food", "15.59"],
    ]);
  });

  it("has a count beside the amount, and a share that says which kind it is of", async () => {
    const answer = answerIn(
      await talk.ask(
        ANALYZE,
        plan({
          where: [during("12", 31)],
          sort: [{ direction: "desc", by: "total" }],
          groupBy: [grouped],
          measures: [
            { as: "total", field: AMOUNT, op: "sum" },
            { per: { op: "sum" }, op: "share", as: "share" },
            { op: "count", as: "count" },
          ],
          kind: "summary",
        }),
      ),
    );
    expect(sharesIn(answer)).toEqual(DECEMBER);
  });

  const COMPARE =
    "Compare my December 2026 spending with November 2026. Show the absolute difference and percentage change for each category and the overall total.";
  const compared = {
    kind: "summary",
    compare: {
      current: { to: "2026-12-31", from: "2026-12-01" },
      previous: { to: "2026-11-30", from: "2026-11-01" },
      field: AMOUNT,
    },
    groupBy: [grouped],
    measures: [{ field: AMOUNT, asked: "whole", as: "total_amount", op: "sum" }],
  };
  it.each([
    ["by the change", { direction: "desc", by: "change", of: "change" }, ["Fun", "Food"], "change"],
    [
      "by the field of the amount",
      { by: AMOUNT, of: "current", direction: "desc" },
      ["Home", "Food"],
      "current",
    ],
    [
      "by the earlier period",
      { by: "previous", direction: "desc" },
      ["Home", "Clothes"],
      "previous",
    ],
  ])("sorts %s without naming the one result", async (_, sort, first, of) => {
    const answer = answerIn(await talk.ask(COMPARE, plan({ ...compared, sort: [sort] })));
    if (answer.result.kind !== "summary") throw new Error("no summary");
    expect(answer.result.groups.slice(0, 2).map(({ by }) => by[0])).toEqual(first);
    expect(answer.sortedBy).toMatchObject({ by: "measure", name: "total_amount", of });
    expect(textOf(answer)).toMatch(/fell by 1,384\.30 EGP \(12\.2%\)/);
  });

  it("does not guess by which of two results it is sorted", async () => {
    const unclear = plan({
      ...{ ...compared, sort: [{ by: "change", of: "change", direction: "desc" }] },
      measures: [...compared.measures, { as: "average", op: "avg", field: AMOUNT }],
    });
    const response = await talk.ask(COMPARE, unclear, plan({ ...compared }));
    expect(answerIn(response).sortedBy).toBeNull();
  });

  it("is told exactly what is wrong if two amounts could be meant", async () => {
    const unclear = plan({
      ...{ kind: "summary", groupBy: [grouped], sort: most, where: [during("12", 31)] },
      measures: [total, { per: { op: "count" }, as: "share_of_total", op: "share" }],
    });
    const right = plan({
      ...{ kind: "summary", groupBy: [grouped], sort: most, where: [during("12", 31)] },
      measures: [total, { of: { op: "count" }, as: "share_of_total", op: "share" }],
    });
    const answer = answerIn(await talk.ask(ANALYZE, unclear, right));
    expect(sharesIn(answer).map(([, share]) => share)).toEqual(["50.00", "25.00", "25.00"]);
  });
});

describe("a limit of their own, asked for in their own words", () => {
  const BUDGET = "هو أنا كنت محدد ميزانية كام لشهر ديسمبر؟ وفاضلي منها كام؟";
  const NEXT = "طب وإيه أكتر بند صرفت عليه من المبلغ ده؟ وبيمثل كام في المية من إجمالي مصاريفي؟";
  /** As the model gave it: no days, because nobody had told it any. */
  const everything = plan({
    kind: "summary",
    measures: [
      { ...total, asked: "whole" },
      { op: "share", of: { op: "sum", field: AMOUNT }, as: "share_of_total", beyond: [] },
    ],
    sort: most,
    groupBy: [{ ...grouped, said: "بند" }],
  });

  it.each([
    [BUDGET, "ar"],
    ["فاضلي كام من ميزانية ديسمبر؟", "ar"],
    ["هل عديت الحد الأقصى اللي حددته لديسمبر؟", "ar"],
    ["What was my December budget, and how much of it is left?", "en"],
    ["Am I over my limit for December 2026?", "en"],
    ["How much is left of my budget?", "en"],
  ] as const)(
    "is answered from what is saved, and no model is asked: %s",
    async (text, language) => {
      await setLimit(talk);
      talk.tasks.length = 0;
      const answer = await talk.ask(text);
      expect(answer).toMatchObject({ kind: "focus", about: "goal", language });
      if (answer.kind !== "focus") return;
      expect(answer.lines[0]?.[language]).toMatch(/9,982\.10.*12,000.*2,017\.90/s);
      expect(talk.tasks).toEqual([]);
    },
  );

  it("says so if nothing is saved, or nothing for that month", async () => {
    const none = await talk.ask(BUDGET);
    expect(none).toMatchObject({ kind: "focus", about: "goal", language: "ar" });
    await setLimit(talk);
    const other = await talk.ask("فاضلي كام من ميزانية نوفمبر 2026؟");
    if (other.kind !== "focus") throw new Error("no answer about the limit");
    expect(other.lines[0]?.ar).toContain("نوفمبر 2026");
    expect(other.lines[0]?.ar).toMatch(/ما حددتش|ماحددتش/);
  });

  it("is not taken for that where the data is asked for as well", async () => {
    await setLimit(talk);
    const answer = await talk.ask(
      "صرفت كام في ديسمبر 2026 حسب البند، وفاضلي كام من ميزانيتي؟",
      plan({
        ...{ kind: "summary", where: [during("12", 31)], sort: most, measures: [total] },
        groupBy: [{ ...grouped, said: "البند" }],
      }),
    );
    expect(textOf(answerIn(answer), "ar")).toContain("2,017.90");
  });

  it("still answers about the limit if the model finds no plan for the rest", async () => {
    await setLimit(talk);
    const TEXT = "إيه توقعاتك للسنة الجاية؟ وفاضلي كام من ميزانيتي؟";
    const answer = await talk.ask(TEXT, { tool: "decline", input: { reason: "not_supported" } });
    expect(answer).toMatchObject({ kind: "focus", about: "goal" });
    expect(JSON.stringify(answer)).toContain("توقعاتك");
  });

  it("is what the next question goes on from", async () => {
    await setLimit(talk);
    await talk.ask(BUDGET);
    const answer = answerIn(await talk.ask(NEXT, everything));
    expect(sharesIn(answer)).toEqual(DECEMBER);
    expect(answer.result.evidence.rows.used).toBe(4);
  });

  it.each([
    [NEXT, "ar"],
    ["What was the largest category of that amount?", "en"],
    ["Which category was first that month?", "en"],
    ["أكبر بند في نفس الفترة؟", "ar"],
  ] as const)(
    "asks what is meant if there is nothing to go on from: %s",
    async (text, language) => {
      talk.tasks.length = 0;
      const asked = await talk.ask(text);
      expect(asked).toMatchObject({ kind: "question", language });
      if (asked.kind !== "question") return;
      expect(asked.choices).toHaveLength(2);
      expect(asked.choices[0]).toMatch(/December 2026|ديسمبر 2026/);
      // Nothing to ask a model about yet.
      expect(talk.tasks).toEqual([]);
      const chosen = plan({
        ...{ kind: "summary", sort: most, measures: [total], where: [during("12", 31)] },
        groupBy: [{ ...grouped, said: "بند" }],
      });
      const answer = answerIn(await talk.ask(asked.choices[0] ?? "", chosen));
      expect(answer.result.evidence.rows.used).toBe(4);
    },
  );

  it("does not go on from an older answer after a question that had none", async () => {
    await talk.ask(
      "Show December 2026 by category",
      plan({
        ...{ kind: "summary", where: [during("12", 31)], groupBy: [grouped] },
        ...{ sort: most, measures: [total] },
      }),
    );
    await talk.ask("How much did my neighbour spend?", {
      tool: "decline",
      input: { reason: "not_available" },
    });
    const asked = await talk.ask("What was the largest category of that amount?");
    expect(asked).toMatchObject({ kind: "question", choices: ["December 2026", "All dates"] });
    // Whoever names the time needs no question.
    const all = answerIn(await talk.ask("All dates", everything));
    expect(all.result.evidence.rows.used).toBe(12);
  });

  it("means an amount of the same text if that is where it stands", async () => {
    const answer = await talk.ask(
      "How much did I spend in total, and which category was most of that amount?",
      plan({ ...{ kind: "summary", sort: most, measures: [total] }, groupBy: [grouped] }),
    );
    expect(answer.kind).toBe("answer");
  });
});
