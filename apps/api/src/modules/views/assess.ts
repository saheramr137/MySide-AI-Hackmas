import {
  minutesUntil,
  sumQuantity,
  URGENT_PICKUP_MINUTES,
  type AssessedView,
  type Order,
  type OrderPortion,
  type Risk,
  type Task,
  type Tray,
  type ViewSpec,
} from "@myside/contracts";
import { assertUniqueOrders } from "../orders/unique-orders.js";
import { allocateTrays } from "../trays/allocate.js";

/** Everything a view is judged against. Assessing never changes it. */
export interface Situation {
  tasks: readonly Readonly<Task>[];
  orders: readonly Readonly<Order>[];
  clock: string;
  /** The person's confirmed oven capacity, or null if they have not confirmed one. */
  ovenCapacity: number | null;
}

type TrayView = Extract<ViewSpec, { source: "trays" }>;

/** Works out what a view would show and hide on the current records, and what is risky about that. */
export function assessView(view: ViewSpec, situation: Situation): AssessedView {
  const { tasks, orders } = situation;
  switch (view.source) {
    case "tasks":
      return {
        view,
        data: { source: "tasks", tasks: tasks.map((task) => ({ ...task })) },
        simulation: { unit: "tasks", total: tasks.length, shown: tasks.length, hidden: [] },
        risks: [],
      };
    case "orders": {
      assertUniqueOrders(orders);
      const total = openCookies(orders);
      return {
        view,
        data: { source: "orders", orders: orders.map((order) => ({ ...order })) },
        simulation: { unit: "cookies", total, shown: total, hidden: [] },
        risks: [],
      };
    }
    case "trays":
      return assessTrays(view, situation);
  }
}

function assessTrays(view: TrayView, { orders, clock, ovenCapacity }: Situation): AssessedView {
  const all = allocateTrays(orders, view.capacity);
  const trays = all.filter((tray) => isVisible(tray, view.visibility, clock));
  const hidden = mergeByOrder(
    all.filter((tray) => !trays.includes(tray)).flatMap((tray) => tray.portions),
  );
  const total = openCookies(orders);

  const isUrgent = (portion: OrderPortion) =>
    minutesUntil(portion.pickupTime, clock) <= URGENT_PICKUP_MINUTES;
  const ids = (portions: OrderPortion[]) => portions.map((portion) => portion.orderId);
  const urgent = ids(hidden.filter(isUrgent));
  const later = ids(hidden.filter((portion) => !isUrgent(portion)));

  const risks: Risk[] = [];
  if (urgent.length > 0) {
    risks.push({ kind: "hides_urgent_orders", severity: "blocking", orderIds: urgent });
  }
  if (later.length > 0) {
    risks.push({ kind: "hides_later_orders", severity: "warning", orderIds: later });
  }
  if (ovenCapacity !== null && view.capacity > ovenCapacity) {
    risks.push({
      kind: "exceeds_oven_capacity",
      severity: "blocking",
      confirmedCapacity: ovenCapacity,
    });
  }

  return {
    view,
    data: { source: "trays", trays },
    simulation: { unit: "cookies", total, shown: total - sumQuantity(hidden), hidden },
    risks,
  };
}

function isVisible(tray: Tray, visibility: TrayView["visibility"], clock: string): boolean {
  if (visibility.rule === "all" || sumQuantity(tray.portions) === tray.capacity) return true;
  const { keepPickupsWithinMinutes: limit } = visibility;
  return (
    limit !== undefined &&
    tray.portions.some((portion) => minutesUntil(portion.pickupTime, clock) <= limit)
  );
}

const openCookies = (orders: Situation["orders"]) =>
  orders.reduce((sum, order) => sum + order.quantity - order.completed, 0);

/** An order split over several hidden trays is reported once. */
function mergeByOrder(portions: OrderPortion[]): OrderPortion[] {
  const merged = new Map<string, OrderPortion>();
  for (const portion of portions) {
    const quantity = (merged.get(portion.orderId)?.quantity ?? 0) + portion.quantity;
    merged.set(portion.orderId, { ...portion, quantity });
  }
  return [...merged.values()];
}
