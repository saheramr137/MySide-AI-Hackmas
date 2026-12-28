import { describe, expect, test } from "vitest";
import * as fixtures from "../src/fixtures/index.js";
import {
  ConfirmImportRequestSchema,
  DatasetDetailSchema,
  DatasetFigureSchema,
  DatasetListResponseSchema,
  DatasetQueryRequestSchema,
  DatasetQueryResponseSchema,
  IMPORT_LIMITS,
  ImportPreviewSchema,
} from "../src/index.js";

describe("example payloads match their contracts", () => {
  test.each([
    ["list", DatasetListResponseSchema, fixtures.datasetList],
    ["list without answers", DatasetListResponseSchema, fixtures.datasetListWithoutAnswers],
    ["detail", DatasetDetailSchema, fixtures.datasetDetail],
    ["question", DatasetQueryRequestSchema, fixtures.datasetQuestion],
    ["follow-up", DatasetQueryRequestSchema, fixtures.datasetFollowUp],
    ["choice", DatasetQueryRequestSchema, fixtures.datasetChoice],
    ["breakdown", DatasetQueryResponseSchema, fixtures.datasetBreakdown],
    ["comparison", DatasetQueryResponseSchema, fixtures.datasetComparison],
    ["records", DatasetQueryResponseSchema, fixtures.datasetRecords],
    ["the model's question", DatasetQueryResponseSchema, fixtures.datasetModelQuestion],
    ["value question", DatasetQueryResponseSchema, fixtures.datasetValueQuestion],
    ["declined", DatasetQueryResponseSchema, fixtures.datasetDeclined],
    ["import preview", ImportPreviewSchema, fixtures.importReady],
    ["refused import", ImportPreviewSchema, fixtures.importRefused],
    ["confirmed import", ConfirmImportRequestSchema, fixtures.importConfirmed],
  ])("%s", (_name, schema, value) => {
    expect(schema.parse(value)).toEqual(value);
  });
});

describe("a question carries only words and IDs", () => {
  test.each([
    ["a tenant", { tenantId: "other" }],
    ["a user", { userId: "user-owner" }],
    ["a role", { roles: ["owner"] }],
    ["a policy", { policy: { grants: [] } }],
    ["a dataset version", { version: 1 }],
    ["a plan", { previousPlan: { kind: "records" } }],
    ["earlier messages", { earlier: [{ from: "you", text: "Yes" }] }],
    ["the value of a choice", { chosen: [{ field: "Area", said: "a", value: "b" }] }],
    ["a day", { today: "2020-01-01" }],
    ["a time zone", { timeZone: "UTC" }],
  ])("%s is refused", (_name, extra) => {
    for (const request of [fixtures.datasetQuestion, fixtures.datasetChoice]) {
      expect(DatasetQueryRequestSchema.safeParse({ ...request, ...extra }).success).toBe(false);
    }
  });

  test("an empty or very long text is refused", () => {
    for (const text of ["", "   ", "x".repeat(1_001)]) {
      const request = { ...fixtures.datasetQuestion, text };
      expect(DatasetQueryRequestSchema.safeParse(request).success).toBe(false);
    }
  });
});

describe("an answer", () => {
  test("cannot leave a value out without a reason, or send it as a number", () => {
    expect(DatasetFigureSchema.safeParse({ value: null, unit: "EUR" }).success).toBe(false);
    expect(DatasetFigureSchema.safeParse({ value: 0.1, unit: "EUR" }).success).toBe(false);
  });

  test("cannot bring markup, the plan or anything else that is not declared", () => {
    for (const extra of [{ html: "<b>1</b>" }, { plan: {} }, { explanation: ["Because"] }]) {
      const answer = { ...fixtures.datasetBreakdown, ...extra };
      expect(DatasetQueryResponseSchema.safeParse(answer).success).toBe(false);
    }
  });
});

describe("a confirmed import", () => {
  const [column] = fixtures.importConfirmed.columns;
  test.each([
    ["without columns", { columns: [] }],
    ["with too many", { columns: Array.from({ length: IMPORT_LIMITS.columns + 1 }, () => column) }],
    ["without a privacy class", { columns: [{ index: 0, name: "A", reading: "auto" }] }],
    ["with grants of its own", { grants: [{ to: { role: "owner" } }] }],
    ["without a title", { title: " " }],
  ])("%s is refused", (_name, change) => {
    const request = { ...fixtures.importConfirmed, ...change };
    expect(ConfirmImportRequestSchema.safeParse(request).success).toBe(false);
  });
});
