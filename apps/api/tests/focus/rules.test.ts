import type { FocusContent } from "@myside/contracts";
import { describe, expect, it } from "vitest";
import type { Cell } from "../../src/modules/datasets/dataset.js";
import type { Access } from "../../src/modules/datasets/engine.js";
import { compareView, scopeOf } from "../../src/modules/focus/contrast.js";
import { openDesk, type Remembered } from "../../src/modules/focus/desk.js";
import { makePage } from "../../src/modules/focus/page.js";
import { resolvePeriod } from "../../src/modules/focus/periods.js";
import { profileFor } from "../../src/modules/datasets/engine.js";
import { readStatement, type Statement } from "../../src/modules/focus/statement.js";
import { open } from "../datasets/examples.js";

/* Rules of somebody who counts kilometres, kilowatts or seedlings. The sentences were written before the code could read them. */

const table = (columns: string[], rows: Cell[][], version = 1): Access =>
  open({ id: "t", tenantId: "t1", version, columns, rows });

/** A garden: nothing here has to do with money, and its columns stand in another order. */
const GARDEN: Cell[][] = [
  ["North", 12, "2026-03-02", 30, "Fern"],
  ["South", 20, "2026-03-15", 18, "Moss"],
  ["North", 9, "2026-04-04", 41, "Fern"],
  ["South", 14, "2026-04-20", 22, "Ivy"],
  ["North", 30, "2026-06-09", 15, "Moss"],
  ["South", 5, "2026-06-21", 52, "Ivy"],
];
const garden = table(["Bed", "Litres used", "Watered on", "Minutes", "Plant"], GARDEN);
const pageOf = (contents: readonly FocusContent[], access = garden, today = "2026-07-01") => {
  const remembered: Remembered[] = contents.map((content, index) => ({
    ...{ id: String(index), content },
  }));
  return makePage(openDesk(access, remembered, today), remembered);
};
const plain = (text = "") => text.replace(/[\u2066-\u2069]/g, "");
const read = (text: string, more: object = {}, access = garden): Statement | null =>
  readStatement(
    text,
    profileFor(access),
    { contents: [], hasAnswer: false, view: null, ...more },
    false,
  );
const contentsOf = (text: string, more?: object, access?: Access) => {
  const statement = read(text, more, access);
  return statement?.kind === "remember" ? statement.contents : statement;
};
const LITRES = { op: "sum" as const, field: "Litres used" };

describe("rules about a table that has nothing to do with money", () => {
  it("are read from sentences that nobody has listed", () => {
    const june = { kind: "fixed", from: "2026-06-01", to: "2026-06-30" };
    const expected: [string, object[]][] = [
      [
        "Keep litres used under 40 a month",
        [{ kind: "goal", measure: LITRES, target: "40", every: "month", isLimit: true }],
      ],
      [
        "For June 2026 we want litres used to stay below 40",
        [
          {
            ...{ kind: "goal", measure: LITRES, target: "40", every: "month", isLimit: true },
            period: june,
          },
        ],
      ],
      [
        "Highlight anything above forty minutes per bed",
        [
          {
            ...{ kind: "flag", field: "Minutes", op: "more_than", value: "40", by: "Bed" },
            ...{ every: "month", period: { kind: "latest" } },
          },
        ],
      ],
      [
        "Warn me when Minutes exceed half an hour",
        [{ kind: "flag", field: "Minutes", op: "more_than", value: "30", by: null }],
      ],
      [
        "By round I mean Minutes. Flag rounds of at least 30 in June by plant",
        [
          { kind: "meaning", field: "Minutes", means: "round" },
          {
            ...{ kind: "flag", field: "Minutes", op: "at_least", value: "30", by: "Plant" },
            period: june,
          },
        ],
      ],
      ["June is complete", [{ kind: "coverage", through: "2026-06-30", open: null }]],
      ["June isn't complete yet", [{ kind: "coverage", through: null, open: "2026-06-30" }]],
      [
        "Our quarterly litres target for the latest complete quarter is 50",
        [
          {
            ...{ kind: "goal", measure: LITRES, target: "50", every: "quarter" },
            period: { kind: "latest_complete" },
          },
        ],
      ],
    ];
    for (const [text, contents] of expected) {
      expect([text, contentsOf(text)]).toMatchObject([text, contents]);
    }
  });

  it("are read whole, or say that something was not understood", () => {
    const period = { kind: "fixed", from: "2026-06-01", to: "2026-06-30" };
    expect(
      contentsOf("I'd like June 2026's litres used to reach 40 a month, split by bed"),
    ).toMatchObject([
      { kind: "breakdown", field: "Bed" },
      { kind: "goal", measure: LITRES, target: "40", every: "month", period },
    ]);
    const statement = read("We want 7 split by bed. I prefer tables.");
    // In their own words, so that they know what to say again.
    expect(statement).toMatchObject({ kind: "remember", left: ["We want 7 split by bed"] });
  });

  it("are not read from questions about the records", () => {
    for (const text of [
      "Which bed used more than 20 litres?",
      "How many minutes over 30 were there in June?",
      "What changed in the plants?",
      "Show me the top 5 beds",
      "What if it had rained twice as much?",
      "Compare North and South",
    ]) {
      const statement = read(text);
      expect([text, statement?.kind ?? null]).toEqual([text, null]);
    }
  });

  it("are asked about where a limit could be for several columns", () => {
    const statement = read("Flag anything over 20");
    expect(statement).toMatchObject({
      kind: "ask",
      choices: [
        { name: "Litres used", text: "Flag Litres used over 20" },
        { name: "Minutes", text: "Flag Minutes over 20" },
      ],
    });
    const [first] = statement?.kind === "ask" ? statement.choices : [];
    expect(contentsOf(first?.text ?? "")).toMatchObject([
      { kind: "flag", field: "Litres used", value: "20" },
    ]);
  });

  it("are asked about where an amount was said, and not of what", () => {
    const statement = read("My monthly target is 40");
    expect(statement).toMatchObject({
      kind: "ask",
      choices: [{ text: "My monthly Litres used target is 40" }, {}],
    });
    const [first] = statement?.kind === "ask" ? statement.choices : [];
    expect(contentsOf(first?.text ?? "")).toMatchObject([{ kind: "goal", measure: LITRES }]);
    // A column can be called "Amount", which is also a word for anything.
    const table_ = table(
      ["Day", "Amount (EGP)"],
      [
        ["2026-05-01", "EGP 10"],
        ["2026-05-02", "EGP 20"],
      ],
    );
    expect(contentsOf("My monthly amount limit is 9,000 EGP", {}, table_)).toMatchObject([
      {
        kind: "goal",
        measure: { op: "sum", field: "Amount (EGP)" },
        target: "9000",
        isLimit: true,
      },
    ]);
  });

  it("keep a month that was chosen when only the amount changes", () => {
    const period = { kind: "fixed", from: "2026-04-01", to: "2026-04-30" };
    const before = { kind: "goal", measure: LITRES, target: "40", every: "month", isLimit: true };
    const contents = [{ ...before, period }];
    expect(contentsOf("My monthly litres limit is 45", { contents })).toMatchObject([
      { kind: "goal", target: "45", isLimit: true, period },
    ]);
  });

  it("show less as good where less is wanted, and a month without records as a gap", () => {
    const limit: FocusContent = {
      ...{ kind: "goal", measure: LITRES, target: "40", every: "month", isLimit: true },
      unit: null,
    };
    const page = pageOf([limit, { kind: "coverage", through: "2026-06-30", open: null }]);
    expect(page.goal?.progress).toMatchObject({
      ...{ status: "kept", actual: { value: "35", unit: null }, apart: { value: "5" } },
      // Nothing was written down in May, so June is compared with nothing and not with zero.
      comparison: null,
    });
    expect(page.timeline?.points.map(({ figure, records }) => [figure?.value, records])).toEqual([
      ["32", 2],
      ["23", 2],
      [undefined, 0],
      ["35", 2],
    ]);
    expect(page.timeline?.points[3]?.change).toBeNull();
    expect(page.timeline?.target).toMatchObject({ value: "40" });
    expect(plain(page.finding?.text.en)).toBe("June 2026 is 5 under your 40 Litres used limit.");
  });
});

describe("a rule that the data does not fit any more", () => {
  const MONEY = (unit: string) =>
    table(
      ["Day", "Team", "Cost"],
      ["2026-05-01", "2026-05-20", "2026-06-03"].map((day, index) => [
        ...[day, ["Red", "Blue"][index % 2] ?? ""],
        `${unit} ${(index + 1) * 10}`,
      ]),
    );
  const COST = { op: "sum" as const, field: "Cost" };
  const goal = (more: object = {}): FocusContent => ({
    ...{ kind: "goal", measure: COST, target: "25", every: "month", isLimit: true, unit: "EGP" },
    ...more,
  });

  it("shows nothing old, and says why", () => {
    const changed = pageOf([goal()], MONEY("USD"));
    expect([changed.goal, changed.problems]).toEqual([null, { "0": "unit_changed" }]);
    expect(pageOf([goal()], MONEY("EGP")).problems).toEqual({});
    const gone = pageOf([goal({ measure: { op: "sum", field: "Price" } })], MONEY("EGP"));
    expect(gone.problems).toEqual({ "0": "column_gone" });
    const empty = pageOf(
      [goal({ period: { kind: "fixed", from: "2026-01-01", to: "2026-01-31" } })],
      MONEY("EGP"),
    );
    expect([empty.goal, empty.problems]).toEqual([null, { "0": "no_values" }]);
    const open = pageOf([goal({ period: { kind: "latest_complete" } })], MONEY("EGP"));
    expect(open.problems).toEqual({ "0": "no_complete_period" });
  });

  it("never adds amounts of several currencies", () => {
    const mixed = table(
      ["Day", "Cost"],
      [
        ["2026-05-01", "EGP 10"],
        ["2026-05-02", "USD 10"],
      ],
    );
    expect(pageOf([goal()], mixed).problems).toEqual({ "0": "unit_changed" });
  });
});

describe("numbers that are easy to get wrong", () => {
  const nets = (values: [string, string, number | null][]) =>
    table(
      ["Day", "Group", "Net change"],
      values.map(([day, group, value]) => [day, group, value]),
    );
  const NET = { op: "sum" as const, field: "Net change" };

  it("has no percentage from zero, and keeps totals below zero", () => {
    const access = nets([
      ["2026-05-02", "A", -5],
      ["2026-05-03", "B", 5],
      ["2026-06-02", "A", -7],
      ["2026-06-03", "B", 3],
      ["2026-06-04", "B", null],
    ]);
    const desk = openDesk(access, [], "2026-07-01");
    const view = compareView(desk, { ...scopeOf(desk), measure: NET });
    expect(view?.total).toMatchObject({
      ...{ previous: { value: "0" }, current: { value: "-4" }, change: { value: "-4" } },
      changePercent: { value: null, reason: "zero_denominator" },
    });
    // Two changes of the same size stand in the order of their names.
    expect(view?.rows.map(({ label, change }) => [label, change.value])).toEqual([
      ["A", "-2"],
      ["B", "-2"],
    ]);
    const goal: FocusContent = {
      ...{ kind: "goal", measure: NET, target: "10", every: "month", isLimit: false },
    };
    const page = pageOf([goal], access);
    expect(page.goal?.progress).toMatchObject({
      ...{ actual: { value: "-4" }, apart: { value: "14" }, reached: { value: "-40" } },
    });
    // Parts of something below zero have no share.
    expect(page.goal?.contributors.every(({ share }) => share === null)).toBe(true);
  });

  it("adds up to the whole also for a group that is new", () => {
    const access = nets([
      ["2026-05-02", "A", 10],
      ["2026-05-03", "A", 10],
      ["2026-05-04", "A", 0],
      ["2026-06-02", "A", 15],
      ["2026-06-03", "C", 6],
      ["2026-06-04", "C", 1],
      ["2026-06-09", "B", 1],
      ["2026-06-10", "B", 0],
    ]);
    const desk = openDesk(access, [], "2026-07-01");
    const view = compareView(desk, { ...scopeOf(desk), measure: NET });
    const sum = view?.rows.reduce((all, { change }) => all + Number(change.value), 0);
    expect([view?.total.change.value, sum]).toEqual(["3", 3]);
    expect(view?.rows.find(({ label }) => label === "C")).toMatchObject({
      ...{ previous: { value: null, reason: "no_records" }, change: { value: "7" } },
    });
  });
});

describe("periods", () => {
  const range = { from: "2026-01-10", to: "2026-05-20" };
  const resolve = (
    ...[period, every, through]: [
      Parameters<typeof resolvePeriod>[0],
      "month" | "quarter",
      string | null,
    ]
  ) => resolvePeriod(period, every, range, "2026-12-31", { through, notYet: null });

  it("are complete only where somebody has said so", () => {
    expect(resolve(undefined, "month", null)).toMatchObject({
      ...{ isComplete: false, confirmedDays: null },
      span: { from: "2026-05-01", to: "2026-05-20" },
      compared: { from: "2026-04-01", to: "2026-04-20" },
    });
    expect(resolve(undefined, "month", "2026-05-31")).toMatchObject({
      ...{ isComplete: true, span: { from: "2026-05-01", to: "2026-05-31" } },
      compared: { from: "2026-04-01", to: "2026-04-30" },
    });
    expect(resolve(undefined, "month", "2026-05-15")?.confirmedDays).toBe(15);
  });

  it("move with the data only if they were asked to", () => {
    const march = { kind: "fixed", from: "2026-03-01", to: "2026-03-31" } as const;
    expect(resolve(march, "month", "2026-05-31")?.whole).toEqual({
      ...{ from: "2026-03-01", to: "2026-03-31" },
    });
    expect(resolve({ kind: "latest_complete" }, "month", "2026-04-30")?.whole.from).toBe(
      "2026-04-01",
    );
    // A day in the middle of May completes April, and not May.
    expect(resolve({ kind: "latest_complete" }, "month", "2026-05-12")?.whole.from).toBe(
      "2026-04-01",
    );
    expect(resolve({ kind: "latest_complete" }, "quarter", "2026-05-31")?.whole.from).toBe(
      "2026-01-01",
    );
    expect(resolve({ kind: "latest_complete" }, "month", null)).toBeNull();
  });
});
