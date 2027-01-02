import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AnswerView } from "@/features/datasets/answer-view";
import { AnswerWords } from "@/features/datasets/answer-words";
import {
  DatasetQueryResponseSchema,
  type DatasetAnswer,
  type DatasetQueryResponse,
  type DatasetEvidence,
  type DatasetFigure,
} from "@myside/contracts";
import { canRepeat, useDataConversation } from "@/features/datasets/use-data-conversation";
import { chartsOf, chooseVisual, placeOf } from "@/features/datasets/visual";
import { I18nProvider, useI18n } from "@/i18n/i18n";

/* Typed fixtures. They stand for what the server could answer, and show nothing about the engine or a model. */

const evidence: DatasetEvidence = {
  dataset: { id: "d1", version: 3 },
  filters: [],
  fields: [],
  calculations: [{ measure: "total_cost", method: "sum", fields: ["Cost"] }],
  rows: {
    counts: "only_records_you_may_see",
    considered: 9,
    used: 7,
    excluded: { byFilters: 2, outsidePeriods: 0 },
  },
  warnings: [],
};
const figure = (value: string | null, unit: string | null = "EUR"): DatasetFigure =>
  value === null ? { value, unit, reason: "no_values" } : { value, unit };

function answerOf(
  groups: [string | null, DatasetFigure][],
  parts: Partial<Omit<DatasetAnswer, "result">> & { warnings?: DatasetEvidence["warnings"] } = {},
): DatasetAnswer {
  const { warnings = [], ...rest } = parts;
  return {
    kind: "answer",
    operation: "breakdown",
    groupedBy: [{ field: "Area", bucket: null }],
    periods: null,
    limitations: ["only_records_you_may_see"],
    ...rest,
    result: {
      kind: "summary",
      groups: groups.map(([by, one]) => ({ by: [by], figures: { total_cost: one } })),
      total: groups.length,
      evidence: { ...evidence, warnings },
    },
  };
}

const months = { groupedBy: [{ field: "Day", bucket: "month" as const }] };

describe("the choice of a chart", () => {
  test("groups become bars, and periods a line", () => {
    const groups = answerOf([
      ["A", figure("2")],
      ["B", figure("3")],
    ]);
    expect(chooseVisual(groups).kind).toBe("bars");
    const periods = answerOf(
      [
        ["2026-03", figure("3")],
        ["2025-12", figure("1")],
        ["2026-01", figure("2")],
      ],
      months,
    );
    expect(chooseVisual(periods)).toMatchObject({
      kind: "line",
      points: [{ key: "2025-12" }, { key: "2026-01" }, { key: "2026-03" }],
    });
  });

  test("nothing is drawn that a chart would tell wrongly", () => {
    const twoCurrencies = answerOf([
      ["A", figure("2", "EUR")],
      ["B", figure("3", "USD")],
    ]);
    const mixed = answerOf([
      ["A", figure("2")],
      ["B", figure("4")],
      ["C", { value: null, unit: null, reason: "mixed_currency" }],
    ]);
    const negative = answerOf([
      ["A", figure("2")],
      ["B", figure("-3")],
    ]);
    const undated = answerOf(
      [
        ["2026-01", figure("2")],
        ["2026-02", figure("2")],
        [null, figure("9")],
      ],
      months,
    );
    for (const answer of [twoCurrencies, mixed, negative, undated]) {
      expect(chooseVisual(answer)).toEqual({ kind: "table" });
    }
  });

  test("a person can have it as a table, or periods as bars", () => {
    const periods = answerOf(
      [
        ["2026-01", figure("2")],
        ["2026-02", figure("3")],
        ["2026-03", figure("1")],
      ],
      months,
    );
    expect(chooseVisual(periods, "table")).toEqual({ kind: "table" });
    expect(chooseVisual(periods, "bar")).toMatchObject({
      kind: "bars",
      bars: [{ label: "2026-01" }, { label: "2026-02" }, { label: "2026-03" }],
    });
    expect(chooseVisual(periods, "line").kind).toBe("line");
  });

  test("periods that follow each other are one place apart", () => {
    expect(placeOf("2026-01", "month")).toBe((placeOf("2025-12", "month") ?? 0) + 1);
    expect(placeOf("2026-Q1", "quarter")).toBe((placeOf("2025-Q4", "quarter") ?? 0) + 1);
    expect(placeOf("2026-03-01", "day")).toBe((placeOf("2026-02-28", "day") ?? 0) + 1);
    expect(placeOf("Cairo", "month")).toBeNull();
  });
});

/** Two results for each line. The lines are ranked by the second. */
function salesAnswer(parts: Partial<Omit<DatasetAnswer, "result">> = {}): DatasetAnswer {
  const lines = [
    ["Store", "120", "50"],
    ["App", "90", "30"],
    ["Website", "200", "10"],
  ];
  return {
    kind: "answer",
    operation: "breakdown",
    groupedBy: [{ field: "Channel", bucket: null }],
    periods: null,
    limitations: ["only_records_you_may_see"],
    sortedBy: { by: "measure", name: "p", direction: "desc" },
    ...parts,
    result: {
      kind: "summary",
      groups: lines.map(([name = "", sales = "", profit = ""]) => ({
        by: [name],
        figures: { total_net_sales: figure(sales), p: figure(profit) },
      })),
      total: lines.length,
      evidence: {
        ...evidence,
        calculations: [
          { measure: "total_net_sales", method: "sum", fields: ["Net Sales"] },
          { measure: "p", method: "sum", fields: ["Profit"] },
        ],
      },
    },
  };
}

describe("several results in one answer", () => {
  beforeEach(() => {
    document.documentElement.lang = "en";
  });

  test("the chart shows what the lines are ranked by, or what the person chooses", () => {
    const answer = salesAnswer();
    expect(chartsOf(answer).map(({ measure }) => measure)).toEqual(["total_net_sales", "p"]);
    expect(chooseVisual(answer)).toMatchObject({ kind: "bars", measure: "p" });
    expect(chooseVisual(answer, "bar", "total_net_sales")).toMatchObject({
      measure: "total_net_sales",
      // Whatever is shown, the lines stay in the order of the answer.
      bars: [{ label: "Store" }, { label: "App" }, { label: "Website" }],
    });
    expect(chooseVisual(answer, "bar", "gone")).toMatchObject({ measure: "p" });
    expect(chooseVisual(answer, "table", "p")).toEqual({ kind: "table" });
    // Nothing decides about the order: the first result, as before.
    expect(chooseVisual(salesAnswer({ sortedBy: null }))).toMatchObject({
      measure: "total_net_sales",
    });
  });

  test("the page says what the order is by, in the table and beside the chart", () => {
    show(salesAnswer());
    expect(screen.getByRole("img", { name: /^Chart of Total Profit/ })).toBeTruthy();
    expect(screen.getByText("Ranked by Total Profit, highest first")).toBeTruthy();
    const heads = screen.getAllByRole("columnheader");
    expect(heads.map((head) => head.textContent)).toEqual([
      "Channel",
      "Total Net Sales",
      "Total Profit, shown in the chart",
    ]);
    expect(heads.map((head) => head.getAttribute("aria-sort"))).toEqual([null, null, "descending"]);
    expect(screen.queryByText(/order is still/)).toBeNull();

    const choice = within(screen.getByRole("group", { name: "Show in the chart" }));
    fireEvent.click(choice.getByRole("button", { name: "Total Net Sales", pressed: false }));
    expect(screen.getByRole("img", { name: /^Chart of Total Net Sales/ })).toBeTruthy();
    expect(screen.getByText("The order is still by Total Profit.")).toBeTruthy();
    // The table and its order are the same as before.
    expect(screen.getByRole("columnheader", { name: /Profit/ }).getAttribute("aria-sort")).toBe(
      "descending",
    );
    expect(screen.getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "Store",
      "App",
      "Website",
    ]);
  });

  test("one result needs no choice, and an order by a column is marked there", () => {
    show(
      answerOf(
        [
          ["A", figure("2")],
          ["B", figure("3")],
        ],
        { sortedBy: { by: "field", name: "Area", direction: "asc" } },
      ),
    );
    expect(screen.queryByRole("group", { name: "Show in the chart" })).toBeNull();
    expect(screen.queryByText(/Ranked by/)).toBeNull();
    expect(screen.getByRole("columnheader", { name: "Area" }).getAttribute("aria-sort")).toBe(
      "ascending",
    );
  });

  test("two periods say by which of their parts they are ranked", () => {
    const both = (now: string, before: string, change: string) => ({
      ...{ current: figure(now), previous: figure(before), change: figure(change) },
      changePercent: figure("10", "%"),
    });
    const answer = answerOf([]);
    show({
      ...answer,
      sortedBy: { by: "measure", name: "total_cost", direction: "asc", of: "change" },
      result: {
        ...answer.result,
        kind: "summary",
        total: 2,
        groups: [
          { by: ["A"], figures: { total_cost: both("5", "9", "-4") } },
          { by: ["B"], figures: { total_cost: both("8", "6", "2") } },
        ],
      },
    });
    expect(screen.getByText("Ranked by Total Cost, Change, lowest first")).toBeTruthy();
    // The bars show the two periods, and not the change.
    expect(screen.getByText("The order is still by Total Cost, Change.")).toBeTruthy();
    const sorted = screen
      .getAllByRole("columnheader")
      .filter((head) => head.hasAttribute("aria-sort"));
    expect(sorted.map((head) => head.textContent)).toEqual(["Total Cost, Change"]);
  });

  test("results have names of the page's language and not those of a model", () => {
    document.documentElement.lang = "ar";
    show(salesAnswer());
    expect(screen.queryByText(/total net sales/i)).toBeNull();
    expect(screen.getByRole("columnheader", { name: /إجمالي \u2068Net Sales\u2069/ })).toBeTruthy();
    expect(screen.getByText(/الترتيب حسب إجمالي \u2068Profit\u2069، الأعلى أولًا/)).toBeTruthy();
  });
});

describe("an answer in words", () => {
  const told = [
    {
      kind: "answer" as const,
      text: { en: "Store has 1,234.50 EUR.", ar: "في \u2068Store 24\u2069 المبلغ 1,234.50 يورو." },
    },
    { kind: "note" as const, text: { en: "2 records are missing.", ar: "سجلين ناقصين." } },
  ];
  const say = (parts: { language?: "en" | "ar"; isShort?: boolean } = {}) =>
    render(<AnswerWords told={told} language={parts.language} isShort={parts.isShort ?? false} />, {
      wrapper: I18nProvider,
    });

  test("is in the language of the question, whatever the page is in", () => {
    document.documentElement.lang = "en";
    const { container } = say({ language: "ar" });
    expect(container.firstElementChild?.getAttribute("dir")).toBe("rtl");
    expect(container.firstElementChild?.getAttribute("lang")).toBe("ar");
    expect(container.textContent).toContain("1,234.50");
  });

  test("an Arabic page has its own digits, but names from the table stay as they are", () => {
    document.documentElement.lang = "ar";
    const { container } = say();
    expect(container.textContent).toContain("١٬٢٣٤٫٥٠ يورو");
    expect(container.textContent).toContain("\u2068Store 24\u2069");
  });

  test("the page leaves out what it says in another place", () => {
    document.documentElement.lang = "en";
    expect(say().container.textContent).toContain("2 records are missing.");
    expect(say({ isShort: true }).container.textContent).toBe("Store has 1,234.50 EUR.");
  });
});

const show = (answer: DatasetAnswer) =>
  render(<AnswerView answer={answer} />, { wrapper: I18nProvider });

describe("an answer", () => {
  test("keeps every digit, and never shows a missing value as zero", () => {
    show(
      answerOf([
        ["A", figure("12345678901234567890.123456")],
        ["B", figure("0.1")],
        ["C", figure(null)],
      ]),
    );
    const table = screen.getByRole("table");
    expect(within(table).getByText("12,345,678,901,234,567,890.123456 EUR")).toBeTruthy();
    expect(within(table).getByText("0.10 EUR")).toBeTruthy();
    const missing = within(table).getByRole("row", { name: /^C/ });
    expect(missing.textContent).toContain("No values");
    expect(missing.textContent).not.toMatch(/\d/);
  });

  test("calls a part of a whole what it is, in percent", () => {
    const answer = answerOf([
      ["Home", { ...figure("78.139869", "%"), rounded: true }],
      ["Food", { ...figure("21.860131", "%"), rounded: true }],
    ]);
    const [calculation] = answer.result.evidence.calculations;
    show({
      ...answer,
      result: {
        ...answer.result,
        evidence: {
          ...answer.result.evidence,
          calculations: [
            {
              measure: calculation?.measure ?? "",
              ...{ method: "share_of_total", fields: ["Cost (EUR)"] },
              wholes: [{ value: "9982.1", unit: "EUR", used: 3 }],
            },
          ],
        },
      },
    });
    const table = within(screen.getByRole("table"));
    // No currency above percentages, and no word about rounding beside every one.
    expect(table.getByRole("columnheader", { name: /Share of total/ }).textContent).not.toContain(
      "EUR",
    );
    expect(table.getByRole("row", { name: /^Home/ }).textContent).toBe("Home78.14%");
    expect(document.body.textContent).toContain("9,982.10 EUR");
  });

  test("tells what is new from what has no value", () => {
    const answer = answerOf([]);
    const none = (reason: DatasetFigure["reason"], unit: string | null = null): DatasetFigure => ({
      ...{ value: null, unit },
      ...(reason && { reason }),
    });
    show({
      ...answer,
      result: {
        ...answer.result,
        kind: "summary",
        total: 2,
        groups: [
          {
            by: ["Fresh"],
            figures: {
              total_cost: {
                ...{ current: figure("680"), previous: none("no_records") },
                ...{ change: figure("680"), changePercent: none("no_records", "%") },
              },
            },
          },
          {
            by: ["Open"],
            figures: {
              total_cost: {
                ...{ current: none("no_values"), previous: figure("5") },
                ...{ change: none("no_values"), changePercent: none("no_values") },
              },
            },
          },
        ],
      },
    });
    const row = (name: RegExp) => screen.getByRole("row", { name }).textContent;
    expect(row(/^Fresh/)).toMatch(/No records.*680.*New$/);
    expect(row(/^Open/)).toMatch(/No values.*No values.*No values$/);
  });

  test("shows currencies side by side", () => {
    show(
      answerOf([
        [
          "A",
          {
            value: null,
            unit: null,
            reason: "mixed_currency",
            byCurrency: [
              { currency: "EUR", value: "10.5", used: 1 },
              { currency: null, value: "7", used: 1 },
            ],
          },
        ],
      ]),
    );
    expect(screen.getByText("10.50 EUR")).toBeTruthy();
    expect(screen.getByText("no currency given")).toBeTruthy();
    expect(screen.queryByText(/17/)).toBeNull();
  });

  test("says how it was calculated and what to be careful about", () => {
    show(
      answerOf([["A", figure("2")]], {
        limitations: ["only_records_you_may_see", "current_period_unfinished"],
        warnings: [{ code: "missing_values", field: "Cost", count: 2 }],
      }),
    );
    expect(screen.getByText("7 of the 9 records that you can see were used.")).toBeTruthy();
    expect(screen.getByText(/version 3 of this data, not by the AI/)).toBeTruthy();
    expect(screen.getByText("Good to know")).toBeTruthy();
    expect(screen.getAllByText(/Cost/).length).toBeGreaterThan(1);
  });

  test("names from a file stay text", () => {
    const { container } = show(answerOf([['<img src="x">', figure("2")]]));
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText('<img src="x">')).toBeTruthy();
  });
});

test("amounts and days are written for the language, without losing a digit", () => {
  const { result } = renderHook(useI18n, { wrapper: I18nProvider });
  const text = () => [
    result.current.formatDecimal("9007199254740993.10"),
    result.current.formatDay("2026-01-31"),
    result.current.formatDay("2026-01"),
    result.current.formatDay("2026-Q1"),
  ];
  expect(text()).toEqual(["9,007,199,254,740,993.10", "Jan 31, 2026", "Jan 2026", "2026-Q1"]);
  act(() => result.current.setLocale("ar"));
  expect(text()[0]).toBe("٩٬٠٠٧٬١٩٩٬٢٥٤٬٧٤٠٬٩٩٣٫١٠");
});

describe("a conversation", () => {
  const answered = (conversationId: string): DatasetQueryResponse =>
    DatasetQueryResponseSchema.parse({
      ...answerOf([["A", figure("2")]]),
      conversationId,
      answerId: "a1",
      displays: ["table"],
      told: [{ kind: "answer", text: { en: "A has 2 EUR.", ar: "في A 2 يورو." } }],
      followUps: [{ id: "f1", text: { en: "Split by Day", ar: "قسّمها حسب Day" } }],
    });
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  const refusal = (status: number, code: string) =>
    reply(status, { error: { code, message: "No" } });

  function setup(...responses: Response[]) {
    const fetch = vi.fn<typeof globalThis.fetch>();
    for (const response of responses) fetch.mockResolvedValueOnce(response);
    vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useDataConversation("d1"));
    const sent = () =>
      fetch.mock.calls.map(([, init]) => JSON.parse(init?.body as string) as unknown);
    const settled = () => waitFor(() => expect(result.current.isThinking).toBe(false));
    return { result, sent, settled };
  }

  test("sends only words and IDs, also when it goes on", async () => {
    const { result, sent, settled } = setup(
      reply(200, answered("c1")),
      reply(200, {
        kind: "value_question",
        conversationId: "c1",
        questionId: "q1",
        field: "Area",
        said: "Maadi",
        choices: [{ id: "x1", label: "المعادي" }],
      }),
      reply(200, answered("c1")),
    );
    act(() => result.current.send("Cost by area"));
    await settled();
    act(() => result.current.send("Only Maadi"));
    await settled();
    expect(result.current.shown?.question).toBe("Cost by area");
    act(() => result.current.pick("q1", { id: "x1", label: "المعادي" }));
    await settled();
    expect(result.current.shown?.question).toBe("Only Maadi");
    expect(sent()).toEqual([
      { datasetId: "d1", text: "Cost by area" },
      { datasetId: "d1", text: "Only Maadi", conversationId: "c1" },
      { conversationId: "c1", questionId: "q1", choiceId: "x1" },
    ]);
  });

  test("a suggestion is sent by its ID, and its words only name the answer on the page", async () => {
    const { result, sent, settled } = setup(
      reply(200, answered("c1")),
      reply(200, answered("c1")),
      reply(200, answered("c1")),
    );
    act(() => result.current.suggest({ id: "s1", text: "What is the total Cost?" }));
    await settled();
    expect(result.current.shown).toMatchObject({
      question: "What is the total Cost?",
      conversationId: "c1",
      answerId: "a1",
    });
    act(() => result.current.send("Only Maadi"));
    await settled();
    act(() => result.current.hide());
    expect(result.current.shown).toBeNull();
    // The next answer is shown again.
    act(() => result.current.suggest({ id: "s2", text: "Another" }));
    await settled();
    expect(result.current.shown?.question).toBe("Another");
    expect(sent()).toEqual([
      { datasetId: "d1", suggestionId: "s1" },
      { datasetId: "d1", text: "Only Maadi", conversationId: "c1" },
      { datasetId: "d1", suggestionId: "s2", conversationId: "c1" },
    ]);
  });

  test("going on from an answer sends only IDs, and is not tried again once that answer is old", async () => {
    const { result, sent, settled } = setup(
      reply(200, answered("c1")),
      reply(200, answered("c1")),
      refusal(409, "STALE_VERSION"),
    );
    act(() => result.current.send("Cost by area"));
    await settled();
    act(() => result.current.follow("a1", { id: "f1", text: "Split by Day" }));
    await settled();
    expect(result.current.shown?.question).toBe("Split by Day");
    act(() => result.current.follow("a1", { id: "f1", text: "Split by Day" }));
    await settled();
    expect(sent().slice(1)).toEqual([
      { conversationId: "c1", answerId: "a1", followUpId: "f1" },
      { conversationId: "c1", answerId: "a1", followUpId: "f1" },
    ]);
    const last = result.current.turns.at(-1);
    expect(last?.reply).toEqual({ phase: "failed", problem: { kind: "stale" } });
    expect(last && canRepeat(last.ask, { kind: "stale" })).toBe(false);
    expect(last && canRepeat(last.ask, { kind: "unreachable" })).toBe(true);
    expect(canRepeat({ text: "One" }, { kind: "stale" })).toBe(true);
  });

  test("a conversation that has ended is not used again", async () => {
    const { result, sent, settled } = setup(
      reply(200, answered("old")),
      refusal(404, "NOT_FOUND"),
      reply(200, answered("new")),
    );
    act(() => result.current.send("One"));
    await settled();
    act(() => result.current.send("Two"));
    await settled();
    const last = result.current.turns.at(-1);
    expect(last?.reply).toEqual({ phase: "failed", problem: { kind: "ended" } });
    act(() => last && result.current.retry(last));
    await settled();
    expect(sent().at(-1)).toEqual({ datasetId: "d1", text: "Two" });
  });

  test.each([
    [409, "STALE_VERSION", "stale"],
    [503, "PROVIDER_UNAVAILABLE", "noModel"],
    [429, "RATE_LIMITED", "limited"],
    [500, "INTERNAL_ERROR", "unreachable"],
  ])("%i %s is said as what it is, without an answer", async (status, code, kind) => {
    const { result, settled } = setup(refusal(status, code));
    act(() => result.current.send("One"));
    await settled();
    expect(result.current.turns[0]?.reply).toMatchObject({ problem: { kind } });
    expect(result.current.shown).toBeNull();
  });

  test("an answer that breaks the contract is not shown", async () => {
    const { result, settled } = setup(
      reply(200, { ...answered("c1"), html: "<script>alert(1)</script>" }),
    );
    act(() => result.current.send("One"));
    await settled();
    expect(result.current.turns[0]?.reply).toMatchObject({ problem: { kind: "unexpected" } });
  });
});
