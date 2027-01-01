import { describe, expect, test } from "vitest";
import * as fixtures from "../src/fixtures/index.js";
import {
  columnNameKey,
  ConfirmImportRequestSchema,
  DatasetAnswerSchema,
  DatasetDetailSchema,
  DatasetFigureSchema,
  DatasetListResponseSchema,
  DatasetQueryRequestSchema,
  DatasetQueryResponseSchema,
  DatasetResultSchema,
  ConfirmReadingsRequestSchema,
  KeepViewRequestSchema,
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
    ["suggestion", DatasetQueryRequestSchema, fixtures.datasetSuggestion],
    ["next step", DatasetQueryRequestSchema, fixtures.datasetNextStep],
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

  test("a next step names the answer that it goes on from, and nothing else", () => {
    const step = fixtures.datasetNextStep;
    const extras = [{ text: "All" }, { datasetId: "d1" }, { plan: {} }, { answerId: undefined }];
    for (const extra of extras) {
      expect(DatasetQueryRequestSchema.safeParse({ ...step, ...extra }).success).toBe(false);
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
  test("always says something, in both languages, and offers a few next steps at most", () => {
    const parse = (extra: object) =>
      DatasetQueryResponseSchema.safeParse({ ...fixtures.datasetBreakdown, ...extra }).success;
    const text = { en: "Three.", ar: "تلاتة." };
    const step = (id: number) => ({ id: `f${String(id)}`, text });
    expect(parse({ told: [{ kind: "answer", text }], followUps: [] })).toBe(true);
    expect(parse({ told: [] })).toBe(false);
    expect(parse({ told: undefined })).toBe(false);
    expect(parse({ told: [{ kind: "answer", text: { en: "Three." } }] })).toBe(false);
    expect(parse({ told: [{ kind: "advice", text }] })).toBe(false);
    expect(parse({ followUps: [1, 2, 3, 4].map(step) })).toBe(true);
    expect(parse({ followUps: [1, 2, 3, 4, 5].map(step) })).toBe(false);
    // The browser gets the words of a next step and never its plan.
    expect(parse({ followUps: [{ ...step(1), plan: {} }] })).toBe(false);
  });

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

describe("a figure", () => {
  const accepts = (figure: object) => DatasetFigureSchema.safeParse(figure).success;
  const eur = (value: string) => ({ value, unit: "EUR" });

  test.each([
    ["0"],
    ["7"],
    ["-3"],
    ["0.1"],
    ["-0.50"],
    ["1250.10"],
    ["33.333333"],
    // More digits than a JavaScript number has.
    ["9007199254740993.10"],
    [`${"9".repeat(60)}.${"1".repeat(40)}`],
  ])("keeps every digit of %s", (value) => {
    const sent: unknown = JSON.parse(JSON.stringify(eur(value)));
    expect(DatasetFigureSchema.parse(sent)).toEqual(eur(value));
  });

  test.each([
    ["nothing", ""],
    ["a space", " "],
    ["a space around it", " 1"],
    ["a line end", "1\n"],
    ["words", "about 5"],
    ["markup", "<b>1</b>"],
    ["groups of digits", "1,250.10"],
    ["a decimal comma", "1250,10"],
    ["an exponent", "1e3"],
    ["a plus", "+1"],
    ["two signs", "--1"],
    ["a sign alone", "-"],
    ["no digit before the point", ".5"],
    ["no digit after the point", "5."],
    ["two points", "1.2.3"],
    ["zeros in front", "007"],
    ["hexadecimal", "0x10"],
    ["not a number", "NaN"],
    ["infinity", "Infinity"],
    ["Arabic digits", "٧"],
    ["a currency inside", "EUR 7"],
  ])("refuses %s", (_what, value) => {
    expect(accepts(eur(value))).toBe(false);
    expect(accepts({ value, unit: null })).toBe(false);
  });

  test("can be a day that exists, without a unit", () => {
    for (const value of ["2026-12-28", "2028-02-29", "2000-02-29"]) {
      expect(accepts({ value, unit: null, used: 3 })).toBe(true);
      expect(accepts({ value, unit: "EUR" })).toBe(false);
      expect(accepts({ value, unit: "%" })).toBe(false);
      expect(accepts({ value, unit: null, rounded: true })).toBe(false);
    }
    for (const value of [
      ...["2026-02-29", "1900-02-29", "2026-04-31", "2026-13-01", "2026-00-10", "2026-01-00"],
      ...["2026-1-5", "2026-12", "28/12/2026", "2026-12-28T00:00:00Z", "26-12-28"],
    ]) {
      expect(accepts({ value, unit: null }), value).toBe(false);
    }
  });

  test("has a currency code, a percent sign or no unit", () => {
    for (const unit of ["EUR", "EGP", "USD", "%", null]) {
      expect(accepts({ value: "1", unit })).toBe(true);
    }
    for (const unit of ["", "eur", "EU", "EURO", "€", "E£", " EUR", "EUR\n", "ج.م", "<b>"]) {
      expect(accepts({ value: "1", unit }), unit).toBe(false);
    }
  });

  test("has a value or a reason, and never both or neither", () => {
    for (const reason of ["no_values", "zero_denominator", "mixed_currency", "withheld"]) {
      expect(accepts({ value: null, unit: null, reason })).toBe(true);
      expect(accepts({ value: "1", unit: null, reason })).toBe(false);
      expect(accepts({ value: "0", unit: null, reason })).toBe(false);
    }
    expect(accepts({ value: null, unit: null })).toBe(false);
    expect(accepts({ value: null, unit: null, reason: "unknown" })).toBe(false);
  });

  test("does not contradict its reason", () => {
    const missing = { value: null, unit: null };
    expect(accepts({ ...missing, reason: "no_values", used: 0 })).toBe(true);
    expect(accepts({ ...missing, reason: "no_values", used: 1 })).toBe(false);
    expect(accepts({ ...missing, reason: "no_values", rounded: true })).toBe(false);
    // What would have been its unit can still be said.
    expect(accepts({ value: null, unit: "EUR", reason: "no_values" })).toBe(true);
    // Zero is a value. Nobody has to look for a reason.
    expect(accepts({ value: "0", unit: "EUR", used: 0 })).toBe(true);
    // The change in percent from euros to dollars.
    expect(accepts({ value: null, unit: "%", reason: "mixed_currency" })).toBe(true);
    expect(accepts({ value: null, unit: "EUR", reason: "mixed_currency" })).toBe(false);
  });

  test("in several currencies gives each once, and no sum", () => {
    const mixed = { value: null, unit: null, reason: "mixed_currency" };
    const euros = { currency: "EUR", value: "10.5", used: 1 };
    const dollars = { currency: "USD", value: "7", used: 1 };
    const unnamed = { currency: null, value: "7", used: 1 };
    const parts = (...byCurrency: object[]) => accepts({ ...mixed, byCurrency });
    expect(parts(euros, dollars)).toBe(true);
    expect(parts(euros, unnamed)).toBe(true);
    expect(parts()).toBe(false);
    expect(parts(euros)).toBe(false);
    expect(parts(euros, euros)).toBe(false);
    expect(parts(euros, unnamed, unnamed)).toBe(false);
    for (const wrong of [
      ...[{ currency: "usd" }, { currency: "$" }, { currency: "" }, { value: "1,000" }],
      ...[{ value: "2026-01-01" }, { value: null }, { used: -1 }, { used: 0.5 }],
    ]) {
      expect(parts(euros, { ...dollars, ...wrong }), JSON.stringify(wrong)).toBe(false);
    }
    const byCurrency = [euros, dollars];
    expect(accepts({ value: "17.5", unit: "EUR", byCurrency })).toBe(false);
    expect(accepts({ ...mixed, reason: "withheld", byCurrency })).toBe(false);
  });
});

describe("the columns of a confirmed import", () => {
  const about = { reading: "auto", fieldClass: "personal" } as const;
  const confirm = (...columns: { index: number; name: string }[]) =>
    ConfirmImportRequestSchema.safeParse({
      ...fixtures.importConfirmed,
      columns: columns.map((column) => ({ ...column, ...about })),
    });
  const named = (...names: string[]) =>
    confirm(...names.map((name, index) => ({ index, name }))).success;

  test("are each used once, in any order", () => {
    expect(confirm({ index: 2, name: "A" }, { index: 0, name: "B" }).success).toBe(true);
    expect(confirm({ index: 0, name: "A" }, { index: 0, name: "B" }).success).toBe(false);
  });

  test("are within the limits of a file", () => {
    const last = IMPORT_LIMITS.columns - 1;
    expect(confirm({ index: last, name: "A" }).success).toBe(true);
    for (const index of [last + 1, -1, 0.5, NaN]) {
      expect(confirm({ index, name: "A" }).success).toBe(false);
    }
    const all = Array.from({ length: IMPORT_LIMITS.columns }, (_, index) => `Column ${index}`);
    expect(named(...all)).toBe(true);
    expect(named("x".repeat(IMPORT_LIMITS.nameLength))).toBe(true);
    expect(named("x".repeat(IMPORT_LIMITS.nameLength + 1))).toBe(false);
  });

  test.each([
    ["the same letters", "Name", "Name"],
    ["capitals", "Name", "NAME"],
    ["spaces around it", "Name", " Name "],
    ["spaces inside", "First name", "First \t name"],
    ["a space that does not break", "First name", "First\u00a0name"],
    ["wide letters", "name", "ＮＡＭＥ"],
    ["an accent written in two ways", "Caf\u00e9", "Cafe\u0301"],
    ["an invisible letter at the end", "Name", "Name\u200b"],
    ["a sign for the direction of text", "العميل", "\u200fالعميل"],
    ["another form of the Arabic letters", "لا", "\ufefb"],
  ])("cannot differ only in %s", (_what, one, other) => {
    expect(columnNameKey(one)).toBe(columnNameKey(other));
    expect(named(one, other)).toBe(false);
  });

  test("can have names that people can tell apart", () => {
    expect(named("Name", "Name (2)", "الاسم", "اسم", "First name", "Firstname")).toBe(true);
  });

  test("need a name that can be seen", () => {
    for (const name of ["", "  ", "\u200b", "\u200e\u200f", "\u0000"]) {
      expect(named(name), JSON.stringify(name)).toBe(false);
    }
  });

  test("are refused without repeating a name, which can be personal", () => {
    const { error } = confirm(
      { index: 0, name: "Salary of Mona" },
      { index: 0, name: "salary of mona" },
    );
    expect(error?.issues).toHaveLength(2);
    expect(JSON.stringify(error?.issues)).not.toMatch(/mona/i);
  });

  test("each need a privacy class that exists", () => {
    const [column] = fixtures.importConfirmed.columns;
    for (const fieldClass of [undefined, null, "", "private", "PUBLIC"]) {
      const columns = [{ ...column, fieldClass }];
      const request = { ...fixtures.importConfirmed, columns };
      expect(ConfirmImportRequestSchema.safeParse(request).success).toBe(false);
    }
  });
});

/** Fixtures of one kind, so that the tests can change parts of them. */
const answerIn = (response: typeof fixtures.datasetRecords) => {
  if (response.kind !== "answer") throw new Error("not an answer");
  return response;
};

describe("a list of records", () => {
  const { result } = answerIn(fixtures.datasetRecords);
  const accepts = (columns: string[], rows: unknown[][]) =>
    DatasetResultSchema.safeParse({ ...result, columns, rows }).success;

  test("has one cell for each column in every row", () => {
    expect(accepts(["A", "B"], [["a", 1]])).toBe(true);
    expect(
      accepts(
        ["A", "B"],
        [
          ["a", null],
          [false, ""],
        ],
      ),
    ).toBe(true);
    expect(accepts(["A", "B"], [])).toBe(true);
    expect(accepts(["A", "B"], [["a"]])).toBe(false);
    expect(accepts(["A", "B"], [["a", "b", "c"]])).toBe(false);
    expect(accepts(["A", "B"], [[]])).toBe(false);
    expect(accepts([], [["a"]])).toBe(false);
    // One wrong row among many is enough, wherever it is.
    const good = Array.from({ length: 200 }, () => ["a", "b"]);
    expect(accepts(["A", "B"], good)).toBe(true);
    expect(accepts(["A", "B"], [...good, ["a"]])).toBe(false);
  });

  test("is refused inside an answer as well", () => {
    const response = { ...fixtures.datasetRecords, result: { ...result, rows: [["Search"]] } };
    expect(DatasetQueryResponseSchema.safeParse(response).success).toBe(false);
  });
});

describe("the periods of an answer", () => {
  const comparison = answerIn(fixtures.datasetComparison);
  const breakdown = answerIn(fixtures.datasetBreakdown);
  const records = answerIn(fixtures.datasetRecords);
  const accepts = (answer: object) => DatasetQueryResponseSchema.safeParse(answer).success;
  const days = (from: string, to: string) => ({ from, to });
  const comparing = (current: object, previous: object) =>
    accepts({ ...comparison, periods: { current, previous } });

  test("are there whenever something is compared, whatever the operation is called", () => {
    expect(accepts({ ...comparison, periods: null })).toBe(false);
    expect(accepts({ ...comparison, operation: "breakdown", periods: null })).toBe(false);
    expect(accepts({ ...comparison, operation: "breakdown" })).toBe(true);
    // Nothing was found, and it still has to say when.
    const empty = { ...comparison, result: { ...comparison.result, groups: [], total: 0 } };
    expect(accepts(empty)).toBe(true);
    expect(accepts({ ...empty, periods: null })).toBe(false);
  });

  test("are not needed for a total, and never belong to a list", () => {
    expect(accepts({ ...breakdown, operation: "total" })).toBe(true);
    expect(accepts({ ...records, periods: comparison.periods })).toBe(false);
  });

  test("begin before they end, and may be one day", () => {
    const november = days("2026-11-01", "2026-11-30");
    const today = days("2026-12-28", "2026-12-28");
    expect(comparing(today, days("2026-12-27", "2026-12-27"))).toBe(true);
    expect(comparing(days("2026-01-01", "2026-12-28"), days("2025-01-01", "2025-12-28"))).toBe(
      true,
    );
    expect(comparing(days("2027-01-01", "2027-01-02"), days("2026-12-31", "2027-01-01"))).toBe(
      true,
    );
    for (const wrong of [
      ...[days("2026-11-30", "2026-11-01"), days("2027-01-01", "2026-12-31")],
      ...[days("2026-11-01", "2026-11-31"), days("2026-11-1", "2026-11-30"), days("", "")],
      ...[{ from: "2026-11-01" }, { from: null, to: "2026-11-30" }],
    ]) {
      expect(comparing(wrong, november), JSON.stringify(wrong)).toBe(false);
      expect(comparing(november, wrong), JSON.stringify(wrong)).toBe(false);
    }
  });

  test("are both named", () => {
    const { current } = comparison.periods ?? {};
    expect(accepts({ ...comparison, periods: { current } })).toBe(false);
  });

  test("are checked in an answer without a conversation too, and nothing else is let in", () => {
    if (comparison.kind !== "answer") throw new Error("not an answer");
    const { conversationId, answerId, displays, told, followUps, ...answer } = comparison;
    expect([conversationId, answerId, displays, told, followUps]).toBeTruthy();
    expect(DatasetAnswerSchema.safeParse(answer).success).toBe(true);
    expect(DatasetAnswerSchema.safeParse({ ...answer, periods: null }).success).toBe(false);
    expect(DatasetAnswerSchema.safeParse(comparison).success).toBe(false);
    expect(accepts(answer)).toBe(false);
  });
});

// Windows PowerShell 5.1 reads UTF-8 without a mark as another encoding unless it is told. The file itself was right.
test("the Arabic example is Arabic in the repository", () => {
  if (fixtures.datasetValueQuestion.kind !== "value_question") throw new Error("no question");
  const label = fixtures.datasetValueQuestion.choices[0]?.label ?? "";
  expect([...label].map((letter) => letter.codePointAt(0)?.toString(16))).toEqual([
    ...["627", "644", "645", "639", "627", "62f", "64a"],
  ]);
});

describe("the personal workspace", () => {
  const actionId = "00000000-0000-4000-8000-000000000001";
  const keep = {
    ...{ actionId, conversationId: "c", answerId: "a", title: "Mine", display: "auto" },
  };
  const readings = (column: object) =>
    ConfirmReadingsRequestSchema.safeParse({
      actionId,
      version: 1,
      columns: [{ name: "Fee", ...column }],
    }).success;

  test("a suggestion is sent by its ID, without words or a plan", () => {
    expect(DatasetQueryRequestSchema.safeParse(fixtures.datasetSuggestion).success).toBe(true);
    for (const more of [{ text: "Total" }, { plan: {} }, { suggestionId: "" }]) {
      expect(
        DatasetQueryRequestSchema.safeParse({ ...fixtures.datasetSuggestion, ...more }).success,
      ).toBe(false);
    }
  });

  test("a conversation goes on from a kept view by its ID, and from nothing else", () => {
    const request = { datasetId: "example-campaigns", viewId: "view-1" };
    expect(DatasetQueryRequestSchema.safeParse(request).success).toBe(true);
    for (const more of [{ text: "Total" }, { plan: {} }, { viewId: "" }, { conversationId: "c" }]) {
      expect(DatasetQueryRequestSchema.safeParse({ ...request, ...more }).success).toBe(false);
    }
  });

  test("a view is kept by IDs, with a title that cannot turn the page around", () => {
    expect(KeepViewRequestSchema.safeParse(keep).success).toBe(true);
    for (const more of [
      { plan: {} },
      { title: " " },
      { title: "a\u202eb" },
      { title: "x".repeat(101) },
      { display: "pie" },
    ]) {
      expect(KeepViewRequestSchema.safeParse({ ...keep, ...more }).success).toBe(false);
    }
  });

  test("a currency belongs to money, and a decimal mark to an amount", () => {
    expect(readings({ reading: "money", currency: "USD", decimal: "point" })).toBe(true);
    expect(readings({ reading: "number", decimal: "comma" })).toBe(true);
    expect(readings({ reading: "number", currency: "USD" })).toBe(false);
    expect(readings({ reading: "day_first", decimal: "point" })).toBe(false);
    expect(readings({ reading: "money", currency: "usd" })).toBe(false);
  });
});
