import {
  AssessedViewSchema,
  canApply,
  sumQuantity,
  type Order,
  type ViewSpec,
} from "@myside/contracts";
import {
  exampleOrders,
  biggestOrdersPreview,
  DEMO_CLOCK,
  firstTrayCompleted,
  fullTraysPreview,
  genericTasks,
  saferTraysView,
  traysOfFive,
  traysOfFivePreview,
  traysOfSix,
  urgentTasksPreview,
} from "@myside/contracts/fixtures";
import { describe, expect, test } from "vitest";
import { allocateTrays } from "../src/modules/trays/allocate.js";
import { assessView, type Situation } from "../src/modules/views/assess.js";
import { proposeView } from "../src/modules/views/propose.js";

const situation: Situation = {
  tasks: genericTasks,
  orders: exampleOrders,
  clock: DEMO_CLOCK,
  ovenCapacity: null,
};
const order = (id: string, quantity: number, pickupTime: string, completed = 0): Order => ({
  id,
  customer: id,
  quantity,
  completed,
  pickupTime,
});
type TrayView = Extract<ViewSpec, { source: "trays" }>;
const fullOnly = fullTraysPreview.requested.view as TrayView;
const keepWithin = (minutes?: number): TrayView["visibility"] => ({
  rule: "full_trays_only",
  ...(minutes !== undefined && { keepPickupsWithinMinutes: minutes }),
});
const sizes = (orders: readonly Order[], capacity: number) =>
  allocateTrays(orders, capacity).map((tray) => sumQuantity(tray.portions));

describe("allocation", () => {
  test("A1 and A7: matches the written expectations exactly", () => {
    expect(allocateTrays(exampleOrders, 6)).toEqual(traysOfSix);
    expect(allocateTrays(exampleOrders, 5)).toEqual(traysOfFive);
  });

  test("A2: after the first tray, eight remain", () => {
    expect(sizes(firstTrayCompleted.orders.orders, 6)).toEqual([6, 2]);
  });

  test("earliest pickup goes first whatever order the records are in; ties keep it", () => {
    const orders = [order("late", 1, "18:00"), order("b", 1, "17:00"), order("a", 1, "17:00")];
    const [tray] = allocateTrays(orders, 3);
    expect(tray?.portions.map((portion) => portion.orderId)).toEqual(["b", "a", "late"]);
  });

  test("finished and missing orders need no trays", () => {
    expect(allocateTrays([], 6)).toEqual([]);
    expect(allocateTrays([order("done", 4, "17:00", 4)], 6)).toEqual([]);
  });

  test.each([0, -1, 1.5, Number.NaN])("a capacity of %s is refused", (capacity) => {
    expect(() => allocateTrays(exampleOrders, capacity)).toThrow(RangeError);
  });

  test("never loses, invents or overfills, for many shapes of order", () => {
    for (let capacity = 1; capacity <= 9; capacity++) {
      for (let size = 1; size <= 25; size++) {
        const orders = [order("a", size, "17:00"), order("b", 26 - size, "16:00", 1)];
        const trays = allocateTrays(orders, capacity);
        expect(sumQuantity(trays.flatMap((tray) => tray.portions))).toBe(25);
        expect(trays.slice(0, -1).every((t) => sumQuantity(t.portions) === capacity)).toBe(true);
      }
    }
  });
});

describe("simulation", () => {
  test("A4, A5, A7 and A11: matches the written expectations exactly", () => {
    for (const expected of [
      fullTraysPreview.requested,
      saferTraysView,
      traysOfFivePreview.requested,
      biggestOrdersPreview.requested,
      urgentTasksPreview.requested,
    ]) {
      expect(assessView(expected.view, situation)).toEqual(expected);
    }
  });

  test("A6: the records it is given do not change", () => {
    const before = structuredClone(situation);
    proposeView(fullOnly, situation);
    expect(situation).toEqual(before);
  });

  // The clock is 16:40. One order of two never fills a tray of six.
  test.each([
    ["overdue", "16:30", "hides_urgent_orders", false],
    ["due in exactly 30 minutes", "17:10", "hides_urgent_orders", false],
    ["due in 31 minutes", "17:11", "hides_later_orders", true],
  ])("hiding an order %s", (_name, pickup, kind, allowed) => {
    const result = assessView(fullOnly, { ...situation, orders: [order("x", 2, pickup)] });
    expect(result.risks.map((risk) => risk.kind)).toEqual([kind]);
    expect(canApply(result)).toBe(allowed);
  });

  test("an overdue order stays in sight under the shortest exception", () => {
    const view: TrayView = { ...fullOnly, visibility: keepWithin(1) };
    const result = assessView(view, { ...situation, orders: [order("x", 2, "16:30")] });
    expect(result).toMatchObject({ simulation: { shown: 2, hidden: [] }, risks: [] });
  });

  test.each([
    ["equal to", 6, []],
    [
      "one above",
      7,
      [{ kind: "exceeds_oven_capacity", severity: "blocking", confirmedCapacity: 6 }],
    ],
  ])("a capacity %s the confirmed oven", (_name, capacity, risks) => {
    const view: TrayView = { ...fullOnly, capacity, visibility: { rule: "all" } };
    const result = assessView(view, { ...situation, ovenCapacity: 6 });
    expect(result.risks).toEqual(risks);
    expect(canApply(result)).toBe(risks.length === 0);
  });

  test("an order split over hidden and visible trays reports only what is hidden", () => {
    const { simulation } = assessView(fullOnly, situation);
    expect(simulation.hidden).toEqual([
      { orderId: "john-001", customer: "John", quantity: 2, pickupTime: "17:00" },
    ]);
  });
});

describe("orders that share an ID are refused", () => {
  const urgent = order("a", 2, "16:50");
  const later = order("a", 3, "19:00");
  const other = order("b", 6, "17:00");
  const { view: ordersView } = biggestOrdersPreview.requested;

  test.each([
    ["with conflicting pickup times", [urgent, later]],
    ["in the opposite order", [later, urgent]],
    ["with another order between them", [urgent, other, later]],
    ["as identical records", [urgent, { ...urgent }]],
  ])("%s", (_name, orders) => {
    const refused = /order IDs must be unique/;
    expect(() => allocateTrays(orders, 6)).toThrow(refused);
    for (const view of [fullOnly, ordersView]) {
      expect(() => proposeView(view, { ...situation, orders })).toThrow(refused);
    }
  });
});

describe("safer versions", () => {
  test("the thirty-minute exception is found by testing it", () => {
    expect(proposeView(fullOnly, situation)).toEqual({
      status: "warning",
      requested: fullTraysPreview.requested,
      alternative: saferTraysView,
    });
  });

  test("hiding only later work is answered with a version that hides nothing", () => {
    const orders = [order("x", 2, "18:00")];
    const result = proposeView(fullOnly, { ...situation, orders });
    expect(result).toMatchObject({ alternative: { risks: [], simulation: { hidden: [] } } });
  });

  test("trays larger than the confirmed oven are blocked and reduced", () => {
    const view: TrayView = { ...fullOnly, capacity: 8 };
    const result = proposeView(view, { ...situation, ovenCapacity: 6 });
    expect(canApply(result.requested)).toBe(false);
    expect(result).toMatchObject({ alternative: { view: { capacity: 6 } } });
  });

  test("reducing the capacity keeps a longer exception the person asked for", () => {
    const view: TrayView = { ...fullOnly, capacity: 8, visibility: keepWithin(60) };
    const orders = [order("a", 8, "16:50"), order("b", 7, "17:25")];
    const result = proposeView(view, { ...situation, orders, ovenCapacity: 6 });
    expect(result).toMatchObject({
      requested: { risks: [{ kind: "exceeds_oven_capacity" }] },
      alternative: {
        view: { capacity: 6, visibility: keepWithin(60) },
        simulation: { shown: 15, hidden: [] },
        risks: [],
      },
    });
  });

  test("an exception shorter than thirty minutes is extended to it", () => {
    const view: TrayView = { ...fullOnly, visibility: keepWithin(10) };
    expect(proposeView(view, situation)).toMatchObject({ alternative: saferTraysView });
  });

  test("every result satisfies the contract, and no alternative is unsafe", () => {
    const pickups = ["16:20", "16:50", "17:10", "17:11", "19:00"];
    for (let capacity = 1; capacity <= 8; capacity++) {
      for (const [index, pickup] of pickups.entries()) {
        const orders = [order("a", 1 + index * 2, pickup), order("b", 7, pickups[4 - index] ?? "")];
        for (const ovenCapacity of [null, 4]) {
          for (const minutes of [undefined, 10, 60]) {
            const result = proposeView(
              { ...fullOnly, capacity, visibility: keepWithin(minutes) },
              { ...situation, orders, ovenCapacity },
            );
            AssessedViewSchema.parse(result.requested);
            if (result.status === "success") continue;
            expect(canApply(AssessedViewSchema.parse(result.alternative))).toBe(true);
          }
        }
      }
    }
  });
});
