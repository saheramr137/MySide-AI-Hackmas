import { describe, expect, it } from "vitest";
import type { AgentModel, ModelRequest } from "../../src/modules/agent/workflow.js";
import type { Access } from "../../src/modules/datasets/engine.js";
import type { Cell, Dataset } from "../../src/modules/datasets/dataset.js";
import type { Plan } from "../../src/modules/datasets/plan.js";
import { profileFor } from "../../src/modules/datasets/engine.js";
import { isArabic, openReading, readingSaid } from "../../src/modules/datasets/evidence.js";
import { askNumber, askReading } from "../../src/modules/datasets/phrasing.js";
import { runQueryAgent, type QueryContext } from "../../src/modules/datasets/query-agent.js";
import { numbersIn } from "../../src/modules/datasets/said.js";
import { open } from "./examples.js";

/*
 * What a model proposes is no evidence of what the person said. The model here is a script: it proposes what was not said, and
 * says it again when it is asked. Every right figure was worked out by hand from the few rows of each table.
 */

type Call = { tool: string; input: unknown };
type Turn = NonNullable<QueryContext["earlier"]>[number];
const person = (text: string): Turn => ({ from: "person", text });
const you = (text: string): Turn => ({ from: "you", text });
const plan = (input: Record<string, unknown>): Call => ({ tool: "plan_query", input });

const table = (
  columns: string[],
  rows: Cell[][],
  interpretations?: Dataset["interpretations"],
  fieldClasses?: Access["policy"]["fieldClasses"],
): Access =>
  open(
    {
      ...{ id: "made-up", tenantId: "t1", version: 1, columns, rows },
      ...(interpretations && { interpretations }),
    },
    fieldClasses,
  );

/** Runs the real workflow. The model makes these calls, and then repeats the last one. */
async function ask(
  access: Access,
  request: string,
  calls: Call[],
  more: Partial<QueryContext> = {},
) {
  const seen: ModelRequest[] = [];
  const model: AgentModel = (turn) => {
    seen.push(turn);
    return Promise.resolve({ calls: [calls[Math.min(seen.length, calls.length) - 1]] });
  };
  const { answer, steps } = await runQueryAgent(model, request, {
    ...{ access, today: "2026-12-31", timeZone: "Africa/Cairo", ...more },
  });
  const figure = () => {
    if (answer.kind !== "answer" || answer.result.kind !== "summary") return answer.kind;
    const total = answer.result.groups[0]?.figures.total;
    return total && "value" in total ? total.value : "no figure";
  };
  return { answer, steps, seen, figure: figure() };
}
/** Names stand in signs that keep their direction. */
const shown = (text: string) => text.replace(/[\u2068\u2069]/g, "");

describe("the order of day and month", () => {
  // Day first, March has 25 divers. Month first, it has 60.
  const rows: Cell[][] = [
    ["03/04/2026", 60],
    ["04/03/2026", 25],
    ["05/06/2026", 10],
  ];
  const dives = table(["Logged", "Divers"], rows);
  const FIGURES = { day_first: "25", month_first: "60" } as const;
  type Order = keyof typeof FIGURES;
  const march = (option: Order, words: string, field = "Logged") =>
    plan({
      kind: "summary",
      where: [{ field, op: "between", from: "2026-03-01", to: "2026-03-31" }],
      measures: [{ as: "total", op: "sum", field: "Divers" }],
      readAs: [{ field, option, words }],
    });
  const ORDERS = ["day_first", "month_first"] as const;

  it.each([
    ["English", "Total divers in March", "March"],
    ["Egyptian Arabic", "إجمالي الغواصين في شهر مارس كام؟", "شهر مارس"],
    ["Arabizi", "egmaly el ghawaseen fe shahr mares kam?", "shahr mares"],
  ])("is not settled by a month, in %s", async (_language, request, words) => {
    for (const option of ORDERS) {
      const { answer, figure, seen } = await ask(dives, request, [march(option, words)]);
      expect(figure, option).toBe("question");
      if (answer.kind !== "question") return;
      expect(shown(answer.question)).toMatch(/“Logged”|«Logged»/);
      expect(answer.choices).toHaveLength(2);
      expect(seen.length).toBeLessThanOrEqual(3);
    }
  });

  it.each([
    "Divers in the first month",
    "Divers on the first day of March",
    "Which day first had divers in March?",
    "Divers in March up to the day before the month ended",
    "Average divers per day/month in March",
    "In March, is it day first or month first?",
    "Are the dates day first? Divers in March",
    "Show the month first, then the divers",
    "Group by month then day, March",
    "كام غواص في اليوم/الشهر في مارس؟",
    "هل اليوم قبل الشهر؟ الغواصين في مارس",
    "March, day first or month first, whatever",
    "الغواصين في اليوم الأول من مارس",
    "الغواصين في الشهر الأول",
    "el ghawaseen fe awel yom fe mares",
  ])("is not settled by other words about days and months: %s", async (request) => {
    for (const option of ORDERS) {
      expect((await ask(dives, request, [march(option, request)])).figure, option).toBe("question");
    }
  });

  it.each<[string, Order]>([
    ["Total divers in March, day first", "day_first"],
    ["Total divers in March, reading the dates day-first?", "day_first"],
    ["The dates are DD/MM. Total divers in March", "day_first"],
    ["Divers in March; the day comes before the month", "day_first"],
    ["Divers in March. It is day/month/year", "day_first"],
    ["Divers in March, not month first but day first", "day_first"],
    ["Divers in March, not month first", "day_first"],
    ["Divers in March, month first, sorry, day first", "day_first"],
    ["كام غواص في مارس؟ اليوم قبل الشهر", "day_first"],
    ["التاريخ يوم/شهر/سنة، كام غواص في مارس؟", "day_first"],
    ["kam ghawas fe mares? el yom abl el shahr", "day_first"],
    ["el tareekh yom/shahr, kam ghawas fe mares?", "day_first"],
    ["Total divers in March, month first", "month_first"],
    ["Total divers in March (MM/DD/YYYY)", "month_first"],
    ["كام غواص في مارس؟ الشهر قبل اليوم", "month_first"],
    ["kam ghawas fe mares? el shahr abl el yom", "month_first"],
  ])("is what the person says: %s", async (request, said) => {
    for (const option of ORDERS) {
      const { figure } = await ask(dives, request, [march(option, request)]);
      expect(figure, option).toBe(option === said ? FIGURES[said] : "declined");
    }
  });

  const asked = [
    person("Total divers in March"),
    you("Are the dates in Logged, such as 03/04/2026, day first or month first?"),
  ];
  it.each<[string, Order]>([
    ["Day first", "day_first"],
    ["the day", "day_first"],
    ["It is the 3rd of April", "day_first"],
    ["اليوم الأول", "day_first"],
    ["٣ أبريل", "day_first"],
    ["el yom el awel", "day_first"],
    ["Month first", "month_first"],
    ["April 3 is wrong, it is March 4", "month_first"],
    ["الشهر الأول", "month_first"],
    ["el shahr el awel", "month_first"],
  ])("is what the person answers: %s", async (request, said) => {
    const { figure } = await ask(dives, request, [march(said, request)], { earlier: asked });
    expect(figure).toBe(FIGURES[said]);
  });

  it("is what the person says yes to, if the question names one", async () => {
    const earlier = [person("Total divers in March"), you("Is Logged day first?")];
    for (const yes of ["Yes", "أيوه", "aywa"]) {
      expect((await ask(dives, yes, [march("day_first", yes)], { earlier })).figure).toBe("25");
    }
    const both = [person("Total divers in March"), you("Logged: day first or month first?")];
    const { figure } = await ask(dives, "Yes", [march("day_first", "Yes")], { earlier: both });
    expect(figure).toBe("question");
  });

  it("holds for one answer, and can be corrected right after it", async () => {
    const earlier = [...asked, person("Day first")];
    const again = await ask(dives, "And in March again?", [march("day_first", "Day first")], {
      earlier,
    });
    expect(again.figure).toBe("question");
    for (const text of ["No, month first", "لا، الشهر الأول", "la2, el shahr el awel"]) {
      const { figure } = await ask(dives, text, [march("month_first", text)], { earlier });
      expect(figure, text).toBe("60");
    }
  });

  it("is taken only with words that the person wrote, in what is still open", async () => {
    const earlier = [...asked, person("Day first")];
    // Said again in other words. The model points at the old ones, or at some that nobody wrote.
    for (const words of ["Day first", "the day comes before the month"]) {
      const { figure } = await ask(dives, "In March? DD/MM", [march("day_first", words)], {
        earlier,
      });
      expect(figure, words).toBe("declined");
    }
    const { figure } = await ask(dives, "In March? DD/MM", [march("day_first", "DD/MM")], {
      earlier,
    });
    expect(figure).toBe("25");
  });

  it("belongs to one column if there are several", async () => {
    const trips = table(
      ["Booked", "Flown", "Divers"],
      rows.map(([day, divers]) => [day ?? null, day ?? null, divers ?? null]),
    );
    const flown = (request: string, earlier: Turn[] = []) =>
      ask(trips, request, [march("day_first", request, "Flown")], { earlier });
    expect((await flown("Divers in March, day first")).figure).toBe("question");
    expect((await flown("Divers in March. Booked is day first")).figure).toBe("question");
    expect((await flown("Divers in March. Flown is day first")).figure).toBe("25");
    const about = (name: string) => [person("Divers in March"), you(`Is ${name} DD/MM or MM/DD?`)];
    expect((await flown("DD/MM", about("Booked"))).figure).toBe("question");
    expect((await flown("DD/MM", about("Flown"))).figure).toBe("25");
  });

  it("is not asked for if it was confirmed when the table was brought in", async () => {
    const settled = table(["Logged", "Divers"], rows, {
      Logged: { type: "date", order: "month_first" },
    });
    const { input } = march("month_first", "");
    const unread = plan({ ...(input as object), readAs: undefined });
    expect((await ask(settled, "Total divers in March", [unread])).figure).toBe("60");
    // And a model cannot read it in the other way.
    const other = await ask(settled, "March, day first", [march("day_first", "day first")]);
    expect(other.figure).toBe("declined");
  });
});

describe("a number in a condition", () => {
  // 40 + 50 + 70 + 95 = 255, and 70 + 95 = 165 of them above 50.
  const repairs = table(
    ["Bench", "Minutes", "Parts"],
    [
      ["North", 40, 2],
      ["North", 50, 3],
      ["South", 70, 5],
      ["South", 95, 9],
    ],
    { Minutes: { type: "number" }, Parts: { type: "number" } },
    { Bench: "public" },
  );
  const minutes = (...where: object[]) =>
    plan({
      kind: "summary",
      ...(where.length > 0 && { where }),
      measures: [{ as: "total", op: "sum", field: "Minutes" }],
    });
  const above = (value: unknown, op = "more_than") => ({ field: "Minutes", op, value });

  it.each([
    ["English", "Total minutes", /^Should .*“Minutes”.*50/, /^Yes.*50/],
    ["Egyptian Arabic", "إجمالي الدقايق كام؟", /«Minutes».*50/, /50/],
    ["Arabizi", "egmaly el da2aye2 kam?", /Minutes.*50/, /50/],
  ])("is not confirmed by repeating it, in %s", async (_language, request, question, yes) => {
    const { answer, seen } = await ask(repairs, request, [minutes(above(50))]);
    expect(answer.kind).toBe("question");
    if (answer.kind !== "question") return;
    expect(shown(answer.question)).toMatch(question);
    expect(answer.choices).toHaveLength(2);
    expect(answer.choices[0]).toMatch(yes);
    expect(answer.choices[1]).not.toMatch(/\p{N}/u);
    // One call to correct it, and no more.
    expect(seen).toHaveLength(2);

    // What the person picks is said by the person.
    const earlier = [person(request), you(answer.question)];
    const [agreed = "", refused = ""] = answer.choices;
    const next = (text: string, ...calls: Call[]) => ask(repairs, text, calls, { earlier });
    expect((await next(agreed, minutes(above(50)))).figure).toBe("165");
    for (const word of ["Yes", "yes please", "أيوه", "aywa"]) {
      expect((await next(word, minutes(above(50)))).figure, word).toBe("165");
    }
    expect((await next(refused, minutes())).figure).toBe("255");
    for (const word of [refused, "No", "لا", "la2", "yes but not that"]) {
      expect((await next(word, minutes(above(50)))).figure, word).toBe("question");
    }
  });

  it("is not confirmed by a yes to a question that offers several", async () => {
    const calls = [minutes(above(50))];
    for (const [question, right] of [
      ["Only those above 50 minutes?", "165"],
      ["Above 50 or above 60 minutes?", "question"],
      ["أكتر من 50 ولا 60 دقيقة؟", "question"],
      ["aktar men 50 wala 60?", "question"],
    ] as const) {
      const earlier = [person("Total minutes"), you(question)];
      expect((await ask(repairs, "Yes", calls, { earlier })).figure, question).toBe(right);
      // The number itself is an answer to each of them.
      expect((await ask(repairs, "50", calls, { earlier })).figure, question).toBe("165");
    }
  });

  it("is not confirmed by a plan that is written in another way", async () => {
    for (const other of [
      minutes(above("50")),
      minutes(above(50, "at_least")),
      minutes(above(60)),
      minutes({ field: "Minutes", op: "between", from: 50, to: 1000 }),
      minutes({ field: "Minutes", op: "in", values: [70, 95] }),
      minutes(above(50), { field: "Bench", op: "equals", value: "South" }),
    ]) {
      const { answer, seen } = await ask(repairs, "Total minutes", [minutes(above(50)), other]);
      expect(answer.kind).toBe("question");
      expect(seen).toHaveLength(2);
    }
  });

  it("is not confirmed by confirming something else", async () => {
    // Repeating the plan confirms the value that does not occur, and nothing about the number.
    const west = { field: "Bench", op: "equals", value: "West" };
    const { figure } = await ask(repairs, "Total minutes in West", [minutes(west, above(50))]);
    expect(figure).toBe("question");
    const { steps } = await ask(repairs, "Total minutes in West", [minutes(west)]);
    expect(steps[0]?.observations).toMatchObject([{ confirm: "value_not_found" }]);
    expect(steps[1]?.observations).toEqual([{ finished: true }]);
  });

  it("can be left out or corrected by the model", async () => {
    const left = await ask(repairs, "Total minutes", [minutes(above(50)), minutes()]);
    expect(left.figure).toBe("255");
    expect(left.seen).toHaveLength(2);
    const meant = [minutes(above(50)), minutes(above(60))];
    expect((await ask(repairs, "Total minutes above 60", meant)).figure).toBe("165");
  });

  it.each<[string, number, string]>([
    ["Total minutes above 50", 50, "165"],
    ["Total of the minutes over fifty", 50, "165"],
    ["إجمالي الدقايق اللي أكتر من ٥٠", 50, "165"],
    ["إجمالي اللي عدّى خمسين دقيقة", 50, "165"],
    ["egmaly el da2aye2 aktar men 50", 50, "165"],
    ["egmaly elly aktar men khamseen de2ee2a", 50, "165"],
    ["more than forty-five minutes", 45, "215"],
    ["أكتر من خمسة وأربعين دقيقة", 45, "215"],
    ["aktar men khamsa w arbe3een de2ee2a", 45, "215"],
    ["more than an hour", 60, "165"],
    ["more than half an hour", 30, "255"],
    ["more than an hour and a half", 90, "95"],
    ["اللي خدوا أكتر من نص ساعة", 30, "255"],
    ["أكتر من ساعة ونص", 90, "95"],
    ["aktar men noss sa3a", 30, "255"],
    ["aktar men sa3a w noss", 90, "95"],
  ])("is used if the person says it: %s", async (request, value, total) => {
    const { figure, seen } = await ask(repairs, request, [minutes(above(value))]);
    expect(figure).toBe(total);
    expect(seen).toHaveLength(1);
  });

  it.each<[string, number]>([
    ["egmaly el da2aye2 le kol 3arabeya", 3],
    ["3ayez egmaly el da2aye2", 3],
    ["men el saba7 kam de2ee2a?", 7],
    ["Which one has the most minutes?", 1],
    ["Show the month first, then the minutes", 30],
    ["Total hours", 60],
    ["The second half, all minutes", 50],
    ["إجمالي الدقايق النهارده لحد الساعة كام؟", 60],
  ])("is not found in letters or in other words: %s", async (request, value) => {
    expect((await ask(repairs, request, [minutes(above(value))])).figure).toBe("question");
  });

  describe("said before", () => {
    /** As the server keeps it after an answer. */
    const planOf = ({ input }: Call) =>
      ({
        dataset: { id: "made-up", version: 1 },
        where: [],
        ...(input as object),
      }) as unknown as Plan;
    const previousPlan = planOf(minutes(above(50)));
    const earlier = [person("Total minutes above 50")];

    it.each(["Only for South", "الجنوب بس", "el ganoob bas"])(
      "stays when somebody goes on from that answer: %s",
      async (request) => {
        const south = { field: "Bench", op: "equals", value: "South" };
        const { figure } = await ask(repairs, request, [minutes(above(50), south)], {
          ...{ earlier, previousPlan },
        });
        expect(figure).toBe("165");
        const below = minutes(above(50, "at_most"));
        const others = await ask(repairs, "And the others?", [below], { earlier, previousPlan });
        expect(others.figure).toBe("90");
      },
    );

    it("does not go over to another column, another number or a new question", async () => {
      for (const other of [{ field: "Parts", op: "more_than", value: 50 }, above(60)]) {
        const { figure } = await ask(repairs, "And now?", [minutes(other)], {
          ...{ earlier, previousPlan },
        });
        expect(figure).toBe("question");
      }
      const answered = [...earlier, person("Total minutes")];
      const { figure } = await ask(repairs, "And the total?", [minutes(above(50))], {
        ...{ earlier: answered, previousPlan: planOf(minutes()) },
      });
      expect(figure).toBe("question");
    });

    it("is still said while the person answers a question about the same request", async () => {
      const asks = [person("Minutes above 50"), you("For which bench?")];
      const south = { field: "Bench", op: "equals", value: "South" };
      const call = minutes(above(50), south);
      expect((await ask(repairs, "South", [call], { earlier: asks })).figure).toBe("165");
    });
  });

  it("is not found in the name of a column", async () => {
    const levels = table(
      ["Bench", "Level 50", "Minutes"],
      [
        ["North", 1, 40],
        ["South", 2, 70],
      ],
      { "Level 50": { type: "number" }, Minutes: { type: "number" } },
    );
    expect((await ask(levels, "Total minutes for Level 50", [minutes(above(50))])).figure).toBe(
      "question",
    );
    const { figure } = await ask(levels, "Minutes above 50, not Level 50", [minutes(above(50))]);
    expect(figure).toBe("70");
  });

  it("is not taken from a plan that the person may no longer see", async () => {
    const [{ input }, earlier] = [minutes(above(50)), [person("Minutes above 50")]];
    const previousPlan = {
      ...{ dataset: { id: "made-up", version: 1 }, ...(input as object) },
      groupBy: { field: "Mechanic" },
    } as unknown as Plan;
    const { figure, seen } = await ask(repairs, "And now?", [minutes(above(50))], {
      ...{ earlier, previousPlan },
    });
    expect(JSON.stringify(seen[0])).not.toContain("Mechanic");
    expect(figure).toBe("question");
  });

  it("does not take a value along that the model may not see", async () => {
    const badges = table(
      ["Badge", "Minutes"],
      [
        ["4711", 40],
        ["4711", 70],
        ["4712", 95],
        ["4712", 95],
      ],
      { Badge: { type: "text" }, Minutes: { type: "number" } },
    );
    const own = { field: "Badge", op: "equals", value: "4711" };
    const { input } = minutes(own);
    const previousPlan = {
      ...{ dataset: { id: "made-up", version: 1 }, ...(input as object) },
    } as unknown as Plan;
    // The model knows the badge only as "known-value-1", and puts it where a number belongs.
    const { answer, seen } = await ask(
      badges,
      "And the others?",
      [minutes(above("known-value-1"))],
      {
        ...{ earlier: [person("Minutes of my badge")], previousPlan },
      },
    );
    expect(JSON.stringify(seen[0])).toContain("known-value-1");
    expect(JSON.stringify([answer, seen])).not.toContain("4711");
    expect(answer.kind).toBe("declined");
  });

  it("can stand for nothing, or pick a currency that the person names", async () => {
    const stays = table(
      ["Room", "Guests", "Paid"],
      [
        ["Single", 0, "EGP 900"],
        ["Double", 2, "USD 70"],
        ["Double", 0, "EGP 400"],
      ],
      { Guests: { type: "number" } },
    );
    const count = { as: "total", op: "count" };
    const empty = plan({
      ...{ kind: "summary", measures: [count] },
      where: [{ field: "Guests", op: "equals", value: 0 }],
    });
    for (const request of ["Rooms with zero guests", "How many rooms have no guests?"]) {
      expect((await ask(stays, request, [empty])).figure, request).toBe("2");
    }
    expect((await ask(stays, "No, how many rooms?", [empty])).figure).toBe("question");

    const inPounds = plan({
      kind: "summary",
      where: [{ field: "Paid", op: "more_than", value: 0, currency: "EGP" }],
      measures: [{ as: "total", op: "sum", field: "Paid" }],
    });
    for (const request of ["Paid in pounds", "Paid in EGP", "كام دفعوا بالجنيه؟", "kam bel geneh?"])
      expect((await ask(stays, request, [inPounds])).figure, request).toBe("1300");
    expect((await ask(stays, "How much was paid?", [inPounds])).figure).toBe("question");
  });

  it("can be a month or a year that the person names, in a column that counts them", async () => {
    const sales = table(
      ["Year", "Sale Month", "Units"],
      [
        [2025, 3, 4],
        [2025, 11, 7],
        [2026, 3, 20],
        [2026, 12, 50],
      ],
      Object.fromEntries(["Year", "Sale Month", "Units"].map((name) => [name, { type: "number" }])),
    );
    const units = (field: string, value: number) =>
      plan({
        kind: "summary",
        where: [{ field, op: "equals", value }],
        measures: [{ as: "total", op: "sum", field: "Units" }],
      });
    for (const [request, field, value, right] of [
      ["Units in March", "Sale Month", 3, "24"],
      ["الوحدات في شهر مارس", "Sale Month", 3, "24"],
      ["el units fe mares", "Sale Month", 3, "24"],
      ["Units this month", "Sale Month", 12, "50"],
      ["الوحدات الشهر اللي فات", "Sale Month", 11, "7"],
      ["Units last year", "Year", 2025, "11"],
      ["الوحدات السنة دي", "Year", 2026, "70"],
      ["el units el sana elly fatet", "Year", 2025, "11"],
      // Another month or year, and a column that counts something else.
      ["Units in March", "Sale Month", 11, "question"],
      ["Units last year", "Year", 2026, "question"],
      ["Units in March", "Units", 3, "question"],
      ["Units", "Year", 2026, "question"],
    ] as const) {
      const { figure, seen } = await ask(sales, request, [units(field, value)]);
      expect(figure, `${request}: ${field} ${value}`).toBe(right);
      if (right !== "question") expect(seen).toHaveLength(1);
    }
  });

  it("is understood in words, and is no other number", () => {
    const has = (text: string, value: number) => numbersIn([text]).has(String(value));
    for (const [text, value] of [
      ["a hundred and twenty", 120],
      ["two thousand five hundred", 2_500],
      ["one and a half million", 1_500_000],
      ["half a million", 500_000],
      ["a dozen", 12],
      ["two weeks", 14],
      ["two and a half hours", 150],
      ["Q3 revenue", 3],
      ["at least one", 1],
      ["under 5 million and 3 bedrooms", 5_000_000],
      ["under 5 million and 3 bedrooms", 3],
      ["between 5 and 10 million", 5_000_000],
      ["between 5 and 10 million", 10_000_000],
      ["خمسمية جنيه", 500],
      ["ألف وخمسمية", 1_500],
      ["مليون ونص", 1_500_000],
      ["ألفين", 2_000],
      ["بين ٥ و١٠ مليون", 10_000_000],
      ["ساعتين", 120],
      ["خمستاشر", 15],
      ["خمسة عشر", 15],
      ["فوق الخمسين", 50],
      ["بين العشرة والعشرين", 10],
      ["بين العشرة والعشرين", 20],
      ["يوصل للخمسين", 50],
      ["فوق المية وخمسين", 150],
      ["أكتر من الـ50 ألف", 50_000],
      ["أقل من الألف", 1_000],
      ["أكتر من الاتنين", 2],
      ["ميت جنيه", 100],
      ["تلتميت وخمسين جنيه", 350],
      ["خمس تلاف", 5_000],
      ["عشرتلاف", 10_000],
      ["talat talaf", 3_000],
      ["fo2 el khamseen", 50],
      ["aktar men elkhamseen", 50],
      ["khomsomeya", 500],
      ["alf w khomsomeya", 1_500],
      ["melyon w noss", 1_500_000],
      ["sa3teen", 120],
    ] as const) {
      expect(has(text, value), `${text}: ${value}`).toBe(true);
    }
    for (const [text, value] of [
      ["a hundred and twenty", 100],
      ["twenty five", 20],
      ["خمسة وعشرين", 20],
      ["one of the homes", 1],
      ["between 5 and 10 million", 1_000_000],
      ["arba3a", 3],
      // With the article these are Monday, the price, the water, "per cent", and the first quarter.
      ["يوم الاتنين", 2],
      ["إجمالي التمن", 8],
      ["فاتورة المية", 100],
      ["20 في المية", 100],
      ["الربع الأول", 25],
      ["خمسة عشر", 5],
      ["el sa3a kam", 1],
    ] as const) {
      expect(has(text, value), `${text}: ${value}`).toBe(false);
    }
  });
});

describe("the currency of a symbol", () => {
  const charges: Cell[][] = [
    ["Kiln A", "$50.50", "$5"],
    ["Kiln B", "$150.25", "$7"],
  ];
  const oneSymbol = table(
    ["Kiln", "Charge"],
    charges.map((row) => row.slice(0, 2)),
  );
  const twoSymbols = table(["Kiln", "Charge", "Deposit"], charges);
  const total = (option: string, words: string, field = "Charge") =>
    plan({
      kind: "summary",
      measures: [{ as: "total", op: "sum", field }],
      readAs: [{ field, option, words }],
    });
  const asked = [person("Total Charge"), you("What currency is Charge?")];

  it.each<[string, Turn[], string]>([
    [
      "an answer to an unrelated question",
      [person("What can I use?"), you("Which display currency do you like?"), person("CAD")],
      "Show total Charge",
    ],
    [
      "an open question about something else",
      [person("What can I use?"), you("Which display currency do you like?")],
      "CAD",
    ],
    ["an answer that was used", [...asked, person("CAD")], "What is the total Charge now?"],
    ["the same in Arabic", [...asked, person("CAD")], "إجمالي Charge كام دلوقتي؟"],
    ["the same in Arabizi", [...asked, person("CAD")], "egmaly Charge kam delwa2ty?"],
    ["a wish to convert", [...asked, person("USD")], "No, show it in CAD"],
    ["a code after an answer, which corrects nothing", [...asked, person("USD")], "CAD"],
    ["the request itself", [], "Total Charge in CAD"],
    ["a question that nobody answered", asked, "How many kilns?"],
  ])("is not settled by %s", async (_about, earlier, request) => {
    const words = earlier.some(({ text }) => text === "CAD") ? "CAD" : request;
    const { answer } = await ask(oneSymbol, request, [total("CAD", words)], { earlier });
    expect(answer.kind).toBe("question");
    if (answer.kind !== "question") return;
    expect(shown(answer.question)).toMatch(/“Charge”|«Charge»/);
    expect(answer.choices.length).toBeGreaterThanOrEqual(2);
    expect(answer.choices).toContain("CAD");
    expect(answer.choices.every((code) => /^[A-Z]{3}$/.test(code))).toBe(true);
  });

  it.each([
    ["CAD", asked],
    ["cad please", asked],
    ["It's CAD", asked],
    ["Canadian dollars", asked],
    ["not USD, CAD", asked],
    ["USD, sorry, CAD", asked],
    ["دي CAD", asked],
    ["دولار كندي", asked],
    ["di CAD", asked],
    ["Yes", [person("Total Charge"), you("Is Charge in CAD?")]],
    ["أيوه", [person("إجمالي Charge"), you("هي عملة Charge بالـ CAD؟")]],
    ["No, CAD", [...asked, person("USD")]],
    ["Sorry, I meant CAD", [...asked, person("USD")]],
    ["لا، قصدي CAD", [...asked, person("USD")]],
    ["la2, 2asdy CAD", [...asked, person("USD")]],
    ["CAD", [person("Total Charge"), you("Which currency is $: USD or CAD?")]],
  ])("is what the person answers or corrects: %s", async (request, earlier) => {
    const { figure } = await ask(oneSymbol, request, [total("CAD", request)], { earlier });
    expect(figure).toBe("200.75");
    const other = await ask(oneSymbol, request, [total("AUD", request)], { earlier });
    expect(other.figure).toBe("declined");
  });

  it("is settled for the column that was asked about, and no other", async () => {
    const run = (field: string, question: string) =>
      ask(twoSymbols, "CAD", [total("CAD", "CAD", field)], {
        earlier: [person("Totals"), you(question)],
      });
    expect((await run("Charge", "What currency is Charge?")).figure).toBe("200.75");
    expect((await run("Deposit", "What currency is Charge?")).figure).toBe("question");
    expect((await run("Deposit", "Which currency are Charge and Deposit in?")).figure).toBe("12");
    // The longest name that fits is meant.
    const long = table(["Kiln", "Charge", "Charge total"], charges);
    const inCAD = (field: string) =>
      ask(long, "CAD", [total("CAD", "CAD", field)], {
        earlier: [person("Totals"), you("What currency is Charge total?")],
      });
    expect((await inCAD("Charge total")).figure).toBe("12");
    expect((await inCAD("Charge")).figure).toBe("question");
    // A symbol that two columns use names neither.
    for (const field of ["Charge", "Deposit"]) {
      expect((await run(field, "Which currency is $: USD or CAD?")).figure, field).toBe("question");
    }
  });

  it("stays settled while other questions about the same request are answered", async () => {
    const earlier = [...asked, person("CAD"), you("For all kilns?")];
    expect((await ask(oneSymbol, "yes", [total("CAD", "CAD")], { earlier })).figure).toBe("200.75");
  });

  it("is asked with the name of the column, so that the answer can be used", async () => {
    const vague = (question: string, choices: string[]): Call => ({
      tool: "ask_question",
      input: { question, choices },
    });
    for (const [request, question] of [
      ["Total fees", "Which one should I use?"],
      ["إجمالي الرسوم كام؟", "بأنهي عملة؟"],
    ] as const) {
      const { answer, seen } = await ask(oneSymbol, request, [vague(question, ["CAD", "USD"])]);
      if (answer.kind !== "question") throw new Error(answer.kind);
      expect(shown(answer.question)).toMatch(/“Charge”|«Charge»/);
      expect(answer.choices).toEqual(["CAD", "USD"]);
      expect(seen).toHaveLength(1);
      const next = await ask(oneSymbol, "CAD", [total("CAD", "CAD")], {
        earlier: [person(request), you(answer.question)],
      });
      expect(next.figure).toBe("200.75");
    }
    const { answer } = await ask(oneSymbol, "Total", [vague("Which currency?", [])]);
    expect(answer).toMatchObject({ kind: "question", choices: ["USD", "CAD", "AUD", "ARS"] });
    expect(answer.kind === "question" && shown(answer.question)).toContain("“Charge”");
    // A question that is clear, or about something else, stays as it is.
    for (const [question, choices] of [
      ["What currency is Charge?", ["CAD", "USD"]],
      ["Is Charge in CAD?", ["Yes", "No"]],
      ["Which kiln?", ["Kiln A", "Kiln B"]],
      ["Which display currency do you like?", []],
      ["What measure should I use?", []],
    ] as [string, string[]][]) {
      const { answer } = await ask(oneSymbol, "Total", [vague(question, choices)]);
      expect(answer).toEqual({ kind: "question", question, choices });
    }
  });

  it("is not asked for if it was confirmed when the table was brought in", async () => {
    const settled = table(
      ["Kiln", "Charge"],
      charges.map((row) => row.slice(0, 2)),
      { Charge: { type: "money", currency: "CAD" } },
    );
    const unread = plan({ ...(total("CAD", "").input as object), readAs: undefined });
    const { answer, figure } = await ask(settled, "Show total Charge", [unread]);
    expect(figure).toBe("200.75");
    expect(answer).toMatchObject({ limitations: ["only_records_you_may_see"] });
  });

  it("is asked for without a value of the table", async () => {
    const { answer, seen } = await ask(oneSymbol, "Total Charge", [total("CAD", "Charge")]);
    expect(answer.kind).toBe("question");
    expect(JSON.stringify([answer, seen])).not.toMatch(/50\.50|150\.25|Kiln A/);
  });
});

describe("numbers that could be names", () => {
  const lockers = table(
    ["Locker", "Keys"],
    [
      ["East", 101],
      ["West", 102],
      ["Hall", 103],
    ],
  );
  const keys = (words: string) =>
    plan({
      kind: "summary",
      measures: [{ as: "total", op: "sum", field: "Keys" }],
      readAs: [{ field: "Keys", option: "quantity", words }],
    });
  const asked = [person("Total Keys"), you("Is Keys a quantity, or codes?")];

  it("are added up only if the person says that they are amounts", async () => {
    for (const request of ["Total Keys", "إجمالي Keys كام؟", "egmaly Keys kam?"]) {
      const { answer } = await ask(lockers, request, [keys(request)]);
      expect(answer.kind, request).toBe("question");
      if (answer.kind === "question") expect(shown(answer.question)).toMatch(/“Keys”|«Keys»/);
    }
    for (const [request, earlier] of [
      ["Total Keys. Keys are quantities", []],
      ["Quantities", asked],
      ["a quantity, not codes", asked],
      ["كميات", asked],
      ["kemeyat", asked],
    ] as [string, Turn[]][]) {
      const { figure } = await ask(lockers, request, [keys(request)], { earlier });
      expect(figure, request).toBe("306");
    }
    // These ask about the column, and do not say what it is.
    for (const request of ["هي الكمية كام؟", "Is quantity in Keys high?", "Are codes used?"]) {
      expect((await ask(lockers, request, [keys(request)])).figure, request).toBe("question");
    }
    for (const request of ["Codes", "أكواد", "not a quantity"]) {
      const { figure } = await ask(lockers, request, [keys(request)], { earlier: asked });
      expect(figure, request).toBe("declined");
    }
  });
});

describe("what the code asks can be answered", () => {
  const DAYS: Cell[] = ["03/04/2026", "04/03/2026", "05/06/2026"];
  const PRICES: Cell[] = ["$50.50", "$150.25", "$3"];
  const NUMBERS: Cell[] = [101, 102, 103];
  const profileOf = (name: string, cells: Cell[]) =>
    profileFor(
      table(
        ["Who", name],
        [...cells.entries()].map(([index, cell]) => [`w${index}`, cell]),
      ),
    );

  // Names that are themselves a part of an answer, or look like one.
  const NAMES = [
    ...[
      "Logged",
      "Day",
      "Month",
      "Date",
      "First",
      "Order",
      "Quantity",
      "Count",
      "Code",
      "ID",
      "Amount",
    ],
    ...["CAD", "USD", "Currency", "No", "Yes", "Show", "Display date", "Fee ($)", "a/b", "C++ (x)"],
    ...["اليوم", "الشهر", "الكمية", "العملة", "كود", "التاريخ"],
  ];
  it.each(NAMES)("for a column called %s, once, and never by a yes to two ways", (name) => {
    for (const cells of [DAYS, PRICES, NUMBERS]) {
      const profile = profileOf(name, cells);
      const field = profile.fields[1];
      const open = field && openReading(field);
      if (!open) throw new Error("nothing is open");
      for (const language of ["en", "ar"] as const) {
        const asked = askReading(name, open, language);
        if (!asked) throw new Error("no question");
        const right = open.kind === "currency_symbol" ? asked.choices : open.options;
        const said = (...texts: string[]) =>
          readingSaid(name, profile, [person("Total?"), you(asked.question), ...texts.map(person)]);
        expect(asked.choices.map((choice) => said(choice))).toEqual(right);
        expect(asked.choices.map((choice) => said(choice, "And now?"))).toEqual(
          right.map(() => null),
        );
        expect([said("Yes"), said("أيوه"), said("I don't know")]).toEqual([null, null, null]);
      }
    }
  });

  it("with a number, by picking it or by a yes", () => {
    const filters = [
      ...(["equals", "not_equals", "less_than", "at_most", "more_than", "at_least"] as const).map(
        (op) => ({ field: "Paid", op, value: 1_250_000, currency: "EGP" }),
      ),
      { field: "Paid", op: "between" as const, from: 10, to: 2500.75 },
      { field: "Paid", op: "in" as const, values: [3, 14, 1500] },
    ];
    for (const filter of filters) {
      const numbers = Object.values(filter)
        .flat()
        .filter((one) => typeof one === "number");
      for (const language of ["en", "ar"] as const) {
        const { question = "", choices = [] } = askNumber(filter, language) ?? {};
        const [yes = "", no = ""] = choices;
        for (const text of [question, yes]) {
          expect([...numbersIn([text])], text).toEqual(expect.arrayContaining(numbers.map(String)));
        }
        expect(numbersIn([no]).size).toBe(0);
        expect(question).not.toMatch(/(?:^| )(?:or|أو|ولا) /);
      }
    }
    expect(askNumber({ field: "“Pay” 5", op: "equals", value: 1 }, "en")).toBeNull();
  });

  it.each<[string, string | null]>([
    ["Only April please", null],
    ["Total up to 3 April", null],
    ["this month", null],
    ["The first", null],
    ["By day", null],
    ["الشهر ده بس", null],
    ["April", "day_first"],
    ["not the month", "day_first"],
    ["يوم ٣ أبريل", "day_first"],
    ["March 4th", "month_first"],
    ["shahr", "month_first"],
  ])("with a reply that is the answer, and not a new request: %s", (reply, right) => {
    const profile = profileOf("Logged", DAYS);
    const field = profile.fields[1];
    const open = field && openReading(field);
    const { question = "" } = (open && askReading("Logged", open, "en")) ?? {};
    const turns = [person("Total in March"), you(question), person(reply)];
    expect(readingSaid("Logged", profile, turns)).toBe(right);
  });

  it.each<[string, string | null]>([
    ["Convert it to CAD", null],
    ["Show it in CAD", null],
    ["حوّلها لـ CAD", null],
    ["not CAD", null],
    ["dollars", null],
    ["try again", null],
    ["all", null],
    ["Charge is CAD", "CAD"],
    ["CAD not USD", "CAD"],
    ["Show the total, it is CAD", "CAD"],
    ["dolar kanady", "CAD"],
  ])("with a currency, and not with a wish: %s", (reply, right) => {
    const turns = [person("Total"), you("What currency is Charge?"), person(reply)];
    expect(readingSaid("Charge", profileOf("Charge", PRICES), turns)).toBe(right);
  });

  it("for the column that a reply or a correction is about", () => {
    const rows = PRICES.map((price) => [price, price, "EGP 5"]);
    const profile = profileFor(table(["Charge", "Deposit", "Paid"], rows));
    const said = (name: string, ...turns: Turn[]) =>
      readingSaid(name, profile, [person("Totals"), ...turns]);
    const [charge, deposit] = [you("What currency is Charge?"), you("What currency is Deposit?")];
    expect(said("Charge", charge, person("Deposit is CAD"))).toBeNull();
    expect(said("Charge", charge, person("Paid is EGP, Charge is CAD"))).toBe("CAD");
    const two = person("Charge is CAD and Deposit is USD");
    expect(said("Charge", charge, two)).toBe("CAD");
    const both = [charge, person("CAD"), deposit];
    expect(said("Charge", ...both, person("USD"))).toBe("CAD");
    expect(said("Charge", ...both, person("USD, and Charge is AUD, sorry"))).toBe("AUD");
    // Right after the answer, "no" is about what was asked last.
    const after = [...both, person("USD"), person("No, AUD")];
    expect([said("Charge", ...after), said("Deposit", ...after)]).toEqual([null, "AUD"]);
    const again = [...after, person("Sorry, CAD")];
    expect(said("Deposit", ...again)).toBe("CAD");
  });

  it("in the language of the person", () => {
    const profile = profileOf("إجمالي", NUMBERS);
    for (const text of [
      "Total minutes",
      "B2B sales in Q3",
      "3bedroom flats",
      "Total إجمالي",
      "CAD",
    ]) {
      expect(isArabic([person(text)], profile), text).toBe(false);
    }
    for (const text of ["egmaly el charge", "3ayez a3raf", "kam wa7ed?", "المبلغ كام؟"]) {
      expect(isArabic([person(text)], profile), text).toBe(true);
    }
    expect(isArabic([person("المبلغ كام؟"), you("بأنهي عملة؟"), person("CAD")], profile)).toBe(
      true,
    );
  });
});
