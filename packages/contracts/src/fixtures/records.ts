import type { Order } from "../orders.js";
import type { Task } from "../tasks.js";

export const DEMO_CLOCK = "16:40";

export const exampleOrders: readonly Readonly<Order>[] = [
  { id: "sarah-001", customer: "Sarah", quantity: 4, completed: 0, pickupTime: "16:55" },
  { id: "john-001", customer: "John", quantity: 10, completed: 0, pickupTime: "17:00" },
];

/** Arrives while people work: due within half an hour, so no view may hide it. */
export const incomingOrder: Readonly<Order> = {
  ...{ id: "layla-001", customer: "Layla", quantity: 3, completed: 0, pickupTime: "17:05" },
};

const madeUp = new Set([...exampleOrders, incomingOrder].map(({ id }) => id));
/** Whether MySide made this order up. Every other one came from outside, and only its source could bring it back. */
export const isExampleOrder = ({ id }: Pick<Order, "id">): boolean => madeUp.has(id);

export const genericTasks: readonly Readonly<Task>[] = [
  { id: "task-001", title: "Prepare notes", priority: "normal" },
  { id: "task-002", title: "Review proposal", priority: "urgent" },
  { id: "task-003", title: "Update tracker", priority: "normal" },
];
