import {
  AssessedViewSchema,
  canApply,
  sumQuantity,
  type Order,
  type ViewSpec,
} from "@myside/contracts";
import {
  bakeryOrders,
  biggestOrdersPreview,
  DEMO_CLOCK,
  firstTrayCompleted,
  fullTraysPreview,
  genericTasks,
  saferTraysView,
  traysOfFive,
  traysOfSix,
  urgentTasksPreview,
} from "@myside/contracts/fixtures";
import { describe, expect, test } from "vitest";
import { allocateTrays } from "../src/modules/trays/allocate.js";
import { assessView, type Situation } from "../src/modules/views/assess.js";
import { proposeView } from "../src/modules/views/propose.js";

const situation: Situation = {
  tasks: genericTasks,
  orders: bakeryOrders,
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
const sizes = (orders: readonly Order[], capacity: number) =>
  allocateTrays(orders, capacity).map((tray) => sumQuantity(tray.portions));

describe("allocation", () => {
  test("A1 and A7: matches the written expectations exactly", () => {
    expect(allocateTrays(bakeryOrders, 6)).toEqual(traysOfSix);
    expect(allocateTrays(bakeryOrders, 5)).toEqual(traysOfFive);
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
    expect(() => allocateTrays(bakeryOrders, capacity)).toThrow(RangeError);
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
  test("A4, A5 and A11: matches the written expectations exactly", () => {
    for (const expected of [
      fullTraysPreview.requested,
      saferTraysView,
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

  test("an order split over hidden and visible trays reports only what is hidden", () => {
    const { simulation } = assessView(fullOnly, situation);
    expect(simulation.hidden).toEqual([
      { orderId: "john-001", customer: "John", quantity: 2, pickupTime: "17:00" },
    ]);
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

  test("every result satisfies the contract, and no alternative is unsafe", () => {
    const pickups = ["16:20", "16:50", "17:10", "17:11", "19:00"];
    for (let capacity = 1; capacity <= 8; capacity++) {
      for (const [index, pickup] of pickups.entries()) {
        const orders = [order("a", 1 + index * 2, pickup), order("b", 7, pickups[4 - index] ?? "")];
        for (const ovenCapacity of [null, 4]) {
          const result = proposeView(
            { ...fullOnly, capacity },
            { ...situation, orders, ovenCapacity },
          );
          AssessedViewSchema.parse(result.requested);
          if (result.status === "warning" && result.alternative) {
            AssessedViewSchema.parse(result.alternative);
            expect(canApply(result.alternative)).toBe(true);
          }
        }
      }
    }
  });
});
