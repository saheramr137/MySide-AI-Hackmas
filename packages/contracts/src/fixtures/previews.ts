// Example previews, written out by hand from the acceptance scenarios. They are the expected results
// for the AI area's allocation and simulation, not output from them.
import type { AssessedView } from "../assessed-view.js";
import type { Proposal } from "../preview.js";
import type { OrderPortion, Tray } from "../trays.js";
import type { ViewSpec } from "../view-spec.js";
import { bakeryOrders, DEMO_CLOCK, genericTasks } from "./records.js";

const sarah = (quantity: number): OrderPortion => ({
  orderId: "sarah-001",
  customer: "Sarah",
  quantity,
  pickupTime: "16:55",
});
const john = (quantity: number): OrderPortion => ({
  orderId: "john-001",
  customer: "John",
  quantity,
  pickupTime: "17:00",
});

const basedOn = { viewVersion: 0, recordsVersion: 1, clock: DEMO_CLOCK };

export const firstTrayOfSix: Tray = { number: 1, capacity: 6, portions: [sarah(4), john(2)] };

/** A1: oven capacity six. */
export const traysOfSix: Tray[] = [
  firstTrayOfSix,
  { number: 2, capacity: 6, portions: [john(6)] },
  { number: 3, capacity: 6, portions: [john(2)] },
];

/** A7: oven capacity five. */
export const traysOfFive: Tray[] = [
  { number: 1, capacity: 5, portions: [sarah(4), john(1)] },
  { number: 2, capacity: 5, portions: [john(5)] },
  { number: 3, capacity: 5, portions: [john(4)] },
];

type TrayView = Extract<ViewSpec, { source: "trays" }>;
const trayView = (capacity: number, visibility: TrayView["visibility"]): TrayView => ({
  schemaVersion: 1,
  source: "trays",
  layout: "cards",
  fields: ["contents", "filled", "pickup"],
  capacity,
  visibility,
});

const allCookies = { unit: "cookies" as const, total: 14, shown: 14, hidden: [] };

/** A5 */
export const saferTraysView: AssessedView = {
  view: trayView(6, { rule: "full_trays_only", keepPickupsWithinMinutes: 30 }),
  data: { source: "trays", trays: traysOfSix },
  simulation: allCookies,
  risks: [],
};

/** A4 with A5 as its alternative. */
export const fullTraysPreview: Proposal = {
  status: "warning",
  previewId: "preview-full-trays",
  basedOn,
  requested: {
    view: trayView(6, { rule: "full_trays_only" }),
    data: { source: "trays", trays: traysOfSix.slice(0, 2) },
    simulation: { unit: "cookies", total: 14, shown: 12, hidden: [john(2)] },
    risks: [{ kind: "hides_urgent_orders", severity: "blocking", orderIds: ["john-001"] }],
  },
  alternative: saferTraysView,
};

/** A7 */
export const traysOfFivePreview: Proposal = {
  status: "success",
  previewId: "preview-trays-of-five",
  basedOn,
  requested: {
    view: trayView(5, { rule: "all" }),
    data: { source: "trays", trays: traysOfFive },
    simulation: allCookies,
    risks: [],
  },
};

const biggestFirst: AssessedView = {
  view: {
    schemaVersion: 1,
    source: "orders",
    layout: "cards",
    fields: ["pickup", "baked"],
    sort: { field: "baked", direction: "desc" },
  },
  data: { source: "orders", orders: bakeryOrders.map((order) => ({ ...order })) },
  simulation: allCookies,
  risks: [],
};

export const biggestOrdersPreview: Proposal = {
  status: "success",
  previewId: "preview-biggest-orders",
  basedOn,
  requested: biggestFirst,
};

/** A11 */
export const urgentTasksPreview: Proposal = {
  status: "success",
  previewId: "preview-urgent-tasks",
  basedOn,
  requested: {
    view: {
      schemaVersion: 1,
      source: "tasks",
      layout: "cards",
      fields: ["priority"],
      sort: { field: "priority", direction: "asc" },
    },
    data: { source: "tasks", tasks: genericTasks.map((task) => ({ ...task })) },
    simulation: { unit: "tasks", total: 3, shown: 3, hidden: [] },
    risks: [],
  },
};
