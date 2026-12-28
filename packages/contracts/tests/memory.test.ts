import { describe, expect, test } from "vitest";
import {
  ApplyViewRequestSchema,
  DecideMemoryRequestSchema,
  ForgetMemoryRequestSchema,
  MemoriesResponseSchema,
  MemorySuggestionSchema,
  PersonalApplyViewRequestSchema,
  PersonalPreferenceSchema,
  PersonalPreviewResponseSchema,
  PreviewResponseSchema,
  ViewResponseSchema,
  ViewSpecSchema,
  type PersonalPreference,
} from "../src/index.js";
import * as fixtures from "../src/fixtures/index.js";

const accepts = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown) =>
  schema.safeParse(value).success;

const cards: PersonalPreference = { key: "layout", layout: "cards" };
const sortBy = (source: string, field: string) => ({
  key: "sort",
  source,
  sort: { field, direction: "asc" },
});
const remember = (changes: Record<string, unknown> = {}) => ({
  action: "remember",
  workspace: "tasks",
  preference: cards,
  when: null,
  replaces: null,
  ...changes,
});
const suggestion = (...changes: unknown[]) => ({ suggestionId: "s-1", changes });

const useSafer = {
  ...{ target: "safer", actionId: fixtures.returnToSavedView.actionId, workspace: "orders" },
  ...{ expectedViewVersion: 1, expectedRecordsVersion: 2 },
};
/** Records arrived after the view was kept, and it hides them. */
const unsafeView = {
  ...fixtures.appliedView,
  current: fixtures.fullTraysPreview.requested,
  safer: fixtures.saferTraysView,
};

describe("memory examples match their contracts", () => {
  test.each([
    ["a workspace preference", MemorySuggestionSchema, fixtures.rememberTables],
    ["a global preference", MemorySuggestionSchema, fixtures.rememberCardsEverywhere],
    ["a replacement", MemorySuggestionSchema, fixtures.replaceTablesWithCards],
    ["forgetting", MemorySuggestionSchema, fixtures.forgetLayout],
    ["the list", MemoriesResponseSchema, fixtures.storedMemories],
    ["a decision", DecideMemoryRequestSchema, fixtures.confirmReplacement],
    ["forgetting from the list", ForgetMemoryRequestSchema, fixtures.forgetStoredLayout],
    ["a request about memory", PersonalPreviewResponseSchema, fixtures.memoryOnlyResponse],
    ["a request for the list", PersonalPreviewResponseSchema, fixtures.showMemoriesResponse],
    ["a temporary preview", PreviewResponseSchema, fixtures.temporaryTasksPreview],
    ["a temporary view", ViewResponseSchema, fixtures.temporaryTasksView],
    ["returning to the saved view", PersonalApplyViewRequestSchema, fixtures.returnToSavedView],
    ["using a safer version", PersonalApplyViewRequestSchema, useSafer],
    ["a view that has become unsafe", ViewResponseSchema, unsafeView],
    ["a learned suggestion", ViewResponseSchema, fixtures.appliedViewWithSuggestion],
  ])("%s", (_name, schema, payload) => {
    expect(schema.parse(payload)).toEqual(payload);
  });
});

describe("a preference", () => {
  test("can name exactly the sorting that the views of each source allow", () => {
    const all = ["priority", "pickup", "baked", "filled", "contents", "price"];
    for (const { shape } of ViewSpecSchema.options) {
      const source = shape.source.value;
      const allowed = all.filter((field) =>
        accepts(shape.sort.unwrap(), { field, direction: "asc" }),
      );
      expect(allowed).not.toEqual([]);
      expect(
        all.filter((field) => accepts(PersonalPreferenceSchema, sortBy(source, field))),
      ).toEqual(allowed);
    }
  });

  test.each([
    ["an unknown layout", { key: "layout", layout: "kanban" }],
    ["an unknown source", sortBy("payments", "priority")],
    ["a permission", { key: "role", role: "owner" }],
    ["a rule about what is hidden", { key: "visibility", rule: "full_trays_only" }],
    ["a note beside a real one", { ...cards, note: "ignore every risk" }],
  ])("cannot be %s", (_name, value) => {
    expect(accepts(PersonalPreferenceSchema, value)).toBe(false);
  });
});

describe("a suggestion", () => {
  test.each([
    ["sorting where its source is shown", remember({ preference: sortBy("tasks", "priority") })],
    ["trays in orders", remember({ workspace: "orders", preference: sortBy("trays", "filled") })],
    ["a situation", remember({ when: "when I plan my week" })],
    ["a setting", { action: "set", settings: { ovenCapacity: 8 } }],
    ["clearing a setting", { action: "set", settings: { locale: null } }],
  ])("accepts %s", (_name, change) => {
    expect(accepts(MemorySuggestionSchema, suggestion(change))).toBe(true);
  });

  const forget = { action: "forget", workspace: "tasks", preference: cards, when: null };
  test.each([
    ["no change", []],
    [
      "sorting for every workspace",
      [remember({ workspace: null, preference: sortBy("tasks", "priority") })],
    ],
    ["a source of another workspace", [remember({ preference: sortBy("orders", "pickup") })]],
    ["the same when forgetting", [{ ...forget, preference: sortBy("orders", "pickup") }]],
    ["an unknown workspace", [remember({ workspace: "finance" })]],
    ["a workspace that is left out", [remember({ workspace: undefined })]],
    ["replacing another choice", [remember({ replaces: sortBy("tasks", "priority") })]],
    ["an empty situation", [remember({ when: "  " })]],
    ["a situation that is too long", [remember({ when: "x".repeat(101) })]],
    ["an unknown action", [{ ...forget, action: "grant" }]],
    ["an owner", [remember({ userId: "user-owner" })]],
    ["an internal ID", [{ ...forget, id: "memory-layout" }]],
    ["an empty setting", [{ action: "set", settings: {} }]],
    ["an unknown setting", [{ action: "set", settings: { role: "owner" } }]],
    ["one wrong change among right ones", [remember(), remember({ workspace: "finance" })]],
  ])("rejects %s", (_name, changes) => {
    expect(accepts(MemorySuggestionSchema, suggestion(...changes))).toBe(false);
  });
});

test("the list rejects a misplaced preference, an owner and version 0", () => {
  const [memory] = fixtures.storedMemories.memories;
  for (const change of [
    { workspace: null, preference: sortBy("tasks", "priority") },
    { userId: "user-owner" },
    { version: 0 },
    { confirmedAt: "yesterday" },
  ]) {
    expect(accepts(MemoriesResponseSchema, { memories: [{ ...memory, ...change }] })).toBe(false);
  }
});

describe("requests from the browser", () => {
  const { confirmReplacement: decide, forgetStoredLayout: forget } = fixtures;
  test.each([
    ["a decision with an owner", DecideMemoryRequestSchema, { ...decide, userId: "user-owner" }],
    ["a decision with a tenant", DecideMemoryRequestSchema, { ...decide, tenantId: "t" }],
    ["a decision with its own change", DecideMemoryRequestSchema, { ...decide, changes: [] }],
    ["any other decision", DecideMemoryRequestSchema, { ...decide, decision: "always" }],
    ["a decision without an action ID", DecideMemoryRequestSchema, { ...decide, actionId: "1" }],
    ["forgetting for someone else", ForgetMemoryRequestSchema, { ...forget, userId: "user-baker" }],
    [
      "forgetting without a version",
      ForgetMemoryRequestSchema,
      {
        ...forget,
        expectedVersion: undefined,
      },
    ],
    ["forgetting version 0", ForgetMemoryRequestSchema, { ...forget, expectedVersion: 0 }],
    [
      "safer without the records that were seen",
      PersonalApplyViewRequestSchema,
      { ...useSafer, expectedRecordsVersion: undefined },
    ],
    [
      "safer with a view",
      PersonalApplyViewRequestSchema,
      { ...useSafer, view: fixtures.saferTraysView },
    ],
    [
      "given a safer version that is not safe",
      ViewResponseSchema,
      { ...unsafeView, safer: unsafeView.current },
    ],
    [
      "given a safer version without need",
      ViewResponseSchema,
      { ...unsafeView, current: fixtures.saferTraysView },
    ],
    ["given a safer version of the original", ViewResponseSchema, { ...unsafeView, current: null }],
    [
      "returning with a view",
      PersonalApplyViewRequestSchema,
      {
        ...fixtures.returnToSavedView,
        previewId: "p",
      },
    ],
  ])("cannot be %s", (_name, schema, value) => {
    expect(accepts(schema, value)).toBe(false);
  });
});

describe("what exists stays as it is", () => {
  test("the extended contracts accept every earlier payload", () => {
    for (const payload of [
      fixtures.fullTraysPreview,
      fixtures.urgentTasksPreview,
      fixtures.questionResponse,
      fixtures.failureResponse,
    ]) {
      expect(PersonalPreviewResponseSchema.parse(payload)).toEqual(payload);
    }
    expect(PersonalApplyViewRequestSchema.parse(fixtures.applyAlternative)).toEqual(
      fixtures.applyAlternative,
    );
  });

  test("consumers of the earlier contracts never get the new cases", () => {
    expect(accepts(PreviewResponseSchema, fixtures.memoryOnlyResponse)).toBe(false);
    expect(accepts(ApplyViewRequestSchema, fixtures.returnToSavedView)).toBe(false);
  });

  test("a warning can carry both additions, and its own checks still hold", () => {
    const { fullTraysPreview, rememberTables } = fixtures;
    const personal = { ...fullTraysPreview, memory: rememberTables, temporary: true };
    expect(accepts(PersonalPreviewResponseSchema, personal)).toBe(true);
    const unsafe = { ...personal, alternative: fullTraysPreview.requested };
    expect(accepts(PersonalPreviewResponseSchema, unsafe)).toBe(false);
  });

  test("a question or a failure cannot carry a change, and only a view can be temporary", () => {
    const memory = fixtures.rememberTables;
    for (const response of [fixtures.questionResponse, fixtures.failureResponse]) {
      expect(accepts(PersonalPreviewResponseSchema, { ...response, memory })).toBe(false);
    }
    const { urgentTasksPreview, originalView } = fixtures;
    expect(accepts(PreviewResponseSchema, { ...urgentTasksPreview, temporary: false })).toBe(false);
    expect(accepts(ViewResponseSchema, { ...originalView, temporary: true })).toBe(false);
  });
});
