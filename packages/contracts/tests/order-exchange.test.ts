import { describe, expect, test } from "vitest";
import {
  ConfirmOrderImportRequestSchema,
  ORDER_IMPORT_LIMITS,
  OrderImportPreviewSchema,
  OrderReportSchema,
  PreviewOrderImportRequestSchema,
  SendOrderReportRequestSchema,
} from "../src/index.js";

const file = { id: "100", name: "today.csv", version: "100001", checksum: "a".repeat(40) };
const order = { number: "42", customer: "Mona", quantity: 6, pickupTime: "18:00" };
const ready = {
  ...{ status: "ready", file, orders: [order], known: 0, repeated: 0 },
  ...{ day: null, ignoredColumns: ["price"] },
};
const problem = { line: 2, column: "quantity", reason: "not_a_whole_number" };
const accepts = (value: unknown) => OrderImportPreviewSchema.safeParse(value).success;

describe("a preview", () => {
  test("is ready, a conflict, or invalid, and never two of them", () => {
    const conflict = {
      ...{ number: "42", line: 2, against: "orders", field: "quantity" },
      ...{ current: 6, incoming: 9 },
    };
    expect(accepts(ready)).toBe(true);
    expect(accepts({ status: "conflict", file, conflicts: [conflict] })).toBe(true);
    expect(accepts({ status: "invalid", file, problems: [problem], problemCount: 1 })).toBe(true);
    expect(accepts({ status: "conflict", file, conflicts: [] })).toBe(false);
    expect(accepts({ status: "invalid", file, problems: [], problemCount: 0 })).toBe(false);
    expect(accepts({ ...ready, conflicts: [conflict] })).toBe(false);
  });

  test("has no field for what is not imported", () => {
    expect(accepts({ ...ready, orders: [{ ...order, price: 9 }] })).toBe(false);
    expect(accepts({ ...ready, file: { ...file, url: "https://example.com" } })).toBe(false);
  });

  test("lists only as many problems as the limit", () => {
    const list = (length: number) => ({
      ...{ status: "invalid", file, problemCount: length },
      problems: Array.from({ length }, () => problem),
    });
    expect(accepts(list(ORDER_IMPORT_LIMITS.problems))).toBe(true);
    expect(accepts(list(ORDER_IMPORT_LIMITS.problems + 1))).toBe(false);
  });
});

test("requests name a file by an ID that cannot be a path, and carry no orders", () => {
  const confirm = {
    ...{ actionId: "6f1f7e55-2f0e-4c0e-9d0b-0d9a2f4c8a11", fileId: "100" },
    ...{ version: file.version, checksum: file.checksum },
  };
  expect(ConfirmOrderImportRequestSchema.safeParse(confirm).success).toBe(true);
  expect(ConfirmOrderImportRequestSchema.safeParse({ ...confirm, orders: [order] }).success).toBe(
    false,
  );
  for (const fileId of ["", "../1", "1/content", "1?x=1", "1".repeat(65)]) {
    expect(PreviewOrderImportRequestSchema.safeParse({ fileId }).success, fileId).toBe(false);
  }
  expect(SendOrderReportRequestSchema.safeParse({ actionId: confirm.actionId }).success).toBe(
    false,
  );
});

test("a report has its totals from its rows, and no other field", () => {
  const row = { ...order, completed: 2, left: 4 };
  const report = { recordsVersion: 1, rows: [row], canSend: false };
  expect(OrderReportSchema.safeParse(report).success).toBe(true);
  expect(OrderReportSchema.safeParse({ ...report, rows: [{ ...row, price: 1 }] }).success).toBe(
    false,
  );
});
