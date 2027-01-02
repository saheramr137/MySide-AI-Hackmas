import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WORDS } from "../../src/modules/dataset-api/answer-words.js";
import { signed } from "../../src/modules/focus/desk.js";
import { WARDS, type Talk } from "./expenses.js";
import { answerIn, plan, startTalk, textOf } from "./talk.js";

/* The same rules on a table about something else: shifts on a ward. Plans that are clear are carried out at once, and unclear ones are not guessed at. */

let talk: Talk;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-02T09:00:00Z") });
  talk = await startTalk(WARDS);
});
afterEach(async () => {
  await talk.close();
  vi.useRealTimers();
});

const byWard = { field: "Ward", said: "ward", names: ["ward", "قسم"] };
const hours = { as: "hours", op: "sum", field: "Nurse hours" };
const month = (two: string, last: number) => ({
  ...{ field: "Started", op: "between", from: `2026-${two}-01`, to: `2026-${two}-${last}` },
});
const OCTOBER = { from: "2026-10-01", to: "2026-10-31" };
const NOVEMBER = { from: "2026-11-01", to: "2026-11-30" };

describe("two months beside each other", () => {
  const TEXT = "Compare the nurse hours by ward in November 2026 with October 2026.";
  it.each([
    [
      "as two periods",
      { groupBy: [byWard], compare: { field: "Started", current: NOVEMBER, previous: OCTOBER } },
    ],
    [
      "with the later one as a condition as well",
      {
        where: [month("11", 30)],
        groupBy: [byWard],
        compare: { field: "Started", current: NOVEMBER, previous: OCTOBER },
      },
    ],
    [
      "as one line for each month",
      {
        where: [{ field: "Started", op: "between", from: OCTOBER.from, to: NOVEMBER.to }],
        groupBy: [
          { field: "Started", bucket: "month", said: "November", names: ["month"] },
          byWard,
        ],
      },
    ],
    [
      "with the change as an amount divided by itself",
      {
        groupBy: [byWard],
        compare: { field: "Started", current: NOVEMBER, previous: OCTOBER },
        measures: [
          hours,
          {
            as: "change_percent",
            op: "ratio",
            of: { op: "sum", field: "Nurse hours" },
            per: { op: "sum", field: "Nurse hours" },
          },
        ],
      },
    ],
  ])("are compared at once: %s", async (_, more) => {
    const answer = answerIn(
      await talk.ask(TEXT, plan({ kind: "summary", measures: [hours], ...more })),
    );
    expect(answer.periods).toEqual({ current: NOVEMBER, previous: OCTOBER });
    if (answer.result.kind !== "summary") throw new Error("no summary");
    const lines = answer.result.groups.map(({ by, figures }) => {
      expect(Object.keys(figures)).toEqual(["hours"]);
      const figure = figures.hours;
      return figure && "change" in figure ? [by[0], figure.change.value] : [];
    });
    expect(Object.fromEntries(lines)).toEqual({
      East: "-20",
      North: "-20",
      South: "-25",
      West: "15",
    });
  });

  it("stay beside each other where no difference is asked for", async () => {
    const answer = answerIn(
      await talk.ask(
        "Nurse hours by ward and month in October and November 2026",
        plan({
          ...{ kind: "summary", measures: [hours] },
          where: [{ field: "Started", op: "between", from: OCTOBER.from, to: NOVEMBER.to }],
          groupBy: [byWard, { field: "Started", bucket: "month", said: "month", names: ["month"] }],
        }),
      ),
    );
    expect(answer.periods).toBeNull();
  });
});

describe("a share", () => {
  const ask = (measure: object, ...next: object[]) =>
    talk.ask(
      "What percentage of all nurse hours does each ward have in October 2026?",
      ...[measure, ...next].map((one) =>
        plan({
          ...{ kind: "summary", where: [month("10", 31)], groupBy: [byWard] },
          measures: [hours, one],
        }),
      ),
    );
  it.each([
    ["without its amount", {}],
    ["with the amount as the divisor", { per: { op: "sum", field: "Nurse hours" } }],
    ["with the field beside it", { field: "Nurse hours" }],
    [
      "with both halves the same",
      {
        of: { op: "sum", field: "Nurse hours" },
        per: { op: "sum", field: "Nurse hours" },
      },
    ],
  ])("is understood %s", async (_, more) => {
    const text = textOf(answerIn(await ask({ as: "part", op: "share", ...more })));
    expect(text).toMatch(/South, 50% of the total, followed by North with 30 \(30%\)/);
  });

  it("of another amount is no share of the one beside it", async () => {
    const other = { as: "part", op: "share", per: { op: "count" } };
    const right = { as: "part", op: "share", of: { op: "count" } };
    const answer = answerIn(await ask(other, right));
    expect(
      answer.result.evidence.calculations.map(({ method, fields }) => [method, fields]),
    ).toEqual([
      ["sum", ["Nurse hours"]],
      ["share_of_total", []],
    ]);
    // What was wrong was said, and not only that something was.
    expect(JSON.stringify(talk.tasks)).toContain("noticed");
  });
});

it("writes a fall with a minus alone, also in Arabic", () => {
  const { en, ar } = { en: WORDS.en.amount("-50", null), ar: WORDS.ar.amount("-50", null) };
  expect([signed(en), signed(ar), signed("50")]).toEqual(["−50", "\u200e−50", "+50"]);
});

describe("a period that is pointed at", () => {
  it("stays beside the other one if that is asked", async () => {
    const wards = { kind: "summary", groupBy: [byWard], measures: [hours] };
    await talk.ask(
      "Nurse hours by ward in November 2026",
      plan({ ...wards, where: [month("11", 30)] }),
    );
    const compare = { field: "Started", current: NOVEMBER, previous: OCTOBER };
    const answer = answerIn(
      await talk.ask("Compare each ward with the previous month", plan({ ...wards, compare })),
    );
    expect(answer.periods).toEqual({ current: NOVEMBER, previous: OCTOBER });
  });

  it("is the one before, also if the model puts both beside each other", async () => {
    await talk.ask(
      "Nurse hours by ward in November 2026",
      plan({ kind: "summary", where: [month("11", 30)], groupBy: [byWard], measures: [hours] }),
    );
    const answer = answerIn(
      await talk.ask(
        "What about the previous month?",
        plan({
          ...{ kind: "summary", groupBy: [byWard], measures: [hours] },
          compare: { field: "Started", current: NOVEMBER, previous: OCTOBER },
        }),
      ),
    );
    expect(answer.periods).toBeNull();
    expect(answer.result.evidence.filters).toMatchObject([{ field: "Started", ...OCTOBER }]);
  });
});
