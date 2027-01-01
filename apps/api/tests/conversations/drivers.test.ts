import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { driversOf } from "../../src/modules/datasets/drivers.js";
import type { Comparison } from "../../src/modules/datasets/result.js";
import { spokenSummary } from "../../src/modules/speech/spoken-summary.js";
import { unsupportedNumbers } from "./judge.js";
import { answerIn, plan, startTalk, textOf, type Answer } from "./talk.js";

/*
 * Who made the difference between two periods. The table is about a library, and small enough to add up by hand:
 *
 *            North  South  West  East    all
 *   March      40     90    30     -     160
 *   April      70     60    30     -     160
 *   May       100     45    35     -     180
 *   June      120     50    35    65     270
 */

const ROWS = [
  ["2026-03-04", "North", "Novel", "25", "EGP 10", "3"],
  ["2026-03-10", "North", "Atlas", "15", "EGP 20", "5"],
  ["2026-03-12", "South", "Novel", "90", "EGP 30", "20"],
  ["2026-03-20", "West", "Atlas", "30", "EGP 40", "4"],
  ["2026-04-02", "North", "Novel", "70", "EGP 10", "18"],
  ["2026-04-09", "South", "Atlas", "60", "EGP 60", "2"],
  ["2026-04-22", "West", "Novel", "30", "EGP 20", "6"],
  ["2026-05-03", "North", "Atlas", "60", "EGP 30", "19"],
  ["2026-05-04", "North", "Novel", "40", "EGP 30", "2"],
  ["2026-05-11", "South", "Novel", "45", "EGP 30", "21"],
  ["2026-05-19", "West", "Atlas", "35", "EGP 50", "3"],
  ["2026-06-01", "North", "Atlas", "120", "EGP 10", "4"],
  ["2026-06-02", "South", "Novel", "50", "EGP 20", "7"],
  ["2026-06-07", "East", "Novel", "65", "EGP 20", "5"],
  ["2026-06-09", "West", "Novel", "35", "EGP 20", ""],
];
const MONTH = {
  march: { from: "2026-03-01", to: "2026-03-31" },
  april: { from: "2026-04-01", to: "2026-04-30" },
  may: { from: "2026-05-01", to: "2026-05-31" },
  june: { from: "2026-06-01", to: "2026-06-30" },
};

let talk: Awaited<ReturnType<typeof startTalk>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-08-10T09:00:00Z") });
  talk = await startTalk({
    title: "Library",
    columns: ["Day", "Branch", "Shelf", "Loans", "Fee", "Waiting days"],
    rows: ROWS,
    readings: { Loans: "quantity", "Waiting days": "number" },
    shared: ["Branch", "Shelf"],
  });
});
afterAll(async () => {
  await talk.close();
  vi.useRealTimers();
});

const loans = { as: "loans", op: "sum", field: "Loans" };
type Month = keyof typeof MONTH;
async function between(
  previous: Month,
  current: Month,
  more: object = {},
  what = "loans",
): Promise<Answer> {
  talk.startAnew();
  // Nobody can ask as fast as a test.
  vi.setSystemTime(Date.now() + 30_000);
  const answer = answerIn(
    await talk.ask(
      `Compare the ${what} of ${current} 2026 with ${previous} 2026 by branch`,
      plan({
        ...{ kind: "summary", groupBy: [{ field: "Branch" }], measures: [loans] },
        compare: { field: "Day", current: MONTH[current], previous: MONTH[previous] },
        ...more,
      }),
    ),
  );
  expect(unsupportedNumbers(answer, [])).toEqual([]);
  return answer;
}
const lead = (answer: Answer) => textOf(answer).split("\n")[0];

describe("who made the difference", () => {
  it("is named first, with what it has made up for and what all come to", async () => {
    // North 70 → 100, South 60 → 45, West 30 → 35.
    const answer = await between("april", "may");
    expect(lead(answer)).toBe(
      "North contributed most to the change in total Loans: up 30 (42.9%). That more than made up for South, down 15 (25%). In all it rose by 20 (12.5%), from 160 in April 2026 to 180 in May 2026.",
    );
    expect(textOf(answer, "ar")).toContain("أكبر تأثير على تغيير إجمالي Loans كان من North");
    // One sentence of it is not only the total, for whoever likes short answers.
    expect(answer.told[0]?.kind).toBe("answer");
  });

  it("is said in the same way when it is read aloud", async () => {
    const answer = await between("april", "may");
    const { text } = spokenSummary(answer, { locale: "en" });
    expect(text).toBe(
      "North contributed most to the change in total Loans, May 2026 compared with April 2026: up 30, or 42.9 percent. That more than made up for South, down 15, or 25 percent. In all it rose by 20, or 12.5 percent, to 180.",
    );
  });

  it("says that nothing has changed in all, although two went opposite ways", async () => {
    // North 40 → 70, South 90 → 60, West 30 → 30.
    expect(lead(await between("march", "april"))).toBe(
      "North contributed most to the change in total Loans: up 30 (75%). South went the other way: down 30 (33.3%). In all nothing has changed: 160 in April 2026.",
    );
  });

  it("begins with what was asked for, if that went against the total", async () => {
    const answer = await between("april", "may", {
      sort: [{ by: "loans", direction: "asc", of: "change" }],
    });
    expect(lead(answer)).toBe(
      "South fell most in total Loans: down 15 (25%). North rose most: up 30 (42.9%). In all it rose by 20 (12.5%), from 160 in April 2026 to 180 in May 2026.",
    );
  });

  it("counts a line that is new, and says what part of a change that only went one way it is", async () => {
    // North 100 → 120, South 45 → 50, West 35 → 35, and East is new with 65.
    expect(lead(await between("may", "june"))).toBe(
      "East contributed most to the change in total Loans: up 65. That is 72.2% of the whole rise. In all it rose by 90 (50%), from 180 in May 2026 to 270 in June 2026.",
    );
  });

  it("does not call an average a part of a whole", async () => {
    const fee = { measures: [{ as: "fee", op: "avg", field: "Fee" }] };
    const answer = await between("april", "may", fee, "average fee");
    expect(textOf(answer)).not.toMatch(/contributed|in all|made up for/i);
  });
});

describe("what somebody can ask next", () => {
  const texts = ({ followUps }: Answer) =>
    followUps.map(({ text }) => text.en.replace(/[\u2066-\u2069]/g, ""));

  it("leads into the line that made the difference, and has an answer", async () => {
    const answer = await between("april", "may");
    expect(texts(answer)[0]).toBe("What changed in North, by Shelf?");
    const next = answerIn(await talk.next(answer, answer.followUps[0]?.id ?? ""));
    // North had 70 novels in April, and 40 with 60 atlases in May.
    expect(next.result.kind === "summary" && next.result.groups).toHaveLength(2);
    // What was asked just now is not offered again.
    expect(texts(next)).not.toContain("What changed in North, by Shelf?");
  });
});

describe("with a target", () => {
  it("leads into what went against it, although the total went well", async () => {
    talk.startAnew();
    const said = await talk.send({
      datasetId: talk.datasetId,
      text: "My monthly loans target is 170.",
    });
    if (said.kind !== "focus_proposal") throw new Error(JSON.stringify(said));
    await talk.person.post(`/api/datasets/${talk.datasetId}/focus/confirm`, {
      ...{ conversationId: said.conversationId, proposalId: said.proposal.proposalId },
      items: said.proposal.items.map(({ id }) => id),
    });
    const answer = await between("april", "may");
    // North made the difference, and South is the one that fell.
    expect(lead(answer)).toMatch(/^North contributed most/);
    // Its loans were atlases in April and novels in May, so that no shelf has both. So the way there is offered, and not that question.
    expect(answer.followUps[0]?.text.en.replace(/[\u2066-\u2069]/g, "")).toBe(
      "How did South go, month by month?",
    );
    const next = answerIn(await talk.next(answer, answer.followUps[0]?.id ?? ""));
    expect(next.groupedBy).toEqual([{ field: "Day", bucket: "month" }]);
  });
});

describe("how many are over a limit", () => {
  const over = async (field: string, by: string, limit: string, text: string, at = talk) => {
    at.startAnew();
    vi.setSystemTime(Date.now() + 30_000);
    const asked = {
      ...{ kind: "summary", groupBy: [{ field: by }] },
      measures: [{ as: "records", op: "count" }],
      where: [{ field, op: "more_than", value: limit }],
    };
    return textOf(answerIn(await at.ask(text, plan(asked))));
  };
  it("is said beside how often that is so", async () => {
    const text = "How many records have more than 15 waiting days, by shelf?";
    // Novels have 3 of 8 with one more that has no value, and atlases 1 of 6.
    expect(await over("Waiting days", "Shelf", "15", text)).toContain(
      "Novel also has the highest rate: 37.5% of its 8 known values, against 16.7% for the others.",
    );
  });
  it("is silent about a rate that only a few values are behind", async () => {
    const text = "How many records have more than 15 waiting days, by branch?";
    const told = await over("Waiting days", "Branch", "15", text);
    // South has 2 of its 4.
    expect(told).not.toMatch(/rate|%/);
    expect(told).toContain("All together: 4 records.");
  });

  describe("where another line is first by its rate", () => {
    let repairs: typeof talk;
    /** `late` of them waited for more than ten days. */
    const jobs = (workshop: string, all: number, late: number) =>
      Array.from({ length: all }, (_, index) => [
        ...["2026-07-02", workshop, String(index < late ? 11 + index : 3)],
      ]);
    const start = (rows: string[][]) =>
      startTalk({
        ...{ title: "Repairs", columns: ["Day", "Workshop", "Waiting days"], rows },
        ...{ readings: { "Waiting days": "number" }, shared: ["Workshop"] },
      });
    afterEach(() => repairs.close());
    const text = "How many records have more than 10 waiting days, by workshop?";

    it("says both", async () => {
      repairs = await start([
        ...jobs("Mill", 20, 6),
        ...jobs("Forge", 8, 5),
        ...jobs("Yard", 3, 0),
      ]);
      const told = await over("Waiting days", "Workshop", "10", text, repairs);
      expect(told).toMatch(/Mill/);
      // 6 of the 23 others.
      expect(told).toContain(
        "By rate, Forge is first: 62.5% of its 8 known values, against 26.1% for the others.",
      );
    });
    it("is silent if that line has only a few", async () => {
      repairs = await start([
        ...jobs("Mill", 20, 6),
        ...jobs("Forge", 8, 2),
        ...jobs("Yard", 1, 1),
      ]);
      expect(await over("Waiting days", "Workshop", "10", text, repairs)).not.toMatch(/rate/);
    });
  });
});

describe("the arithmetic", () => {
  const figure = (value: string | null) => ({
    value,
    unit: null,
    ...(value === null && { reason: "no_values" as const }),
  });
  const line = (name: string, before: string | null, now: string | null) => ({
    name,
    figure: {
      ...{ previous: figure(before), current: figure(now) },
      ...{ change: figure("0"), changePercent: figure("0") },
    } satisfies Comparison,
  });
  it("names all that moved by the same", () => {
    const found = driversOf([line("a", "1", "3"), line("b", "5", "7"), line("c", "9", "8")]);
    expect(found?.most.map(({ name }) => name)).toEqual(["a", "b"]);
    expect(found?.against.map(({ name }) => name)).toEqual(["c"]);
  });
  it("is silent about one line, about nothing that moved, and about what nobody knows", () => {
    expect(driversOf([line("a", "1", "3")])).toBeNull();
    expect(driversOf([line("a", "1", "1"), line("b", null, null)])).toBeNull();
    const hidden: Comparison = {
      ...line("b", "1", "2").figure,
      current: { value: null, unit: null, reason: "withheld" },
    };
    expect(driversOf([line("a", "1", "3"), { name: "b", figure: hidden }])).toBeNull();
  });
});
