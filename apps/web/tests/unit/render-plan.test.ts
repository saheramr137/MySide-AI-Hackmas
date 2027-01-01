import { exampleOrders, DEMO_CLOCK, genericTasks } from "@myside/contracts/fixtures";
import { describe, expect, test } from "vitest";
import { ordersToDataset } from "@/adapters/orders";
import { tasksToDataset } from "@/adapters/tasks";
import { ar } from "@/i18n/ar";
import { en } from "@/i18n/en";
import type { Dataset } from "@/features/renderer/dataset";
import {
  arrangeRecords,
  defaultPlan,
  describePlan,
  resolvePlan,
  type RenderPlan,
} from "@/features/renderer/render-plan";

const tasks = tasksToDataset(genericTasks, { t: en });
const orders = ordersToDataset(exampleOrders, DEMO_CLOCK, { t: en });
const titles = (dataset: Dataset, plan: RenderPlan) =>
  arrangeRecords(dataset, plan).map((record) => record.title);
const sorted = (field: string, direction: "asc" | "desc"): RenderPlan => ({
  component: "cards",
  fields: [],
  sort: { field, direction },
});

describe("resolvePlan", () => {
  test("accepts a valid plan unchanged", () => {
    const plan = sorted("priority", "asc");
    expect(resolvePlan(plan, tasks)).toEqual({ plan, problem: null });
  });

  test.each([
    ["nothing", null, "malformed"],
    ["markup instead of data", "<table></table>", "malformed"],
    ["an extra property", { component: "table", fields: [], html: "<b>x</b>" }, "malformed"],
    ["a repeated field", { component: "table", fields: ["priority", "priority"] }, "malformed"],
    ["an unregistered component", { component: "chart", fields: [] }, "unknown-component"],
    ["an inherited object key", { component: "constructor", fields: [] }, "unknown-component"],
    ["a field from other data", { component: "table", fields: ["pickup"] }, "unknown-field"],
    ["a sort on an unknown field", sorted("price", "asc"), "unknown-field"],
  ])("replaces %s with the default plan", (_name, input, problem) => {
    expect(resolvePlan(input, tasks)).toEqual({ plan: defaultPlan(tasks), problem });
  });
});

describe("arrangeRecords", () => {
  test("sorts each kind of value, keeps ties in source order, and changes nothing", () => {
    expect(titles(tasks, sorted("priority", "asc"))).toEqual([
      "Review proposal",
      "Prepare notes",
      "Update tracker",
    ]);
    expect(titles(orders, sorted("pickup", "desc"))).toEqual(["John", "Sarah"]);
    expect(titles(orders, sorted("baked", "desc"))).toEqual(["John", "Sarah"]);
    expect(titles(tasks, defaultPlan(tasks))).toEqual(genericTasks.map((task) => task.title));
  });

  test.each(["asc", "desc"] as const)("puts records without a value last (%s)", (direction) => {
    const [first, ...rest] = orders.records;
    if (!first) throw new Error("fixture is empty");
    const partial = { ...orders, records: [{ ...first, values: {} }, ...rest] };
    expect(titles(partial, sorted("pickup", direction))).toEqual(["John", "Sarah"]);
  });
});

test("describes plans in plain words", () => {
  expect(describePlan(defaultPlan(tasks), tasks, en)).toBe("a table in the original order");
  expect(describePlan(sorted("priority", "asc"), tasks, en)).toBe("cards, urgent first");
  const arabicTasks = tasksToDataset(genericTasks, { t: ar });
  expect(describePlan(sorted("priority", "asc"), arabicTasks, ar)).toBe("بطاقات، العاجلة أولًا");
});
