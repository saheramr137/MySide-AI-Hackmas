import { describe, expect, it } from "vitest";
import type { Dataset } from "../../src/modules/datasets/dataset.js";
import { discoverWithProfile } from "../../src/modules/datasets/discovery.js";
import { profileFor } from "../../src/modules/datasets/engine.js";
import { askWith } from "./asking.js";
import { open } from "./examples.js";

/*
 * Two things that no code can read from a table: what a word means that somebody says in another language than its names, and whether a
 * value that is there for every month came in during it or was there at its end. The model says what it understood, and the code decides
 * what follows. Each plan here is one that a model could propose, also a wrong one.
 */

type Row = readonly (string | number)[];
const tableOf = (
  columns: readonly string[],
  rows: readonly Row[],
  interpretations?: Dataset["interpretations"],
): Dataset => ({
  ...{ id: "made-up", tenantId: "t1", version: 1, columns: [...columns] },
  rows: rows.map((row) => [...row]),
  ...(interpretations && { interpretations }),
});
const quantity = { type: "number" as const, adds: true };
const PRICES = [25, 30, 40, 55];
/** What for, how many, the price of one, and all of it. */
const priced = (names: readonly [string, string, string, string]) =>
  open(
    tableOf(
      names,
      Array.from({ length: 24 }, (_, index): Row => {
        const [count, price] = [3 + ((index * 7) % 11), PRICES[index % 4] ?? 0];
        return [
          ["Kestrel", "Orbit"][index % 2] ?? "",
          count,
          `USD ${price}`,
          `USD ${count * price}`,
        ];
      }),
      { [names[1]]: quantity },
    ),
  );
const work = priced(["Client", "Hours", "Hourly rate (USD)", "Invoiced (USD)"]);
const nights = priced(["Guest", "Nights", "Nightly price", "Paid"]);
const arabic = priced(["العميل", "الساعات", "سعر الساعة", "الفواتير"]);
/** No language has these words, so nothing but the numbers says which is the price. */
const invented = priced(["Wub", "Zib", "Zab", "Zob"]);

const sum = (field: string, asked?: string, more: object = {}) => ({
  kind: "summary",
  measures: [{ as: "x", op: "sum", field, ...(asked && { asked }) }],
  ...more,
});
const average = (field: string) => ({ kind: "summary", measures: [{ as: "x", op: "avg", field }] });

describe("a price that somebody names in another language than the table", () => {
  const cases = [
    ["إجمالي سعر الساعة بتاعي كام؟", work, "Invoiced (USD)", "Hourly rate (USD)"],
    ["egmaly se3r el sa3a kam?", work, "Invoiced (USD)", "Hourly rate (USD)"],
    ["مجموع أسعار الليلة كام؟", nights, "Paid", "Nightly price"],
    ["What is my total hourly rate?", arabic, "الفواتير", "سعر الساعة"],
    ["إجمالي سعر الواحدة كام؟", invented, "Zob", "Zab"],
  ] as const;

  it.each(cases)(
    "is never answered with the whole amount: %s",
    async (text, access, all, price) => {
      // A model that says what the words mean costs one call, and one that does not is told once.
      for (const [asked, calls, told] of [
        ["for_one", 1, []],
        [undefined, 2, ["price_or_whole"]],
        ["at_one_moment", 2, ["price_or_whole"]],
      ] as const) {
        const got = await askWith(text, sum(all, asked), { access });
        expect({ asked, kind: got.answer.kind, calls: got.calls, told: got.told }).toEqual({
          ...{ asked, kind: "question", calls, told },
        });
        const choices = got.answer.kind === "question" ? got.answer.choices.join("\n") : "";
        expect(choices).toContain(all);
        expect(choices).toContain(price);
      }
    },
  );

  it.each(cases)("is answered as the person then chooses: %s", async (text, access, all, price) => {
    const first = await askWith(text, sum(all, "for_one"), { access });
    if (first.answer.kind !== "question") throw new Error("no question");
    const { question, choices } = first.answer;
    const earlier = [
      { from: "person" as const, text },
      { from: "you" as const, text: question },
    ];
    for (const [index, plan] of [sum(all, "whole"), average(price)].entries()) {
      const { answer, calls } = await askWith(choices[index] ?? "", plan, { access, earlier });
      expect({ kind: answer.kind, calls }).toEqual({ kind: "answer", calls: 1 });
    }
  });

  it("is taken at the second try if they want to know what one costs", async () => {
    const { answer, told } = await askWith(
      "سعر الساعة كام؟",
      [sum("Invoiced (USD)"), average("Hourly rate (USD)")],
      { access: work },
    );
    expect(told).toEqual(["price_or_whole"]);
    expect(answer.kind === "answer" && answer.plan).toMatchObject({
      measures: [{ op: "avg", field: "Hourly rate (USD)" }],
    });
    const insisted = await askWith("سعر الساعة كام؟", sum("Invoiced (USD)", "for_one"), {
      access: work,
    });
    expect(insisted.answer.kind).toBe("question");
  });

  it("can also be a word for everything, and the model has to say so after it was told", async () => {
    const { answer, told, calls } = await askWith("إجمالي السعر كام؟", sum("Paid", "whole"), {
      access: nights,
    });
    expect({ kind: answer.kind, told, calls }).toEqual({
      ...{ kind: "answer", told: ["price_or_whole"], calls: 2 },
    });
  });

  it.each([
    ["إجمالي الفلوس اللي دخلت كام؟", work, sum("Invoiced (USD)")],
    ["إجمالي الساعات كام؟", work, sum("Hours")],
    ["What is the total amount invoiced?", work, sum("Invoiced (USD)", "whole")],
    ["What was paid in total?", nights, sum("Paid")],
    [
      "إجمالي Invoiced (USD) لكل عميل",
      work,
      sum("Invoiced (USD)", undefined, {
        groupBy: [{ field: "Client", said: "لكل عميل", names: ["client", "عميل"] }],
      }),
    ],
    ["متوسط سعر الساعة كام؟", work, average("Hourly rate (USD)")],
  ])("costs nothing where nobody speaks of a price: %s", async (text, access, plan) => {
    const { answer, told, calls } = await askWith(text, plan, { access });
    expect({ kind: answer.kind, told, calls }).toEqual({ kind: "answer", told: [], calls: 1 });
  });

  it("is not a part of the plan that is kept or shown", async () => {
    const { answer } = await askWith("Total invoiced", sum("Invoiced (USD)", "whole"), {
      access: work,
    });
    expect(JSON.stringify(answer)).not.toContain("asked");
  });
});

const two = (value: number) => String(value).padStart(2, "0");
/** One line for each thing and month. The numbers are the same, whatever the last column is called. */
const report = (value: string, unit = "") =>
  open(
    tableOf(
      ["Month end", "Place", value],
      [31, 28, 31, 30, 31, 30].flatMap((last, month) =>
        ["Red", "Blue", "Green"].map((place, index): Row => {
          const amount = 900 + month * 40 + index * 210;
          return [`2026-${two(month + 1)}-${last}`, place, unit ? `${unit} ${amount}` : amount];
        }),
      ),
      unit ? undefined : { [value]: quantity },
    ),
  );
const members = report("Members");

describe("one value for each thing in every period", () => {
  const repeatsIn = (access: Parameters<typeof profileFor>[0]) =>
    Object.fromEntries(
      profileFor(access).fields.flatMap(({ name, repeats }) => (repeats ? [[name, repeats]] : [])),
    );
  const monthly = { date: "Month end", every: "month" };

  it("is seen from the table alone, whatever the column is called", () => {
    for (const name of ["Members", "Income", "Quux", "المشتركين"]) {
      expect(repeatsIn(report(name))).toEqual({ [name]: monthly });
      expect(repeatsIn(report(name, "EGP"))).toEqual({ [name]: monthly });
    }
    // Something that is known to be a balance needs no question.
    expect(repeatsIn(report("Balance", "EGP"))).toEqual({});
  });

  it("is also a single line for each month, with one missing", () => {
    const rows = [1, 2, 3, 4, 6, 7, 8, 9].map((month): Row => [
      `2026-${two(month)}-01`,
      month * 11,
    ]);
    const access = open(tableOf(["When", "Quux"], rows, { Quux: quantity }));
    expect(repeatsIn(access)).toEqual({ Quux: { date: "When", every: "month" } });
  });

  it("is not something new in each month, and nothing is said about very few lines", () => {
    const offers = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((month): Row => [
      `L-${month}`,
      month % 2 ? "North" : "South",
      `2026-${two(month)}-0${month}`,
      `EGP ${month * 700}`,
    ]);
    expect(repeatsIn(open(tableOf(["No", "Place", "Since", "Price"], offers)))).toEqual({});
    const few = offers.slice(0, 5).map(([, , day = "", price = ""]) => [day, price]);
    expect(repeatsIn(open(tableOf(["Since", "Price"], few)))).toEqual({});
  });

  it("is no list of things that happened now and then", () => {
    const rows = Array.from({ length: 40 }, (_, index): Row => [
      `2026-${two(1 + (index % 6))}-${two(1 + ((index * 7) % 27))}`,
      ["Red", "Blue", "Green"][index % 3] ?? "",
      `EGP ${100 + index}`,
    ]);
    expect(repeatsIn(open(tableOf(["Day", "Place", "Spent"], rows)))).toEqual({});
  });

  it.each([
    ["How many members do we have in total?", "en"],
    ["إجمالي عدد الأعضاء كام؟", "ar"],
  ])("is asked about at once if it is how much there was: %s", async (text) => {
    const { answer, calls } = await askWith(text, sum("Members", "at_one_moment"), {
      access: members,
    });
    expect({ kind: answer.kind, calls }).toEqual({ kind: "question", calls: 1 });
    expect(answer.kind === "question" && answer.choices.join("\n")).toContain("2026-06");
    expect(answer).toMatchObject({ hidden: ["2026-06"] });
  });

  it("is explained to a model that has not said which of the two it is", async () => {
    const told = await askWith(
      "How many members do we have in total?",
      [sum("Members"), sum("Members", "at_one_moment")],
      { access: members },
    );
    expect(told.told).toEqual(["may_be_one_moment"]);
    expect(told.answer.kind).toBe("question");
    // What came in adds up, and the model can say so at once.
    const income = report("Income", "EGP");
    for (const [asked, calls] of [
      ["whole", 1],
      [undefined, 2],
    ] as const) {
      const got = await askWith("What is the total income?", sum("Income", asked), {
        access: income,
      });
      expect({ kind: got.answer.kind, calls: got.calls }).toEqual({ kind: "answer", calls });
    }
  });

  it.each([
    [
      "How many members were there in June 2026?",
      { where: [{ field: "Month end", op: "equals", value: "2026-06" }] },
    ],
    ["Members month by month", { groupBy: [{ field: "Month end", bucket: "month" }] }],
  ])("is real within one period, whatever it is: %s", async (text, more) => {
    for (const asked of [undefined, "at_one_moment", "whole"]) {
      const { answer, calls, told } = await askWith(text, sum("Members", asked, more), {
        access: members,
      });
      expect({ kind: answer.kind, calls, told }).toEqual({ kind: "answer", calls: 1, told: [] });
    }
  });

  it("is understood on days without a rule too, if the model says what it is", async () => {
    const days = [1, 4, 5, 13, 22, 40, 41, 77];
    const rows = days.flatMap((day, index) =>
      ["Red", "Blue"].map((place): Row => [
        new Date(Date.UTC(2026, 0, day)).toISOString().slice(0, 10),
        place,
        300 + index * 3,
      ]),
    );
    const access = open(tableOf(["Day", "Place", "Quux"], rows, { Quux: quantity }));
    expect(repeatsIn(access)).toEqual({});
    const got = await askWith("Total quux?", sum("Quux", "at_one_moment"), { access });
    expect({ kind: got.answer.kind, calls: got.calls }).toEqual({ kind: "question", calls: 1 });
  });

  it("adds up where each thing is there once, also if it is how much there is", async () => {
    const rows = Array.from({ length: 12 }, (_, index): Row => [
      `Club ${index}`,
      `2026-0${1 + (index % 9)}-15`,
      40 + index,
    ]);
    const access = open(tableOf(["Club", "Founded", "Members"], rows, { Members: quantity }));
    const got = await askWith("Total members?", sum("Members", "at_one_moment"), { access });
    expect({ kind: got.answer.kind, calls: got.calls }).toEqual({ kind: "answer", calls: 1 });
  });

  it("is shown for its own periods, also over so many years that quarters would be usual", () => {
    const rows = Array.from({ length: 48 }, (_, index): Row => [
      `${2022 + Math.floor(index / 12)}-${two((index % 12) + 1)}-01`,
      500 + index,
    ]);
    const access = open(tableOf(["When", "Quux"], rows, { Quux: quantity }));
    const plans = (discoverWithProfile(access).discovery.overview ?? []).map(({ plan }) => plan);
    expect(plans).toContainEqual(
      expect.objectContaining({ groupBy: [{ field: "When", bucket: "month" }] }),
    );
    expect(JSON.stringify(plans)).not.toContain("quarter");
  });

  it("is never added up over time before anybody has asked", () => {
    for (const access of [members, report("Quux", "EGP")]) {
      const { questions, overview } = discoverWithProfile(access).discovery;
      const plans = [...questions, ...(overview ?? [])].map(({ plan }) => plan);
      const sums = plans.filter(
        (plan) => plan.kind === "summary" && plan.measures.some(({ op }) => op === "sum"),
      );
      expect(sums.length).toBeGreaterThan(0);
      for (const plan of sums) {
        expect(plan).toMatchObject({ groupBy: [{ field: "Month end", bucket: "month" }] });
      }
    }
  });
});
