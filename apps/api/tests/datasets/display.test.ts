import { expect, test } from "vitest";
import type { Cell, Dataset } from "../../src/modules/datasets/dataset.js";
import { displaysFor } from "../../src/modules/datasets/display.js";
import { runPlan } from "../../src/modules/datasets/engine.js";
import { PlanSchema } from "../../src/modules/datasets/plan.js";
import { open } from "./examples.js";

const displays = (rows: Cell[][], plan: object) => {
  const dataset: Dataset = {
    id: "d",
    tenantId: "t1",
    version: 1,
    columns: ["Kind", "Day", "Cost"],
    rows,
  };
  const checked = PlanSchema.parse({
    dataset: { id: "d", version: 1 },
    ...("select" in plan
      ? { kind: "records" }
      : { kind: "summary", measures: [{ as: "total", op: "sum", field: "Cost" }] }),
    ...plan,
  });
  return displaysFor(checked, runPlan(open(dataset), checked));
};
const months = (count: number): Cell[][] =>
  Array.from({ length: count }, (_, index) => [
    index % 2 ? "a" : "b",
    `2026-${String(index + 1).padStart(2, "0")}-05`,
    "EGP 1.50",
  ]);
const monthly = { groupBy: [{ field: "Day", bucket: "month" }] };
const daily = { groupBy: [{ field: "Day" }] };

test("one figure is a figure, and records are a table", () => {
  expect(displays(months(3), {})).toEqual(["kpi", "table"]);
  expect(displays(months(3), { select: ["Kind"] })).toEqual(["table"]);
});

test("a line needs three periods, all of them, and a date for every record", () => {
  expect(displays(months(3), monthly)).toEqual(["line", "table", "bar"]);
  expect(displays(months(2), monthly)).toEqual(["table", "bar"]);
  expect(displays(months(5), { ...monthly, limit: 4 })).toEqual(["table", "bar"]);
  expect(displays([...months(3), ["a", null, "EGP 1.50"]], monthly)).toEqual(["table", "bar"]);
  // Without a bucket the labels are names of days and no periods.
  expect(displays(months(3), daily)).toEqual(["bar", "table"]);
});

test("two periods that are compared are bars and never one line", () => {
  const compare = {
    field: "Day",
    current: { from: "2026-04-01", to: "2026-06-30" },
    previous: { from: "2026-01-01", to: "2026-03-31" },
  };
  expect(displays(months(6), { ...monthly, compare })).not.toContain("line");
});

test("bars need two to twelve groups, one unit and nothing below zero", () => {
  const each = { groupBy: [{ field: "Kind" }] };
  const kinds = (count: number): Cell[][] =>
    Array.from({ length: count * 2 }, (_, index) => [`k${index % count}`, null, "EGP 2.50"]);
  expect(displays(kinds(12), each)).toEqual(["bar", "table"]);
  expect(displays(kinds(13), each)).toEqual(["table"]);
  expect(displays(kinds(1), each)).toEqual(["table"]);
  const cost = (one: string, other: string): Cell[][] => [
    ["a", null, one],
    ["b", null, other],
  ];
  // Two units on one scale would compare what nobody can compare.
  expect(displays(cost("EGP 2.50", "USD 2.50"), each)).toEqual(["table"]);
  expect(displays(cost("EGP 2.50", "EGP -2.50"), each)).toEqual(["table"]);
  expect(displays(months(4), { groupBy: [{ field: "Kind" }, { field: "Day" }] })).toEqual([
    "table",
  ]);
});
