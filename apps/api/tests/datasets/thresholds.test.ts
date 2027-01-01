import { describe, expect, it } from "vitest";
import type { AgentModel } from "../../src/modules/agent/workflow.js";
import type { Cell } from "../../src/modules/datasets/dataset.js";
import { profileFor } from "../../src/modules/datasets/engine.js";
import { unsaidNumber, type Turn } from "../../src/modules/datasets/evidence.js";
import type { Plan } from "../../src/modules/datasets/plan.js";
import { runQueryAgent, type QueryContext } from "../../src/modules/datasets/query-agent.js";
import { open } from "./examples.js";

/*
 * A number that the person said is a limit only of the column, and in the direction, that they said it about. "The top 50" says
 * how many records to show. The tables have nothing to do with each other, and no name in them is known to the code.
 */

type Filter = Plan["where"][number];
const TODAY = "2026-12-31";
const table = (columns: string[], rows: Cell[][]) =>
  open({ id: "made-up", tenantId: "t1", version: 1, columns, rows });

const repairs = table(
  ["Site", "Minutes", "Parts"],
  [
    ["Giza", 20, 80],
    ["Giza", 90, 10],
    ["Luxor", 50, 60],
    ["Luxor", 70, 30],
  ],
);
const pools = table(
  ["Pool", "Depth", "Guests", "Opening Year", "Balance"],
  [
    ["North", 12, 50, 2019, -900],
    ["South", 30, 75, 2021, 400],
    ["North", 45, 20, 2024, 50],
  ],
);

const plan = (where: Filter[]): Plan =>
  ({
    ...{ kind: "summary", where, measures: [{ as: "count", op: "count" }], groupBy: [] },
    ...{ sort: null, limit: 50 },
  }) as unknown as Plan;
const person = (text: string): Turn => ({ from: "person", text });
const you = (text: string): Turn => ({ from: "you", text });
/** Whether what was said is enough for the condition. */
const isEnough = (
  access: typeof repairs,
  said: string | Turn[],
  filter: object,
  before: object[] = [],
) =>
  unsaidNumber(
    plan([filter as Filter]),
    profileFor(access),
    typeof said === "string" ? [person(said)] : said,
    before.length > 0 ? plan(before as Filter[]) : undefined,
    TODAY,
  ) === null;
const over = (field: string, value: number) => ({ field, op: "more_than", value });
const under = (field: string, value: number) => ({ field, op: "less_than", value });
const exactly = (field: string, value: number) => ({ field, op: "equals", value });

describe("a limit", () => {
  it.each([
    "Show the top 50 repairs",
    "top 50 by Minutes",
    "The top 50 Minutes",
    "First 50 records",
    "List 50 repairs with their Minutes",
    "Show me 50 rows",
    "the 50 longest repairs",
    "Which 50 took the most Minutes?",
    "Last 50 repairs, by Minutes",
    "أعلى 50 إصلاح في Minutes",
    "هات أول 50 سجل",
    "اعرض 50 صف",
    "أكبر 50 في Minutes",
    "أطول خمسين إصلاح",
    "awel 50 fe Minutes",
    "hat a3la 50 tasle7",
    "akbar khamseen fe Minutes",
  ])("is not how many to show: %s", (request) => {
    for (const make of [over, under, exactly]) {
      expect(isEnough(repairs, request, make("Minutes", 50)), make.name).toBe(false);
    }
  });

  it.each([
    "Repairs with Minutes above 50",
    "How many repairs took more than 50 minutes?",
    "Repairs over 50 minutes",
    "Minutes > 50",
    "Repairs longer than fifty minutes",
    "The top 10 repairs with more than 50 minutes",
    "Top 50 repairs with Minutes over 50",
    "How many exceed 50 minutes?",
    "Repairs where Minutes is greater than 50",
    "Repairs with a Minutes value of more than about 50",
    "more than 50",
    "كام إصلاح أكتر من 50 دقيقة؟",
    "الإصلاحات اللي Minutes فيها فوق 50",
    "الإصلاحات اللي عدت 50 دقيقة",
    "اللي أطول من خمسين دقيقة",
    "Minutes تزيد عن ٥٠",
    "kam tasle7 aktar men 50 de2ee2a?",
    "elly Minutes feha fo2 50",
    "atwal men khamseen de2ee2a",
  ])("is what the person says it is: %s", (request) => {
    expect(isEnough(repairs, request, over("Minutes", 50))).toBe(true);
    expect(isEnough(repairs, request, under("Minutes", 50))).toBe(false);
    expect(isEnough(repairs, request, exactly("Minutes", 50))).toBe(false);
  });

  it.each([
    "Repairs with Minutes below 50",
    "Repairs under 50 minutes",
    "less than 50 minutes",
    "Repairs that took fewer than 50 minutes",
    "أقل من 50 دقيقة",
    "Minutes تحت 50",
    "a2al men 50 de2ee2a",
    "ta7t 50 de2ee2a",
  ])("is the highest value too: %s", (request) => {
    expect(isEnough(repairs, request, under("Minutes", 50))).toBe(true);
    expect(isEnough(repairs, request, over("Minutes", 50))).toBe(false);
  });

  it.each<[string, "at_least" | "at_most"]>([
    ["at least 50 minutes", "at_least"],
    ["50 minutes or more", "at_least"],
    ["no less than 50 minutes", "at_least"],
    ["not under 50 minutes", "at_least"],
    ["Minutes >= 50", "at_least"],
    ["50 دقيقة على الأقل", "at_least"],
    ["50 دقيقة أو أكتر", "at_least"],
    ["ما يقلش عن 50 دقيقة", "at_least"],
    ["50 de2ee2a 3al a2al", "at_least"],
    ["at most 50 minutes", "at_most"],
    ["no more than 50 minutes", "at_most"],
    ["up to 50 minutes", "at_most"],
    ["50 minutes or less", "at_most"],
    ["Minutes ≤ 50", "at_most"],
    ["50 دقيقة على الأكتر", "at_most"],
    ["مش أكتر من 50 دقيقة", "at_most"],
    ["ما يزيدش عن 50 دقيقة", "at_most"],
    ["mesh aktar men 50 de2ee2a", "at_most"],
  ])("can include the number: %s", (request, op) => {
    const other = op === "at_least" ? "at_most" : "at_least";
    expect(isEnough(repairs, request, { field: "Minutes", op, value: 50 })).toBe(true);
    expect(isEnough(repairs, request, { field: "Minutes", op: other, value: 50 })).toBe(false);
  });

  it("does not include it if the person leaves it out, and the other way round", () => {
    const atLeast = { field: "Minutes", op: "at_least", value: 50 };
    expect(isEnough(repairs, "more than 50 minutes", atLeast)).toBe(false);
    expect(isEnough(repairs, "أكتر من 50 دقيقة", atLeast)).toBe(false);
    expect(isEnough(repairs, "at least 50 minutes", over("Minutes", 50))).toBe(false);
    // These are said both ways.
    expect(isEnough(repairs, "over 50 minutes", atLeast)).toBe(true);
    expect(isEnough(repairs, "over 50 minutes", over("Minutes", 50))).toBe(true);
  });

  it.each([
    "Minutes of repairs with Parts above 50",
    "Total Minutes where Parts > 50",
    "Repairs with more than 50 Parts, by Minutes",
    "Repairs above 50 parts, and their Minutes",
    "إجمالي Minutes للإصلاحات اللي Parts فيها أكتر من 50",
    "egmaly Minutes lel elly Parts feha aktar men 50",
  ])("belongs to the column that it is said about: %s", (request) => {
    expect(isEnough(repairs, request, over("Minutes", 50))).toBe(false);
    expect(isEnough(repairs, request, over("Parts", 50))).toBe(true);
  });

  it("keeps two limits apart", () => {
    const request = "Repairs with Minutes above 50 and Parts below 20";
    expect(isEnough(repairs, request, over("Minutes", 50))).toBe(true);
    expect(isEnough(repairs, request, under("Parts", 20))).toBe(true);
    expect(isEnough(repairs, request, under("Minutes", 20))).toBe(false);
    expect(isEnough(repairs, request, over("Parts", 50))).toBe(false);
    expect(isEnough(repairs, "Minutes and Parts above 50", over("Minutes", 50))).toBe(true);
    expect(isEnough(repairs, "Minutes and Parts above 50", over("Parts", 50))).toBe(true);
  });

  it.each([
    "Depth between 10 and 40",
    "Pools from 10 to 40 Depth",
    "Pools 10-40 Depth",
    "Depth بين 10 و40",
    "Depth من 10 لـ 40",
    "Depth ben 10 w 40",
    "Depth above 10 and below 40",
  ])("can have two ends: %s", (request) => {
    const range = (from: number, to: number) => ({ field: "Depth", op: "between", from, to });
    expect(isEnough(pools, request, range(10, 40))).toBe(true);
    expect(isEnough(pools, request, over("Depth", 40))).toBe(false);
    expect(isEnough(pools, request, under("Depth", 10))).toBe(false);
    expect(isEnough(pools, request, { ...range(10, 40), field: "Guests" })).toBe(false);
  });

  it.each([
    ["Repairs of exactly 50 minutes", true],
    ["Repairs of 50 minutes", true],
    ["Minutes = 50", true],
    ["Minutes is 50", true],
    ["Minutes 50", true],
    ["الإصلاحات اللي Minutes فيها 50", true],
    ["Repairs that are not 50 minutes", false],
    ["Anything but 50 minutes", false],
    ["كله ما عدا 50 دقيقة", false],
  ])("can be one value: %s", (request, isThis) => {
    const not = { field: "Minutes", op: "not_equals", value: 50 };
    expect(isEnough(repairs, request, exactly("Minutes", 50))).toBe(isThis);
    expect(isEnough(repairs, request, not)).toBe(!isThis);
    expect(isEnough(repairs, request, over("Minutes", 50))).toBe(false);
  });

  it.each([
    "Leave out repairs above 50 minutes",
    "Exclude everything over 50 minutes",
    "All repairs except those above 50 minutes",
    "من غير اللي فوق 50 دقيقة",
    "استبعد اللي فوق 50 دقيقة",
  ])("turns around when these are left out: %s", (request) => {
    expect(isEnough(repairs, request, { field: "Minutes", op: "at_most", value: 50 })).toBe(true);
    expect(isEnough(repairs, request, over("Minutes", 50))).toBe(false);
  });

  it("is not a part of a date, except for a column of years", () => {
    for (const request of [
      "Pools since 5/3/2024",
      "Pools after 5 March 2024",
      "Pools after 2024-03-05",
    ]) {
      expect(isEnough(pools, request, over("Depth", 5)), request).toBe(false);
      expect(isEnough(pools, request, over("Guests", 2024)), request).toBe(false);
      expect(isEnough(pools, request, over("Opening Year", 2024)), request).toBe(true);
    }
  });

  it("can be nothing, said in words", () => {
    for (const request of ["Pools with no Guests", "من غير Guests"]) {
      expect(isEnough(pools, request, exactly("Guests", 0)), request).toBe(true);
      expect(isEnough(pools, request, over("Guests", 0)), request).toBe(false);
      const not = { field: "Guests", op: "not_equals", value: 0 };
      expect(isEnough(pools, request, not), request).toBe(false);
    }
  });

  it("is below zero only if the person says so", () => {
    expect(isEnough(pools, "Balance below -500", under("Balance", -500))).toBe(true);
    expect(isEnough(pools, "A loss of more than 500 in Balance", under("Balance", -500))).toBe(
      true,
    );
    expect(isEnough(pools, "Balance below 500", under("Balance", -500))).toBe(false);
  });
});

describe("a limit in any table", () => {
  const clinic = table(
    ["Doctor", "Wait Time (min)", "Age", "Fee (EGP)", "Customer Rating", "Top Speed"],
    [
      ["Mona", 20, 61, 300, 4, 210],
      ["Omar", 45, 17, 150, 5, 180],
      ["Mona", 70, 35, 420, 3, 240],
    ],
  );
  const between = (from: number, to: number) => (field: string) => ({
    ...{ field, op: "between", from, to },
  });
  const atLeast = (value: number) => (field: string) => ({ field, op: "at_least", value });
  const atMost = (value: number) => (field: string) => ({ field, op: "at_most", value });
  const above = (value: number) => (field: string) => over(field, value);
  const below = (value: number) => (field: string) => under(field, value);

  it.each<[string, string, (field: string) => object]>([
    ["Patients older than 60", "Age", above(60)],
    ["Patients 60+", "Age", atLeast(60)],
    ["Patients between the ages of 30 and 40", "Age", between(30, 40)],
    ["People who waited longer than half an hour", "Wait Time (min)", above(30)],
    ["اللي استنى أكتر من نص ساعة", "Wait Time (min)", above(30)],
    ["elly estanna aktar men nos sa3a", "Wait Time (min)", above(30)],
    ["Visits for more than EGP 300", "Fee (EGP)", above(300)],
    ["Visits in excess of 300 pounds", "Fee (EGP)", above(300)],
    ["الزيارات اللي بأقل من ميت جنيه", "Fee (EGP)", below(100)],
    ["Rated 4 or higher", "Customer Rating", atLeast(4)],
    ["The 10 longest visits with a rating over 4", "Customer Rating", above(4)],
    ["Top Speed over 200", "Top Speed", above(200)],
    ["Never faster than 200", "Top Speed", atMost(200)],
    ["Greater than or equal to 200", "Top Speed", atLeast(200)],
    ["أكبر من أو يساوي 200", "Top Speed", atLeast(200)],
  ])("is found: %s", (request, field, make) => {
    expect(isEnough(clinic, request, make(field))).toBe(true);
  });

  it.each<[string, string, (field: string) => object]>([
    ["Top 50", "Top Speed", above(50)],
    ["Top 50", "Top Speed", (field) => exactly(field, 50)],
    ["Fees of people who waited over 45 minutes", "Fee (EGP)", above(45)],
    ["Visits with a rating above 4", "Age", above(4)],
    ["Patients in their 30s", "Age", between(30, 39)],
    ["The 10 cheapest visits", "Fee (EGP)", below(10)],
    ["أعلى 5 دكاترة", "Customer Rating", atLeast(5)],
  ])("is not made up: %s", (request, field, make) => {
    expect(isEnough(clinic, request, make(field))).toBe(false);
  });
});

describe("a limit in a conversation", () => {
  const before = [over("Minutes", 50)];

  it.each(["Only for Luxor", "And by Site?", "الجيزة بس", "Luxor bas"])(
    "stays as it was: %s",
    (request) => {
      expect(isEnough(repairs, request, over("Minutes", 50), before)).toBe(true);
      expect(isEnough(repairs, request, under("Minutes", 50), before)).toBe(false);
      expect(isEnough(repairs, request, over("Parts", 50), before)).toBe(false);
    },
  );

  it.each(["And 60?", "What about 60 minutes?", "طب و60؟", "tab w 60?"])(
    "changes its number: %s",
    (request) => {
      expect(isEnough(repairs, request, over("Minutes", 60), before)).toBe(true);
      expect(isEnough(repairs, request, under("Minutes", 60), before)).toBe(false);
      expect(isEnough(repairs, request, over("Parts", 60), before)).toBe(false);
    },
  );

  it("does not become how many to show", () => {
    expect(isEnough(repairs, "Now the top 60", over("Minutes", 60), before)).toBe(false);
  });

  it.each(["And the others?", "Now the rest", "والباقي؟", "w el ba2y?"])(
    "turns around with: %s",
    (request) => {
      const atMost = { field: "Minutes", op: "at_most", value: 50 };
      expect(isEnough(repairs, request, atMost, before)).toBe(true);
    },
  );

  const asks = (question: string, reply: string) => [
    person("Which repairs took long?"),
    you(question),
    person(reply),
  ];
  it("can be the short answer to a question about it", () => {
    const question = "From how many Minutes is a repair long?";
    expect(isEnough(repairs, asks(question, "50"), over("Minutes", 50))).toBe(true);
    expect(isEnough(repairs, asks(question, "50"), over("Parts", 50))).toBe(false);
    expect(isEnough(repairs, asks(question, "Parts above 50"), over("Minutes", 50))).toBe(false);
    const directed = "More than how many Minutes?";
    expect(isEnough(repairs, asks(directed, "50"), over("Minutes", 50))).toBe(true);
    expect(isEnough(repairs, asks(directed, "50"), under("Minutes", 50))).toBe(false);
  });

  it("is not the answer to how many to show", () => {
    for (const question of ["How many repairs should I show?", "How many records?", "كام سجل؟"]) {
      expect(isEnough(repairs, asks(question, "50"), over("Minutes", 50)), question).toBe(false);
    }
  });

  it("is what a yes confirms, and nothing else", () => {
    const question = "Do you mean repairs above 50 Minutes?";
    for (const yes of ["yes", "أيوه", "aywa"]) {
      expect(isEnough(repairs, asks(question, yes), over("Minutes", 50))).toBe(true);
      expect(isEnough(repairs, asks(question, yes), under("Minutes", 50))).toBe(false);
      expect(isEnough(repairs, asks(question, yes), over("Parts", 50))).toBe(false);
    }
    expect(isEnough(repairs, asks("Show the top 50?", "yes"), over("Minutes", 50))).toBe(false);
  });
});

describe("the top 50, when the model makes a limit of it", () => {
  /** Proposes the same condition again and again. */
  async function ask(request: string, more: Partial<QueryContext> = {}) {
    let calls = 0;
    const model: AgentModel = () => {
      calls++;
      const input = {
        kind: "summary",
        where: [over("Minutes", 50)],
        measures: [{ as: "total", op: "sum", field: "Parts" }],
      };
      return Promise.resolve({ calls: [{ tool: "plan_query", input }] });
    };
    const context = { access: repairs, today: TODAY, timeZone: "Africa/Cairo", ...more };
    return { ...(await runQueryAgent(model, request, context)), calls };
  }
  const shown = (text: string) => text.replace(/[\u2068\u2069]/g, "");

  it.each([
    ["Total Parts of the top 50", "Should I use only records where “Minutes” is more than 50?"],
    ["إجمالي Parts لأعلى 50", "آخد بس السجلات اللي «Minutes» فيها أكتر من 50؟"],
    ["egmaly Parts le a3la 50", "آخد بس السجلات اللي «Minutes» فيها أكتر من 50؟"],
  ])("is asked about, and never calculated: %s", async (request, question) => {
    const { answer, calls } = await ask(request);
    expect(answer.kind).toBe("question");
    // The number was said, so the question does not deny it.
    if (answer.kind === "question") expect(shown(answer.question)).toBe(question);
    expect(calls).toBe(2);
  });

  it("is calculated once the person says yes, or says the limit", async () => {
    const first = await ask("Total Parts of the top 50");
    if (first.answer.kind !== "question") throw new Error("No question was asked.");
    const earlier = [person("Total Parts of the top 50"), you(first.answer.question)];
    // 90 and 70 minutes have 10 and 30 parts.
    for (const { answer } of [await ask("yes", { earlier }), await ask("Parts above 50 Minutes")]) {
      expect(answer).toMatchObject({
        kind: "answer",
        result: { groups: [{ figures: { total: { value: "40" } } }] },
      });
    }
  });
});
