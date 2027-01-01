import { z } from "zod";
import { TrayCapacitySchema } from "./trays.js";

/** A page of the app. A person has one view of each. */
export const WorkspaceIdSchema = z.enum(["tasks", "orders"]);
export type WorkspaceId = z.infer<typeof WorkspaceIdSchema>;

/** Every layout a view can use. The web app's component registry must cover exactly these. */
export const LayoutSchema = z.enum(["table", "cards"]);
export type Layout = z.infer<typeof LayoutSchema>;

const shape = <const Field extends string, const SortField extends Field>(
  fields: readonly Field[],
  sortFields: readonly SortField[],
) => ({
  schemaVersion: z.literal(1),
  layout: LayoutSchema,
  /** Shown in this order, after the record's title, which is always shown. */
  fields: z
    .array(z.enum(fields))
    .refine((names) => new Set(names).size === names.length, "fields cannot repeat"),
  /** Omit for the source's own order. Ties always keep the source's order. */
  sort: z
    .strictObject({ field: z.enum(sortFields), direction: z.enum(["asc", "desc"]) })
    .optional(),
});

export const TrayVisibilitySchema = z.discriminatedUnion("rule", [
  z.strictObject({ rule: z.literal("all") }),
  z.strictObject({
    rule: z.literal("full_trays_only"),
    /**
     * Exception: also show a batch holding an order due within this many minutes, inclusive, or
     * overdue. It concerns visibility only and says nothing about how long the work takes.
     */
    keepPickupsWithinMinutes: z.int().min(1).max(240).optional(),
  }),
]);

/**
 * A person's view of shared records, as data. `source` selects the records, and with them the only
 * fields a view can name. A field that is not listed cannot be requested, so adding one here is the
 * authorization decision. There is deliberately no field for markup, code or expressions.
 */
export const ViewSpecSchema = z.discriminatedUnion("source", [
  z.strictObject({ source: z.literal("tasks"), ...shape(["priority"], ["priority"]) }),
  z.strictObject({
    source: z.literal("orders"),
    ...shape(["pickup", "baked"], ["pickup", "baked"]),
  }),
  z.strictObject({
    source: z.literal("trays"),
    ...shape(["contents", "filled", "pickup"], ["filled", "pickup"]),
    capacity: TrayCapacitySchema,
    visibility: TrayVisibilitySchema,
  }),
]);
export type ViewSpec = z.infer<typeof ViewSpecSchema>;

/** The sources each workspace can show. */
export const WORKSPACE_SOURCES: Readonly<Record<WorkspaceId, readonly ViewSpec["source"][]>> = {
  tasks: ["tasks"],
  orders: ["orders", "trays"],
};
