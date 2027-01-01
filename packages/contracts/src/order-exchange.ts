import { z } from "zod";
import { OrdersResponseSchema } from "./orders.js";
import { ActionIdSchema, ClockTimeSchema, VersionSchema } from "./primitives.js";

/*
 * Orders that come in from a file, and the report that goes out. Everything here needs the permission "orders.exchange", which
 * only an owner with a real account has. Rules: docs/contracts.md#importing-orders
 */

export const ORDER_IMPORT_LIMITS = {
  bytes: 1_000_000,
  rows: 200,
  /** For one order. */
  quantity: 500,
  /** For all orders together, with those that are there already, because each unit is drawn. */
  totalQuantity: 2000,
  numberLength: 64,
  customerLength: 80,
  /** How many problems are listed. All of them are counted. */
  problems: 20,
} as const;

/** Given by the service that has the file. Never an address or a path. */
export const ExternalFileIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export const ExternalFileSchema = z.strictObject({
  id: ExternalFileIdSchema,
  name: z.string().min(1),
  size: z.int().nonnegative(),
  modifiedAt: z.iso.datetime(),
});
export type ExternalFile = z.infer<typeof ExternalFileSchema>;

/** GET /api/imports/orders/files. The CSV files in the one folder for orders, newest first. */
export const OrderFilesResponseSchema = z.strictObject({
  files: z.array(ExternalFileSchema),
  /** Whether the folder has more than were looked at. */
  isPartial: z.boolean(),
});
export type OrderFilesResponse = z.infer<typeof OrderFilesResponseSchema>;

export const PreviewOrderImportRequestSchema = z.strictObject({ fileId: ExternalFileIdSchema });
export type PreviewOrderImportRequest = z.infer<typeof PreviewOrderImportRequestSchema>;

/** Exactly which content was read, so that nothing else can be confirmed. */
const FileVersionShape = {
  version: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  checksum: z.string().regex(/^[0-9a-f]{40}$/),
};

export const ImportedOrderSchema = z.strictObject({
  /** As the source writes it. */
  number: z.string().min(1),
  customer: z.string().min(1),
  quantity: z.int().positive(),
  pickupTime: ClockTimeSchema,
});
export type ImportedOrder = z.infer<typeof ImportedOrderSchema>;

export const OrderImportProblemSchema = z.strictObject({
  /** Null if it concerns the whole file. */
  line: z.int().positive().nullable(),
  /** The name of the column in the file, as MySide expects it. */
  column: z.enum(["order_id", "customer", "quantity", "pickup_time", "pickup_date"]).nullable(),
  reason: z.enum([
    "too_large",
    "not_utf8",
    "not_csv",
    "no_records",
    "too_many_rows",
    "too_many_columns",
    "uneven_row",
    "open_quote",
    "cell_too_long",
    "missing_column",
    "repeated_column",
    "empty",
    "too_long",
    "unreadable_text",
    "not_a_whole_number",
    "out_of_range",
    "not_a_time",
    "not_a_date",
    "different_day",
    "too_many_in_all",
  ]),
});
export type OrderImportProblem = z.infer<typeof OrderImportProblemSchema>;

export const OrderConflictSchema = z.strictObject({
  number: z.string().min(1),
  line: z.int().positive(),
  /** What it disagrees with: an order that is here already, or an earlier line of the same file. */
  against: z.enum(["orders", "file"]),
  field: z.enum(["customer", "quantity", "pickupTime"]),
  current: z.union([z.string(), z.int()]),
  incoming: z.union([z.string(), z.int()]),
});
export type OrderConflict = z.infer<typeof OrderConflictSchema>;

const file = z.strictObject({
  id: ExternalFileIdSchema,
  name: z.string().min(1),
  ...FileVersionShape,
});

/** POST /api/imports/orders/preview. Stores nothing. Only "ready" can be confirmed. */
export const OrderImportPreviewSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ready"),
    file,
    /** The new orders. None if everything is known already. */
    orders: z.array(ImportedOrderSchema),
    /** Orders that are here already, with the same content. */
    known: z.int().nonnegative(),
    /** Lines that repeat an earlier line of the file exactly. */
    repeated: z.int().nonnegative(),
    day: z.iso.date().nullable(),
    ignoredColumns: z.array(z.string()),
  }),
  z.strictObject({
    status: z.literal("conflict"),
    file,
    conflicts: z.array(OrderConflictSchema).min(1),
  }),
  z.strictObject({
    status: z.literal("invalid"),
    file,
    problems: z.array(OrderImportProblemSchema).min(1).max(ORDER_IMPORT_LIMITS.problems),
    problemCount: z.int().positive(),
  }),
]);
export type OrderImportPreview = z.infer<typeof OrderImportPreviewSchema>;

/**
 * POST /api/imports/orders/confirm. The server reads the same version of the file again and judges it again. If it could not be
 * stored as it was shown, the answer is STALE_VERSION and nothing has changed.
 */
export const ConfirmOrderImportRequestSchema = z.strictObject({
  actionId: ActionIdSchema,
  fileId: ExternalFileIdSchema,
  ...FileVersionShape,
});
export type ConfirmOrderImportRequest = z.infer<typeof ConfirmOrderImportRequestSchema>;

export const ConfirmOrderImportResponseSchema = z.strictObject({
  added: z.int().nonnegative(),
  known: z.int().nonnegative(),
  /** The shared orders straight afterwards. */
  orders: OrdersResponseSchema,
});
export type ConfirmOrderImportResponse = z.infer<typeof ConfirmOrderImportResponseSchema>;

/** GET /api/reports/orders. What the report says, before it goes anywhere. As a file: /api/reports/orders.csv */
export const OrderReportSchema = z.strictObject({
  recordsVersion: VersionSchema,
  rows: z.array(
    ImportedOrderSchema.extend({
      completed: z.int().nonnegative(),
      left: z.int().nonnegative(),
    }).strict(),
  ),
  /** Whether it can be sent to the folder for reports, and not only downloaded. */
  canSend: z.boolean(),
});
export type OrderReport = z.infer<typeof OrderReportSchema>;

/** POST /api/reports/orders/send. Refused with STALE_VERSION if the orders have changed since the person saw the report. */
export const SendOrderReportRequestSchema = z.strictObject({
  actionId: ActionIdSchema,
  expectedRecordsVersion: VersionSchema,
});
export type SendOrderReportRequest = z.infer<typeof SendOrderReportRequestSchema>;

export const SendOrderReportResponseSchema = z.strictObject({ fileName: z.string().min(1) });
export type SendOrderReportResponse = z.infer<typeof SendOrderReportResponseSchema>;
