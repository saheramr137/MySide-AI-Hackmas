import { describe, expect, test } from "vitest";
import { OrderSchema, TaskSchema } from "../src/index.js";
import { exampleOrders, genericTasks } from "../src/fixtures/index.js";

const order = { id: "o-1", customer: "Sarah", quantity: 4, completed: 0, pickupTime: "16:55" };

describe("OrderSchema", () => {
  test("accepts a valid order", () => {
    expect(OrderSchema.parse(order)).toEqual(order);
  });

  test.each([
    ["a financial field", { ...order, price: 12 }],
    ["completed above quantity", { ...order, completed: 5 }],
    ["a fractional quantity", { ...order, quantity: 1.5 }],
    ["an impossible time", { ...order, pickupTime: "24:00" }],
  ])("rejects %s", (_name, value) => {
    expect(OrderSchema.safeParse(value).success).toBe(false);
  });
});

describe("fixtures", () => {
  test("bakery orders are valid and total fourteen open cookies", () => {
    const orders = OrderSchema.array().parse(exampleOrders);
    expect(orders.reduce((sum, o) => sum + o.quantity - o.completed, 0)).toBe(14);
  });

  test("generic tasks are valid with exactly one urgent item", () => {
    const tasks = TaskSchema.array().parse(genericTasks);
    expect(tasks).toHaveLength(3);
    expect(tasks.filter((t) => t.priority === "urgent").map((t) => t.title)).toEqual([
      "Review proposal",
    ]);
  });
});
