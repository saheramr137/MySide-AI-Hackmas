import { describe, expect, test } from "vitest";
import {
  AssessedViewSchema,
  ApplyViewRequestSchema,
  canApply,
  CompleteTrayRequestSchema,
  CompleteTrayResponseSchema,
  DemoRoleSchema,
  MeResponseSchema,
  PreferencesResponseSchema,
  PreviewRequestSchema,
  PreviewResponseSchema,
  SignInOptionsSchema,
  sumQuantity,
  TraySchema,
  UpdatePreferencesRequestSchema,
  ViewResponseSchema,
  ViewSpecSchema,
} from "../src/index.js";
import * as fixtures from "../src/fixtures/index.js";

const { fullTraysPreview, traysOfFive, traysOfSix, urgentTasksPreview } = fixtures;
const unsafe = fullTraysPreview.requested;
const safer = fixtures.saferTraysView;

describe("example payloads match their contracts", () => {
  test.each([
    ["warning preview", PreviewResponseSchema, fullTraysPreview],
    ["success preview", PreviewResponseSchema, fixtures.traysOfFivePreview],
    ["orders preview", PreviewResponseSchema, fixtures.biggestOrdersPreview],
    ["tasks preview", PreviewResponseSchema, urgentTasksPreview],
    ["question", PreviewResponseSchema, fixtures.questionResponse],
    ["failure", PreviewResponseSchema, fixtures.failureResponse],
    ["preview request", PreviewRequestSchema, fixtures.previewRequest],
    ["apply request", ApplyViewRequestSchema, fixtures.applyAlternative],
    ["original view", ViewResponseSchema, fixtures.originalView],
    ["applied view", ViewResponseSchema, fixtures.appliedView],
    ["owner", MeResponseSchema, fixtures.owner],
    ["baker", MeResponseSchema, fixtures.baker],
    ["a personal account", MeResponseSchema, fixtures.personal],
    ["preferences", PreferencesResponseSchema, fixtures.bakerPreferences],
    ["preferences change", UpdatePreferencesRequestSchema, fixtures.updateOvenCapacity],
    ["tray completion", CompleteTrayRequestSchema, fixtures.completeFirstTray],
    ["completed tray", CompleteTrayResponseSchema, fixtures.firstTrayCompleted],
  ])("%s", (_name, schema, payload) => {
    expect(schema.parse(payload)).toEqual(payload);
  });
});

describe("fixtures state the acceptance scenarios", () => {
  const sizes = (trays: typeof traysOfSix) => trays.map((tray) => sumQuantity(tray.portions));

  test("A1 and A7: tray sizes", () => {
    expect(sizes(traysOfSix)).toEqual([6, 6, 2]);
    expect(sizes(traysOfFive)).toEqual([5, 5, 4]);
  });

  test("A2: the first tray leaves eight", () => {
    const { orders } = fixtures.firstTrayCompleted.orders;
    expect(orders.map((o) => `${o.completed}/${o.quantity}`)).toEqual(["4/4", "2/10"]);
  });

  test("A4 and A5: full trays hides two; the exception hides none", () => {
    expect(unsafe.simulation).toMatchObject({ shown: 12, total: 14 });
    expect(sumQuantity(unsafe.simulation.hidden)).toBe(2);
    expect(safer.simulation).toMatchObject({ shown: 14, total: 14, hidden: [] });
  });

  test("A9: the baker has no access to finance", () => {
    expect(fixtures.baker.permissions).not.toContain("finance.read");
  });
});

describe("roles", () => {
  const { personal } = fixtures;

  test("a personal account may import data, and has nothing of the shared records", () => {
    expect(personal.permissions).toEqual(["datasets.import"]);
  });

  test.each(["member", "admin", "Owner", "", null, undefined])("%s is none", (role) => {
    expect(MeResponseSchema.safeParse({ ...personal, role }).success).toBe(false);
  });

  test("the accounts without a password and the demonstrations have only two", () => {
    const options = (role: string) => ({
      ...{ workos: false, visitorDemo: true, demoUsers: [{ id: "x", name: "X", role }] },
    });
    for (const role of ["owner", "baker"]) {
      expect(SignInOptionsSchema.safeParse(options(role)).success).toBe(true);
      expect(DemoRoleSchema.safeParse(role).success).toBe(true);
    }
    expect(SignInOptionsSchema.safeParse(options("personal")).success).toBe(false);
    expect(DemoRoleSchema.safeParse("personal").success).toBe(false);
  });
});

describe("ViewSpec rejects", () => {
  const { view } = urgentTasksPreview.requested;
  const trays = unsafe.view;
  test.each([
    ["an unknown layout", { ...view, layout: "hologram" }],
    ["an unknown source", { ...view, source: "payments" }],
    ["a field from another source", { ...view, fields: ["pickup"] }],
    ["a financial field", { ...trays, fields: ["price"] }],
    ["a repeated field", { ...view, fields: ["priority", "priority"] }],
    [
      "a sort on a field that cannot be sorted",
      { ...trays, sort: { field: "contents", direction: "asc" } },
    ],
    ["markup in an extra property", { ...view, html: "<b>x</b>" }],
    ["an expression as a visibility rule", { ...trays, visibility: "order.quantity > 2" }],
    [
      "an exception to a rule that hides nothing",
      { ...trays, visibility: { rule: "all", keepPickupsWithinMinutes: 30 } },
    ],
    ["an impossible capacity", { ...trays, capacity: 0 }],
    ["a missing schema version", { ...view, schemaVersion: undefined }],
  ])("%s", (_name, value) => {
    expect(ViewSpecSchema.safeParse(value).success).toBe(false);
  });
});

describe("safety", () => {
  test("a view that hides urgent work cannot be applied, and its alternative can", () => {
    expect(canApply(unsafe)).toBe(false);
    expect(canApply(safer)).toBe(true);
  });

  const { risks } = unsafe;
  test.each([
    ["hidden work that no risk reports", { ...unsafe, risks: [] }],
    ["a blocking risk played down", { ...unsafe, risks: [{ ...risks[0], severity: "warning" }] }],
    ["counts that do not add up", { ...unsafe, simulation: { ...unsafe.simulation, total: 15 } }],
    [
      "counts that contradict the records",
      { ...unsafe, data: { source: "trays", trays: traysOfSix } },
    ],
    ["records from another source", { ...unsafe, data: urgentTasksPreview.requested.data }],
  ])("an assessed view is rejected for %s", (_name, value) => {
    expect(AssessedViewSchema.safeParse(value).success).toBe(false);
  });

  test.each([
    ["a risky view presented as a success", { ...urgentTasksPreview, requested: unsafe }],
    ["an unsafe alternative", { ...fullTraysPreview, alternative: unsafe }],
  ])("a preview is rejected for %s", (_name, value) => {
    expect(PreviewResponseSchema.safeParse(value).success).toBe(false);
  });

  test("an apply request cannot carry its own view", () => {
    const request = { ...fixtures.applyAlternative, view: unsafe.view };
    expect(ApplyViewRequestSchema.safeParse(request).success).toBe(false);
  });

  test("a tray cannot hold more than its capacity", () => {
    expect(TraySchema.safeParse({ ...traysOfSix[0], capacity: 5 }).success).toBe(false);
  });

  test("an empty preferences change is rejected", () => {
    expect(
      UpdatePreferencesRequestSchema.safeParse({ expectedVersion: 1, changes: {} }).success,
    ).toBe(false);
  });
});
