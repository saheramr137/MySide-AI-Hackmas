import { describe, expect, it } from "vitest";
import { profileFor, runPlan } from "../../src/modules/datasets/engine.js";
import { asksForShare, withShares } from "../../src/modules/datasets/shares.js";
import type { Cell } from "../../src/modules/datasets/dataset.js";
import { clinic, studio } from "../focus/tables.js";
import { campaigns, open, sales } from "./examples.js";
import { expenses } from "./workspaces.js";

/* When somebody asks what part of the whole something is, and when they ask for another percentage. */

const profile = profileFor(open(sales));
const table = (id: string, columns: string[], rows: Cell[][]) =>
  open({ id, tenantId: "t1", version: 1, columns, rows });
const asks = (text: string) => asksForShare([{ from: "person", text }], profile);

describe("asking for a part of everything", () => {
  it.each([
    "What percentage of my total sales does each region represent?",
    "Show each region's share of the total",
    "How much is each region, as a percentage of everything?",
    "Sales by region with % of total",
    "What proportion of all deals is each rep's?",
    "كل منطقة بتمثل كام في المية من إجمالي المبيعات؟",
    "قسم المبيعات حسب المنطقة ونسبة كل واحدة من الإجمالي",
    "nesbet kol region mn el egmaly?",
  ])("is heard in: %s", (text) => expect(asks(text)).toBe(true));

  it.each([
    "Show the percentage change for each region against January",
    "By what percent did total sales grow?",
    "Which deals have a discount over 20% in total?",
    "Share this with me, all of it",
    "What are my total sales for each region?",
    "قارن إجمالي المبيعات لكل منطقة بالشهر اللي فات، والفرق كام في المية؟",
    "إجمالي المبيعات لكل منطقة",
  ])("is not heard in: %s", (text) => expect(asks(text)).toBe(false));
});

describe("what a model has called a percentage", () => {
  const byRegion = [{ field: "Region" }];
  const sum = (as: string) => ({ as, op: "sum" as const, field: "Deal value (USD)" });

  it("is a share beside the amount, and never the amount again", () => {
    const { measures, renamed } = withShares(
      [sum("value"), sum("pct_of_total")],
      [],
      byRegion,
      true,
      profile,
    );
    expect(measures).toEqual([
      sum("value"),
      { as: "pct_of_total", op: "share", of: { op: "sum", field: "Deal value (USD)" } },
    ]);
    expect([...renamed]).toEqual([]);
  });

  it("loses a name that is not true where nobody has asked for a part", () => {
    const { measures, renamed } = withShares([sum("percentage")], [], byRegion, false, profile);
    expect(measures).toEqual([sum("total")]);
    expect([...renamed]).toEqual([["percentage", "total"]]);
  });

  it("is calculated once if it stands there twice", () => {
    const { measures, renamed } = withShares([sum("a"), sum("b")], [], byRegion, false, profile);
    expect(measures).toEqual([sum("a")]);
    expect([...renamed]).toEqual([["b", "a"]]);
  });

  it("does not guess which of several conditions names the part", () => {
    const share = { as: "s", op: "share" as const, of: { op: "count" as const } };
    const where = [
      { field: "Region", op: "equals" },
      { field: "Rep", op: "equals" },
    ];
    expect(withShares([share], where, [], true, profile).isUnclear).toBe(true);
    expect(withShares([share], where.slice(1), [], true, profile)).toMatchObject({
      isUnclear: false,
      measures: [{ beyond: ["Rep"] }],
    });
  });
});

describe("parts of a whole, calculated by hand", () => {
  const odd = table(
    "odd",
    ["Day", "Kind", "Result"],
    [
      ["2026-05-01", "A", 30],
      ["2026-05-02", "B", 10],
      ["2026-06-01", "A", 5],
      ["2026-06-02", "B", -5],
      ["2026-07-01", "A", null],
    ],
  );
  const share = (access: typeof odd, more: object, field = "Result") => {
    const result = runPlan(access, {
      kind: "summary",
      dataset: { id: access.dataset.id, version: access.dataset.version },
      measures: [{ as: "s", op: "share", of: { op: "sum", field } }],
      ...more,
    });
    if (result.kind !== "summary") throw new Error("no summary");
    return result.groups.map(({ by, figures }) => {
      const figure = figures.s;
      if (!figure || "current" in figure) return [by[0], figure?.change.value];
      return [by[0], figure.value ?? figure.reason];
    });
  };
  const inMonth = (month: string) => ({
    where: [{ field: "Day", op: "between", from: `2026-${month}-01`, to: `2026-${month}-30` }],
    groupBy: [{ field: "Kind" }],
  });

  it("gives every line its part of what the conditions leave", () => {
    expect(share(odd, inMonth("05"))).toEqual([
      ["A", "75"],
      ["B", "25"],
    ]);
  });
  it("has no part of nothing, and none of a whole without a value", () => {
    expect(share(odd, inMonth("06"))).toEqual([
      ["A", "zero_denominator"],
      ["B", "zero_denominator"],
    ]);
    expect(share(odd, inMonth("07"))).toEqual([["A", "no_values"]]);
  });
  it("has a whole of its own in each of two periods", () => {
    const compare = {
      field: "Day",
      current: { from: "2026-06-01", to: "2026-06-01" },
      previous: { from: "2026-05-01", to: "2026-05-31" },
    };
    // From 75% to 100%, and from 25% to nothing.
    expect(share(odd, { groupBy: [{ field: "Kind" }], compare })).toEqual([
      ["A", "25"],
      ["B", "-25"],
    ]);
  });
  it("needs something to be a part of", () => {
    expect(() => share(odd, {})).toThrow(/part of everything/);
  });

  it.each([
    ["sales", open(sales), "Region", "Deal value (USD)"],
    ["campaigns", open(campaigns), "Channel", "Spend (EGP)"],
    ["a household", open(expenses), "Kind", "Paid (EGP)"],
    ["lessons", studio, "Coach", "Income (EGP)"],
    ["a clinic", clinic, "Department", "Fee (USD)"],
  ])("comes to a hundred for %s", (_, access, by, field) => {
    const parts = share(access, { groupBy: [{ field: by }] }, field).map(([, one]) => Number(one));
    const all = parts.filter((one) => !Number.isNaN(one)).reduce((sum, one) => sum + one, 0);
    expect(all).toBeCloseTo(100, 3);
  });
});
