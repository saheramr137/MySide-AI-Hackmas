import { describe, expect, test } from "vitest";
import { toJSONSchema } from "zod";
import * as fixtures from "../src/fixtures/index.js";
import {
  PreviewResponseSchema,
  ViewSpecSchema,
  WORKSPACE_SOURCES,
  type ViewSpec,
} from "../src/index.js";

const tasks = fixtures.urgentTasksPreview.requested.view;
const trays = fixtures.fullTraysPreview.requested.view;
const orders: ViewSpec = {
  schemaVersion: 1,
  source: "orders",
  layout: "table",
  fields: ["pickup", "baked"],
  sort: { field: "pickup", direction: "asc" },
};
const keepWithin = (minutes: unknown) => ({
  ...trays,
  visibility: { rule: "full_trays_only", keepPickupsWithinMinutes: minutes },
});
const accepts = (value: unknown) => ViewSpecSchema.safeParse(value).success;

describe("ViewSpec accepts", () => {
  test.each<[string, ViewSpec]>([
    ["tasks, urgent first", tasks],
    ["orders by pickup time", orders],
    ["orders, most left to bake first", fixtures.biggestOrdersPreview.requested.view],
    ["full trays only", trays],
    ["full trays with a pickup exception", fixtures.saferTraysView.view],
    ["all trays of five", fixtures.traysOfFivePreview.requested.view],
    [
      "only the record's title, in the source's order",
      { schemaVersion: 1, source: "tasks", layout: "table", fields: [] },
    ],
  ])("%s, unchanged by a JSON round trip", (_name, view) => {
    expect(ViewSpecSchema.parse(JSON.parse(JSON.stringify(view)))).toEqual(view);
  });
});

describe("ViewSpec numbers", () => {
  test.each([1, 48])("a capacity of %s is accepted", (capacity) => {
    expect(accepts({ ...trays, capacity })).toBe(true);
  });

  // Zero is covered with the other contract rejections, in integration.test.ts.
  test.each([-1, 49, 5.5, "6", null])("a capacity of %j is rejected", (capacity) => {
    expect(accepts({ ...trays, capacity })).toBe(false);
  });

  test.each([1, 240])("an exception of %s minutes is accepted", (minutes) => {
    expect(accepts(keepWithin(minutes))).toBe(true);
  });

  test.each([0, 241, 29.5, "30", null])("an exception of %j minutes is rejected", (minutes) => {
    expect(accepts(keepWithin(minutes))).toBe(false);
  });
});

describe("ViewSpec rejects", () => {
  const sort = { field: "pickup", direction: "asc" };
  test.each<[string, unknown]>([
    ["an extra property in the sort", { ...orders, sort: { ...sort, compare: "a.price" } }],
    [
      "an extra property in the visibility rule",
      { ...trays, visibility: { rule: "full_trays_only", script: "alert(1)" } },
    ],
    ["a sort on another source's field", { ...orders, sort: { ...sort, field: "priority" } }],
    ["a sort wrapped in an array", { ...orders, sort: [sort] }],
    ["more than one sort", { ...orders, sort: [sort, { field: "baked", direction: "desc" }] }],
    ["an unknown sort direction", { ...orders, sort: { ...sort, direction: "urgent" } }],
    ["a tray capacity on orders", { ...orders, capacity: 6 }],
    ["trays without a capacity", { ...trays, capacity: undefined }],
    ["trays without a visibility rule", { ...trays, visibility: undefined }],
    ["an unknown visibility rule", { ...trays, visibility: { rule: "hide_urgent" } }],
    ["a later schema version", { ...tasks, schemaVersion: 2 }],
    ["a component to render", { ...tasks, component: "Chart" }],
    ["a person to act for", { ...tasks, userId: "user-owner" }],
    ["permissions", { ...tasks, permissions: ["finance.read"] }],
    ["its own approval", { ...trays, approved: true }],
    ["a language, which is a preference", { ...tasks, locale: "ar" }],
    ["JSON that has not been parsed", JSON.stringify(tasks)],
  ])("%s", (_name, value) => {
    expect(accepts(value)).toBe(false);
  });
});

describe("workspace sources", () => {
  test("every source belongs to exactly one workspace", () => {
    const sources = ViewSpecSchema.options.map((option) => option.shape.source.value);
    expect(Object.values(WORKSPACE_SOURCES).flat().toSorted()).toEqual(sources.toSorted());
  });

  test("each workspace shows only its own sources", () => {
    expect(WORKSPACE_SOURCES).toEqual({ tasks: ["tasks"], orders: ["orders", "trays"] });
  });
});

describe("the JSON Schema for a model's structured output", () => {
  type Node = Record<string, unknown>;
  const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null;
  /** The schema and everything inside it, wherever the generator puts it. */
  const nodesIn = (value: unknown): Node[] =>
    isNode(value) ? [value, ...Object.values(value).flatMap(nodesIn)] : [];

  // Through JSON, because that is how a provider receives it.
  const nodes = nodesIn(JSON.parse(JSON.stringify(toJSONSchema(ViewSpecSchema))));
  const property = (name: string) =>
    nodes.flatMap(({ properties }) =>
      isNode(properties) && isNode(properties[name]) ? [properties[name]] : [],
    );

  test("closes every object", () => {
    const objects = nodes.filter((node) => node.type === "object");
    expect(objects.length).toBeGreaterThan(0);
    for (const node of objects) expect(node).toMatchObject({ additionalProperties: false });
  });

  test("states the numeric limits", () => {
    expect(property("capacity")).toEqual([
      expect.objectContaining({ type: "integer", minimum: 1, maximum: 48 }),
    ]);
    expect(property("keepPickupsWithinMinutes")).toEqual([
      expect.objectContaining({ type: "integer", minimum: 1, maximum: 240 }),
    ]);
  });

  test("names the only fields each source can show", () => {
    const fieldsBySource = nodes.flatMap(({ properties }) => {
      if (!isNode(properties) || !isNode(properties.source)) return [];
      const { source, fields } = properties;
      return [[source.const, isNode(fields) && isNode(fields.items) && fields.items.enum]];
    });
    expect(fieldsBySource).toHaveLength(3);
    expect(Object.fromEntries(fieldsBySource)).toEqual({
      tasks: ["priority"],
      orders: ["pickup", "baked"],
      trays: ["contents", "filled", "pickup"],
    });
  });
});

describe("fixtures are isolated", () => {
  test("changing a parsed preview leaves the fixture as it was", () => {
    const before = JSON.stringify(fixtures.fullTraysPreview);
    const parsed = PreviewResponseSchema.parse(fixtures.fullTraysPreview);
    if (parsed.status !== "warning" || parsed.requested.data.source !== "trays") {
      throw new Error("expected a warning about trays");
    }
    parsed.requested.view.fields.length = 0;
    parsed.requested.data.trays.forEach((tray) => tray.portions.pop());
    expect(JSON.stringify(fixtures.fullTraysPreview)).toBe(before);
  });

  test("previews hold copies of the shared records", () => {
    const { data: orderData } = fixtures.biggestOrdersPreview.requested;
    const { data: taskData } = fixtures.urgentTasksPreview.requested;
    if (orderData.source !== "orders" || taskData.source !== "tasks") {
      throw new Error("expected orders and tasks");
    }
    expect(orderData.orders[0]).not.toBe(fixtures.exampleOrders[0]);
    expect(taskData.tasks[0]).not.toBe(fixtures.genericTasks[0]);
  });
});
