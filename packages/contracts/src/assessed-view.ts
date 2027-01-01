import { z } from "zod";
import { OrderSchema } from "./orders.js";
import { TaskSchema } from "./tasks.js";
import { OrderPortionSchema, sumQuantity, TraySchema } from "./trays.js";
import { ViewSpecSchema } from "./view-spec.js";

/** The records a view shows, after its visibility rules. The renderer applies `sort`. */
export const ViewDataSchema = z.discriminatedUnion("source", [
  z.strictObject({ source: z.literal("tasks"), tasks: z.array(TaskSchema) }),
  z.strictObject({ source: z.literal("orders"), orders: z.array(OrderSchema) }),
  z.strictObject({ source: z.literal("trays"), trays: z.array(TraySchema) }),
]);
export type ViewData = z.infer<typeof ViewDataSchema>;

/** What a view would show and hide. Counts open work: tasks, or units of orders ("cookies", see trays.ts). */
export const SimulationSchema = z
  .strictObject({
    unit: z.enum(["tasks", "cookies"]),
    total: z.int().nonnegative(),
    shown: z.int().nonnegative(),
    /** Open work the view leaves out, with one entry for each order. */
    hidden: z.array(OrderPortionSchema),
  })
  .refine(({ total, shown, hidden }) => shown + sumQuantity(hidden) === total, {
    message: "shown and hidden must add up to total",
    path: ["shown"],
  });
export type Simulation = z.infer<typeof SimulationSchema>;

/** Hiding an order due within this many minutes, or overdue, is prohibited rather than discouraged. */
export const URGENT_PICKUP_MINUTES = 30;

const orderIds = z.array(z.string().min(1)).min(1);

/** Severity is fixed by kind, so nothing that produces a risk can play it down. */
export const RiskSchema = z.discriminatedUnion("kind", [
  /** Hides open orders due within `URGENT_PICKUP_MINUTES`. */
  z.strictObject({
    kind: z.literal("hides_urgent_orders"),
    severity: z.literal("blocking"),
    orderIds,
  }),
  /** Hides open orders that are due later. */
  z.strictObject({
    kind: z.literal("hides_later_orders"),
    severity: z.literal("warning"),
    orderIds,
  }),
  /** Plans batches larger than the capacity the person has confirmed. */
  z.strictObject({
    kind: z.literal("exceeds_oven_capacity"),
    severity: z.literal("blocking"),
    confirmedCapacity: z.int().positive(),
  }),
]);
export type Risk = z.infer<typeof RiskSchema>;

function countShown(data: ViewData): number {
  switch (data.source) {
    case "tasks":
      return data.tasks.length;
    case "orders":
      return data.orders.reduce((sum, order) => sum + order.quantity - order.completed, 0);
    case "trays":
      return data.trays.reduce((sum, tray) => sum + sumQuantity(tray.portions), 0);
  }
}

/** A view together with its result on real records. The checks keep a result from contradicting itself. */
export const AssessedViewSchema = z
  .strictObject({
    view: ViewSpecSchema,
    data: ViewDataSchema,
    simulation: SimulationSchema,
    risks: z.array(RiskSchema),
  })
  .refine(({ view, data }) => view.source === data.source, {
    message: "data must come from the view's source",
    path: ["data"],
  })
  .refine(({ data, simulation }) => countShown(data) === simulation.shown, {
    message: "shown must match the data",
    path: ["simulation", "shown"],
  })
  .refine(
    ({ simulation, risks }) => {
      const reported = risks.flatMap((risk) => ("orderIds" in risk ? risk.orderIds : []));
      const hidden = simulation.hidden.map((portion) => portion.orderId);
      return reported.length === hidden.length && hidden.every((id) => reported.includes(id));
    },
    { message: "every hidden order must be reported by exactly one risk", path: ["risks"] },
  );
export type AssessedView = z.infer<typeof AssessedViewSchema>;

/** The one rule for whether a view may be applied. The interface follows it; the API enforces it. */
export function canApply({ risks }: Pick<AssessedView, "risks">): boolean {
  return risks.every((risk) => risk.severity !== "blocking");
}
