import { describe, expect, it } from "vitest";
import type { Dataset } from "../../src/modules/datasets/dataset.js";
import { profileFor } from "../../src/modules/datasets/engine.js";
import { askWith } from "./asking.js";
import { open } from "./examples.js";

/*
 * What somebody names, and what stands close to it: the price of one hour, its average, what was earned for each hour, and everything
 * that was invoiced. All four are true numbers, and only one of them is the answer. Each plan here is one that a model could propose.
 */

const RATES = [25, 30, 40, 55];
/** Without a currency, the numbers alone have to show which of the columns is the price. */
const jobs = (names: readonly [string, string, string, string], unit = "USD "): Dataset => ({
  ...{ id: "made-up", tenantId: "t1", version: 1, columns: ["Client", "Day", ...names] },
  rows: Array.from({ length: 24 }, (_, index) => {
    const [count, price] = [3 + ((index * 7) % 11), RATES[index % 4] ?? 0];
    return [
      ["Kestrel", "Orbit", "Humble Pixel"][index % 3] ?? "",
      `2026-0${(index % 3) + 1}-1${index % 7}`,
      ...[count, `${unit}${price}`, `${unit}${count * price}`, `${unit}${count * price - 20}`],
    ];
  }),
  interpretations: {
    [names[0]]: { type: "number", adds: true },
    ...(unit === "" &&
      Object.fromEntries(
        names.slice(1).map((name) => [name, { type: "number" as const, adds: true }]),
      )),
  },
});
const summary = (measure: object, more: object = {}) => ({
  kind: "summary",
  measures: [{ as: "x", ...measure }],
  ...more,
});
const sum = (field: string) => summary({ op: "sum", field });
const average = (field: string) => summary({ op: "avg", field });
const divided = (of: string, per: string) =>
  summary({ op: "ratio", of: { op: "sum", field: of }, per: { op: "sum", field: per } });

const work = open(jobs(["Hours", "Hourly rate (USD)", "Invoiced (USD)", "Net income (USD)"]));
const shop = open(jobs(["Units", "Unit price (USD)", "Total sales (USD)", "Net sales (USD)"]));
const arabic = open(jobs(["الساعات", "سعر الساعة", "الفواتير", "الصافي"]));

describe("what the person has named is calculated at once", () => {
  it.each([
    ["What is my average hourly rate?", average("Hourly rate (USD)")],
    ["What is my hourly rate?", average("Hourly rate (USD)")],
    ["What is my highest hourly rate?", summary({ op: "max", field: "Hourly rate (USD)" })],
    ["How much did I invoice per hour?", divided("Invoiced (USD)", "Hours")],
    ["What was my revenue per hour?", divided("Invoiced (USD)", "Hours")],
    ["What was my net income per hour in total?", divided("Net income (USD)", "Hours")],
    ["What is the total amount I invoiced?", sum("Invoiced (USD)")],
    ["How much did I earn altogether?", sum("Invoiced (USD)")],
    ["How many hours did I work in total?", sum("Hours")],
    [
      "Total invoiced for each client",
      { ...sum("Invoiced (USD)"), groupBy: [{ field: "Client" }] },
    ],
    [
      "How many jobs had an hourly rate above 30?",
      {
        ...summary({ op: "count" }),
        where: [{ field: "Hourly rate (USD)", op: "more_than", value: 30 }],
      },
    ],
    [
      "Total invoiced for jobs with an hourly rate above 30",
      {
        ...sum("Invoiced (USD)"),
        where: [{ field: "Hourly rate (USD)", op: "more_than", value: 30 }],
      },
    ],
  ])("%s", async (text, plan) => {
    const { answer, told, calls } = await askWith(text, plan, { access: work });
    expect({ kind: answer.kind, told, calls }).toEqual({ kind: "answer", told: [], calls: 1 });
    expect(answer.kind === "answer" && answer.limitations).toEqual(["only_records_you_may_see"]);
  });

  it.each([
    ["What is the average unit price?", average("Unit price (USD)")],
    ["What are the total sales?", sum("Total sales (USD)")],
    ["How much did we sell altogether?", sum("Total sales (USD)")],
    ["What are the net sales?", sum("Net sales (USD)")],
    ["How many units did we sell?", sum("Units")],
    ["Total sales per unit", divided("Total sales (USD)", "Units")],
  ])("%s", async (text, plan) => {
    const { answer, told, calls } = await askWith(text, plan, { access: shop });
    expect({ kind: answer.kind, told, calls }).toEqual({ kind: "answer", told: [], calls: 1 });
  });
});

describe("something else is never given in its place", () => {
  const instead = [
    ["invoiced for each hour", divided("Invoiced (USD)", "Hours")],
    ["invoiced", sum("Invoiced (USD)")],
    ["the average rate", average("Hourly rate (USD)")],
    ["the rates added up", sum("Hourly rate (USD)")],
    ["the hours", sum("Hours")],
  ] as const;
  it.each(instead)("a total hourly rate: %s", async (_, plan) => {
    const { answer, calls } = await askWith("What is my total hourly rate?", plan, {
      access: work,
    });
    expect({ kind: answer.kind, calls }).toEqual({ kind: "question", calls: 1 });
    // Each of the meanings, in words that can be sent as they are.
    const said =
      answer.kind === "question"
        ? answer.choices.map((one) => one.replace(/[\u2066-\u2069]/g, ""))
        : [];
    expect(said).toEqual([
      "The total of Invoiced (USD)",
      "The average Hourly rate (USD)",
      "Invoiced (USD) divided by Hours",
      "Add them up anyway",
    ]);
  });

  it.each([
    [0, sum("Invoiced (USD)")],
    [1, average("Hourly rate (USD)")],
    [2, divided("Invoiced (USD)", "Hours")],
    [3, sum("Hourly rate (USD)")],
  ])("each of the choices is answered, and not asked about again: %s", async (index, plan) => {
    const text = "What is my total hourly rate?";
    const { answer } = await askWith(text, plan, { access: work });
    if (answer.kind !== "question") throw new Error("no question");
    const chosen = await askWith(answer.choices[index] ?? "", plan, {
      access: work,
      earlier: [
        { from: "person", text },
        { from: "you", text: answer.question },
      ],
    });
    expect({ kind: chosen.answer.kind, calls: chosen.calls }).toEqual({ kind: "answer", calls: 1 });
  });

  it("is told to a model that takes another column, and then asked", async () => {
    const plan = divided("Invoiced (USD)", "Hours");
    const insisted = await askWith("What is my hourly rate?", plan, { access: work });
    expect(insisted.told).toEqual(["other_field"]);
    expect(insisted.answer).toMatchObject({ kind: "question" });
    const corrected = await askWith(
      "What is my hourly rate?",
      [plan, average("Hourly rate (USD)")],
      { access: work },
    );
    expect(corrected.answer).toMatchObject({ kind: "answer" });
  });

  it.each([
    ["What is the unit price?", shop, sum("Total sales (USD)")],
    ["What is the unit price?", shop, divided("Net sales (USD)", "Units")],
    ["سعر الساعة كام؟", arabic, divided("الفواتير", "الساعات")],
  ])("another price, also in Arabic: %s", async (text, access, plan) => {
    const { answer, told } = await askWith(text, plan, { access });
    expect(told).toEqual(["other_field"]);
    expect(answer.kind).toBe("question");
  });

  it("a total in Arabic is asked about in Arabic", async () => {
    const plan = divided("الفواتير", "الساعات");
    const { answer, calls } = await askWith("إجمالي سعر الساعة بتاعي كام؟", plan, {
      access: arabic,
    });
    expect(calls).toBe(1);
    expect(answer.kind === "question" && answer.question).toContain("لوحدة واحدة");
    // Asked in Arabic about English names, only the plan can show it.
    const mixed = await askWith(
      "إجمالي سعر الساعة بتاعي كام؟",
      divided("Invoiced (USD)", "Hours"),
      { access: work },
    );
    expect(mixed.answer.kind).toBe("question");
  });

  it("any other amount can be a word for something else, so the model decides after it was told", async () => {
    const { answer, told } = await askWith(
      "What did we keep after costs from the units?",
      sum("Net sales (USD)"),
      { access: shop },
    );
    expect(told).toEqual(["other_field"]);
    expect(answer.kind).toBe("answer");
  });

  it("the money is not given for a count that they named, and the right column is taken at the second try", async () => {
    const byClient = { groupBy: [{ field: "Client" }] };
    const { answer, told } = await askWith(
      "Units for each client",
      [
        summary({ op: "sum", field: "Total sales (USD)" }, byClient),
        summary({ op: "sum", field: "Units" }, byClient),
      ],
      { access: shop },
    );
    expect(told).toEqual(["other_field"]);
    expect(answer.kind === "answer" && answer.plan).toMatchObject({
      measures: [{ op: "sum", field: "Units" }],
    });
  });
});

describe("which column is the price", () => {
  const wholesOf = (dataset: Dataset) =>
    Object.fromEntries(
      profileFor(open(dataset)).fields.flatMap(({ name, unadded }) =>
        unadded ? [[name, unadded]] : [],
      ),
    );

  it("is known without a currency from its name", () => {
    expect(wholesOf(jobs(["Hours", "Rate", "Fee total", "Net"], ""))).toEqual({
      Rate: { whole: "Fee total", count: "Hours" },
    });
  });

  it("is not guessed where neither a name nor a fraction shows it", () => {
    expect(wholesOf(jobs(["Zib", "Zab", "Zob", "Net"], ""))).toEqual({});
  });

  it("is the one with fractions where the names say nothing", () => {
    const { rows, ...table } = jobs(["Zib", "Zab", "Zob", "Net"], "");
    const halves = rows.map(([client, day, count, price]) => {
      const one = Number(price) + 0.5;
      return [client, day, count, one, Number(count) * one, 1].map((cell) => cell ?? "");
    });
    expect(wholesOf({ ...table, rows: halves })).toEqual({ Zab: { whole: "Zob", count: "Zib" } });
  });

  it("is a rate or an average by its name, unless somebody has said that it adds up", () => {
    const table: Dataset = {
      ...{ id: "made-up", tenantId: "t1", version: 1, columns: ["Team", "Average score"] },
      rows: Array.from({ length: 12 }, (_, index) => [index % 2 ? "Red" : "Blue", 60.5 + index]),
    };
    expect(wholesOf(table)).toEqual({ "Average score": { whole: null } });
    const said = { "Average score": { type: "number" as const, adds: true } };
    expect(wholesOf({ ...table, interpretations: said })).toEqual({});
  });
});
