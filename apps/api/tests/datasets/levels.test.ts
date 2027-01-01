import { describe, expect, it } from "vitest";
import type { Dataset } from "../../src/modules/datasets/dataset.js";
import { discoverWithProfile } from "../../src/modules/datasets/discovery.js";
import { profileFor, runPlan } from "../../src/modules/datasets/engine.js";
import { checkPlan } from "../../src/modules/datasets/plan.js";
import { askWith } from "./asking.js";
import { open } from "./examples.js";

/*
 * Values that say how much there was at one moment. Whoever has 100 today and had 100 yesterday does not have 200. The records show
 * which columns are such, and no kind of business is known.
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
const levelsIn = (dataset: Dataset) =>
  Object.fromEntries(
    profileFor(open(dataset)).fields.flatMap(({ name, level }) => (level ? [[name, level]] : [])),
  );
const quantity = { type: "number" as const, adds: true };
const two = (value: number) => String(value).padStart(2, "0");
const MOVES = [40, -15, 60, -5, -30, 25, 80, -45, 10, -20, 35, 5];

/** Two accounts with a movement on each line, and what is there after it. */
function ledger([day, account, moved, left]: readonly [string, string, string, string]) {
  const has: Record<string, number> = { Alpha: 500, Beta: 90 };
  const rows = MOVES.flatMap((move, index) =>
    Object.keys(has).map((name, place): Row => {
      const change = move * (place + 1);
      has[name] = (has[name] ?? 0) + change;
      return [`2026-01-${two(index + 1)}`, name, `EGP ${change}`, `EGP ${has[name]}`];
    }),
  );
  return { columns: [day, account, moved, left], rows };
}

/** How much there was at the end of each month. */
const monthly = (value: string, things: readonly (readonly string[])[], names: readonly string[]) =>
  tableOf(
    ["Date", ...names, value],
    [31, 28, 31, 30].flatMap((last, month) =>
      things.map((thing, index): Row => [
        `2026-${two(month + 1)}-${last}`,
        ...thing,
        `EGP ${1000 + month * 37 + index * 250}`,
      ]),
    ),
  );

describe("how much there was at one moment", () => {
  it.each([
    ["Day", "Account", "Change", "Balance"],
    // Nothing in these names helps.
    ["Wann", "Zorp", "Blip", "Quux"],
    ["اليوم", "الحساب", "الحركة", "الباقي"],
  ] as const)("is known by what each line adds to the one before: %s, %s, %s, %s", (...names) => {
    const { columns, rows } = ledger(names);
    const level = { [names[3]]: { date: names[0], every: "day" } };
    expect(levelsIn(tableOf(columns, rows))).toEqual(level);
    // A statement can also begin with the newest.
    expect(levelsIn(tableOf(columns, rows.toReversed()))).toEqual(level);
  });

  it("is known if what came and what went stand in two columns, and without a date", () => {
    let left = 300;
    const rows = MOVES.map((move, index): Row => {
      left += move;
      return [
        `T${index}`,
        move > 0 ? `EGP ${move}` : "",
        move < 0 ? `EGP ${-move}` : "",
        `EGP ${left}`,
      ];
    });
    const level = { Left: { date: null, every: null } };
    expect(levelsIn(tableOf(["No", "In", "Out", "Left"], rows))).toEqual(level);
    expect(levelsIn(tableOf(["No", "In", "Out", "Left"], rows.toReversed()))).toEqual(level);
  });

  it("is known if several lines of one day stand in either order", () => {
    let left = 300;
    const rows = MOVES.map((move, index): Row => {
      left += move;
      return [`2026-01-0${1 + Math.floor(index / 4)}`, `EGP ${move}`, `EGP ${left}`];
    });
    for (const inOrder of [rows, rows.toReversed()]) {
      expect(levelsIn(tableOf(["Wann", "Blip", "Quux"], inOrder))).toMatchObject({
        Quux: { date: "Wann" },
      });
    }
  });

  it.each([
    ["Closing balance", [["Alpha"], ["Beta"], ["Gamma"]], ["Account"]],
    [
      "Stock value",
      [
        ["Cairo", "Ink"],
        ["Cairo", "Paper"],
        ["Giza", "Ink"],
        ["Giza", "Paper"],
      ],
      ["Store", "Item"],
    ],
    ["رصيد الحساب", [["أ"], ["ب"]], ["الحساب"]],
    ["Balance", [[]], []],
  ])("is known by its name and the same things again and again: %s", (name, things, names) => {
    expect(levelsIn(monthly(name, things, names))).toEqual({
      [name]: { date: "Date", every: "month" },
    });
  });
});

it("is there again in the same month of another year, whatever that month is called", () => {
  const names = ["January", "February", "March"];
  const rows = [2024, 2025, 2026].flatMap((year) =>
    names.map((name, month): Row => [name, `${year}-${two(month + 1)}-28`, `EGP ${year + month}`]),
  );
  expect(levelsIn(tableOf(["Month", "Date", "Balance"], rows))).toEqual({
    Balance: { date: "Date", every: "month" },
  });
});

describe("an amount that adds up", () => {
  it("is every balance in a list with one line for each account", () => {
    const rows = Array.from({ length: 24 }, (_, index): Row => [
      `Account ${index}`,
      index % 2 ? "Cairo" : "Giza",
      `2026-${two((index % 9) + 1)}-${two(index + 1)}`,
      `EGP ${index * 31 + 5}`,
    ]);
    expect(levelsIn(tableOf(["Account", "Branch", "Opened", "Balance"], rows))).toEqual({});
  });

  it("is what is left to pay of each bill", () => {
    const rows = Array.from({ length: 24 }, (_, index): Row => {
      const [bill, paid] = [100 + index * 7, (index % 5) * 20];
      return [
        `C${index % 4}`,
        `2026-01-${two(index + 1)}`,
        `EGP ${bill}`,
        `EGP ${paid}`,
        `EGP ${bill - paid}`,
      ];
    });
    expect(levelsIn(tableOf(["Customer", "Date", "Bill", "Paid", "Balance"], rows))).toEqual({});
  });

  it.each(["Stock sold", "Balance due", "Change in stock", "Income", "المخزون المباع"])(
    "is what came, went or is owed: %s",
    (name) => {
      expect(levelsIn(monthly(name, [["Alpha"], ["Beta"]], ["Account"]))).toEqual({});
    },
  );

  it("is every balance if there is only one day", () => {
    const rows = ["Alpha", "Beta", "Gamma"].map((name): Row => ["2026-01-31", name, "EGP 10"]);
    expect(levelsIn(tableOf(["Date", "Account", "Balance"], rows))).toEqual({});
  });
});

describe("a sum of what there was", () => {
  const table = monthly("Balance", [["Alpha"], ["Beta"]], ["Account"]);
  const access = open(table);
  const sum = (more: object = {}) => ({
    kind: "summary",
    measures: [{ as: "total", op: "sum", field: "Balance" }],
    ...more,
  });
  const inMonth = (month: string) =>
    sum({ where: [{ field: "Date", op: "equals", value: month }] });

  it.each([
    ["What is the total balance?", sum()],
    ["What is the total balance for each account?", sum({ groupBy: [{ field: "Account" }] })],
    ["What is the total balance in 2026?", inMonth("2026")],
    ["Total balance by quarter", sum({ groupBy: [{ field: "Date", bucket: "quarter" }] })],
    [
      "The total balance of 2026 so far and of last year",
      sum({
        compare: {
          field: "Date",
          current: { from: "2026-01-01", to: "today" },
          previous: { from: "2025-01-01", to: "2025-12-31" },
        },
      }),
    ],
    [
      "What is the total balance?",
      { kind: "summary", measures: [{ as: "x", op: "avg", field: "Balance" }] },
    ],
  ])("over several months is asked about: %s", async (text, plan) => {
    const { answer, calls } = await askWith(text, plan, { access });
    expect(calls).toBe(1);
    expect(answer).toMatchObject({ kind: "question" });
    const choices = answer.kind === "question" ? answer.choices.join("\n") : "";
    expect(choices).toMatch(/in 2026-04[^]*for each month[^]*average/);
    // The model does not know the days of this table, and does not learn them from the answer to this.
    expect(answer).toMatchObject({ hidden: ["2026-04"] });
  });

  it.each([
    ["What was the total balance in April 2026?", inMonth("2026-04"), "2472"],
    [
      "Total balance month by month",
      sum({ groupBy: [{ field: "Date", bucket: "month" }] }),
      "2250",
    ],
    [
      "What was the total balance in March and in April 2026?",
      sum({
        compare: {
          field: "Date",
          current: { from: "2026-04", to: "2026-04" },
          previous: { from: "2026-03", to: "2026-03" },
        },
      }),
      "2472",
    ],
  ])("within one is calculated: %s", async (text, plan, first) => {
    const { answer, calls, told } = await askWith(text, plan, { access });
    expect({ calls, told }).toEqual({ calls: 1, told: [] });
    expect(JSON.stringify(answer.kind === "answer" && answer.result)).toContain(`"${first}"`);
    expect(JSON.stringify(answer)).not.toContain("sum_over_time");
  });

  it("is explained to a model whose person has not asked for a total", async () => {
    const { answer, told } = await askWith("What is the balance?", sum(), { access });
    expect(told).toEqual(["sum_over_time"]);
    expect(answer.kind).toBe("question");
  });

  it("answers what the person chooses, also a sum of everything, which then says what it is", async () => {
    const first = await askWith("What is the total balance?", sum(), { access });
    if (first.answer.kind !== "question") throw new Error("no question");
    const { question, choices, hidden } = first.answer;
    const earlier = [
      { from: "person" as const, text: "What is the total balance?" },
      { from: "you" as const, text: question, hidden },
    ];
    const choose = (index: number, plan: object) =>
      askWith(choices.at(index) ?? "", plan, { access, earlier });
    // It sees a name in the place of the month, and gives it back.
    const latest = await choose(0, inMonth("known-value-1"));
    expect(latest.answer).toMatchObject({
      kind: "answer",
      plan: { where: [{ from: "2026-04-01", to: "2026-04-30" }] },
      result: { groups: [{ figures: { total: { value: "2472" } } }] },
    });
    const all = await choose(-1, sum());
    expect(all.answer.kind === "answer" && all.answer.result.evidence.warnings).toContainEqual({
      ...{ code: "sum_over_time", field: "Balance", measure: "total" },
    });
  });

  it("is never the first thing that is shown of a table", () => {
    const { discovery } = discoverWithProfile(access);
    expect(JSON.stringify(discovery)).not.toContain('"op":"sum"');
    const stock = open({
      ...table,
      interpretations: { Balance: { type: "money", currency: "EGP" } },
    });
    expect(JSON.stringify(discoverWithProfile(stock).discovery)).not.toContain('"op":"sum"');
  });

  it("is known for counted things too, once somebody has said that they are quantities", () => {
    const rows = [1, 2, 3, 4].flatMap((month) =>
      ["Ink", "Paper"].map((item, index): Row => [
        `2026-${two(month)}-01`,
        item,
        20 + month * 3 + index,
      ]),
    );
    const items = open(tableOf(["Date", "Item", "On hand"], rows, { "On hand": quantity }));
    const profile = profileFor(items);
    expect(profile.fields.at(-1)?.level).toEqual({ date: "Date", every: "month" });
    expect(JSON.stringify(discoverWithProfile(items).discovery)).not.toContain('"op":"sum"');
    const plan = checkPlan(
      { ...sum(), measures: [{ as: "n", op: "sum", field: "On hand" }], dataset: profile.dataset },
      profile,
    );
    expect(runPlan(items, plan).evidence.warnings.map(({ code }) => code)).toContain(
      "sum_over_time",
    );
  });

  it("is looked for in the largest table in a moment, also if most columns never change", () => {
    const days = ["Day", "Sent", "Paid"];
    const groups = Array.from({ length: 7 }, (_, index) => `Group ${index + 1}`);
    // Each of them could be what was added or taken away, and so could the difference of every two.
    const answers = Array.from({ length: 38 }, (_, index) => `Answer ${index + 1}`);
    let left = 400;
    const rows = Array.from({ length: 5_000 }, (_, index): Row => {
      const moved = ((index * 37) % 90) - 44;
      left += moved;
      const dayAfter = (count: number) =>
        new Date(Date.UTC(2012, 0, 1 + index + count)).toISOString().slice(0, 10);
      return [
        ...days.map((_day, count) => dayAfter(count)),
        ...groups.map((_group, place) => `g${(index * (place + 3)) % (5 + place * 20)}`),
        ...[moved, left],
        ...answers.map(() => 1),
      ];
    });
    const table = tableOf([...days, ...groups, "Moved", "Left", ...answers], rows);
    const start = performance.now();
    expect(Object.keys(levelsIn(table))).toEqual(["Left"]);
    // It took more than ten seconds before, in which the server answered nobody.
    expect(performance.now() - start).toBeLessThan(5_000);
  });
});
