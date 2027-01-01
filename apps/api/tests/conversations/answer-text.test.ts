import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { unsupportedNumbers } from "./judge.js";
import { answerIn, plan, startTalk, textOf, type Answer } from "./talk.js";

/*
 * What the product says about results that are easy to misread. The table is small enough to add up by hand, and the day is fixed, so that a
 * month can be unfinished.
 */

let talk: Awaited<ReturnType<typeof startTalk>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-10T09:00:00Z") });
  talk = await startTalk({
    title: "Sessions",
    columns: ["Day", "Room", "Coach", "Income (EGP)", "Result", "Guests", "Tip"],
    rows: [
      ["2026-01-10", "Blue", "Mona", "100.00", "EGP 50", "4", "EGP 5"],
      ["2026-01-20", "Green", "Karim", "50.00", "EGP -80", "2", "USD 3"],
      ["2026-02-05", "Blue", "Mona", "200.00", "EGP 20", "5", "EGP 1"],
      ["2026-03-15", "Red", "Karim", "250.00", "EGP -10", "", "EGP 2"],
      ["2026-04-01", "Green", "Mona", "300.00", "EGP 10", "7", "USD 4"],
      ["2026-06-02", "Red", "Karim", "90.00", "EGP 30", "1", "EGP 6"],
    ],
    readings: { Guests: "quantity" },
  });
});
afterAll(async () => {
  await talk.close();
  vi.useRealTimers();
});

const income = { as: "income", op: "sum", field: "Income (EGP)" };
const inRooms = { groupBy: [{ field: "Room" }], measures: [income] };
const highest = { sort: [{ by: "income", direction: "desc" }] };
async function say(text: string, input: object): Promise<Answer> {
  talk.startAnew();
  // Nobody can ask as fast as a test.
  vi.setSystemTime(Date.now() + 30_000);
  const answer = answerIn(await talk.ask(text, plan({ kind: "summary", ...input })));
  // Whatever is said, every number in it follows from what the page shows, or is the first or last day of the table.
  expect(unsupportedNumbers(answer, ["2026-01-10", "2026-06-02"])).toEqual([]);
  return answer;
}

describe("over time", () => {
  const months = { groupBy: [{ field: "Day", bucket: "month" }], measures: [income] };

  it("says how it went, and leaves out the month that is not over", async () => {
    const answer = await say("Income month by month", months);
    const text = textOf(answer);
    expect(text).toContain("from January 2026 to April 2026");
    expect(text).toMatch(/150 EGP.*300 EGP/);
    expect(text).toMatch(/100%/);
    expect(text).toMatch(/June 2026 is not over/i);
    // May has no records, and nobody should read the line as if it had none by chance.
    expect(answer.told.some(({ kind }) => kind === "exception")).toBe(true);
    // Nothing about why, and nothing about what comes next.
    expect(text).not.toMatch(/because of|due to|will|expect|should|recommend/i);
  });

  it("does not speak of a way for two months", async () => {
    const answer = await say("Income in January and February 2026 by month", {
      ...months,
      where: [{ field: "Day", op: "between", from: "2026-01-01", to: "2026-02-28" }],
    });
    expect(answer.told.filter(({ kind }) => kind === "trend")).toEqual([]);
    expect(textOf(answer)).toMatch(/200 EGP/);
  });
});

describe("a ranking", () => {
  it("compares the first two, says the whole, and names the lowest", async () => {
    const text = textOf(await say("Income by room, highest first", { ...inRooms, ...highest }));
    expect(text).toContain("highest total Income is 350 EGP for Green");
    expect(text).toContain("All together: 990 EGP.");
    // Red has 340 and Blue 300.
    expect(text).toContain("Green is 10 EGP (2.9%) above Red");
    expect(text).toContain("35.4% of the total");
  });

  it("does not make one of two equal lines the first", async () => {
    const text = textOf(
      await say("Income by room in February and March 2026, without the 5th of February", {
        ...{ ...inRooms, ...highest },
        measures: [{ as: "income", op: "count" }],
        where: [{ field: "Day", op: "between", from: "2026-02-01", to: "2026-03-31" }],
      }),
    );
    expect(text).toMatch(/1 for (?:all|both|each)|is the same|all 2/i);
    expect(text).not.toMatch(/above/);
  });

  it("says it once if all lines are equal, and counts two of them as both", async () => {
    const count = { measures: [{ as: "records", op: "count" }] };
    const coaches = await say("How many sessions has each coach?", {
      ...{ ...count, groupBy: [{ field: "Coach" }] },
      sort: [{ by: "records", direction: "desc" }],
    });
    expect(textOf(coaches)).toMatch(/the number of records is the same for both: 3/i);
    expect(textOf(coaches, "ar")).toMatch(/في الاتنين: 3/);
    const rooms = await say("How many sessions in each room?", {
      ...{ ...count, groupBy: [{ field: "Room" }] },
      sort: [{ by: "records", direction: "desc" }],
    });
    expect(textOf(rooms)).toMatch(/is the same for all 3: 2/);
  });

  it("subtracts the numbers that it says, so that everybody can check it", async () => {
    const text = textOf(
      await say("Average income for each coach, highest first", {
        groupBy: [{ field: "Coach" }],
        measures: [{ as: "income", op: "avg", field: "Income (EGP)" }],
        ...highest,
      }),
    );
    // Mona: 600 / 3. Karim: 390 / 3.
    expect(text).toContain("Mona is 70 EGP (53.8%) above Karim");
    // An average of all is not the sum of these.
    expect(text).not.toMatch(/All together/);
  });
});

describe("what could mislead", () => {
  it("amounts below zero stand out, and nothing is a share of them", async () => {
    const answer = await say("Result by room, highest first", {
      groupBy: [{ field: "Room" }],
      measures: [{ as: "income", op: "sum", field: "Result" }],
      ...highest,
    });
    // Blue 70, Red 20, Green -70.
    expect(textOf(answer)).toMatch(/Green/);
    expect(answer.told.some(({ kind }) => kind === "exception")).toBe(true);
    expect(textOf(answer)).not.toMatch(/of the total/);
  });

  it("several currencies are never added or ranked", async () => {
    const answer = await say("Tips by room", {
      groupBy: [{ field: "Room" }],
      measures: [{ as: "tips", op: "sum", field: "Tip" }],
    });
    expect(textOf(answer)).toMatch(/different currencies|can't be compared|cannot be compared/i);
    expect(textOf(answer)).not.toMatch(/above|All together|% of/);
    const total = textOf(
      await say("All tips", { measures: [{ as: "tips", op: "sum", field: "Tip" }] }),
    );
    // 5 + 1 + 2 + 6 pounds, and 3 + 4 dollars.
    expect(total).toMatch(/14 EGP/);
    expect(total).toMatch(/7 USD/);
    expect(total).not.toMatch(/21/);
  });

  it("missing values are said, and are no zero", async () => {
    const answer = await say("Guests by room", {
      groupBy: [{ field: "Room" }],
      measures: [{ as: "income", op: "sum", field: "Guests" }],
      ...highest,
    });
    expect(textOf(answer)).toContain("1 record has no Guests");
    // One record, and so one of it.
    expect(textOf(answer, "ar")).toMatch(/سجل واحد من غير Guests، ومش محسوب\./);
  });

  it("no record at all is said, with the days that there are", async () => {
    const answer = await say("Income in 2019", {
      measures: [income],
      where: [{ field: "Day", op: "equals", value: "2019" }],
    });
    expect(textOf(answer)).toMatch(/no records/i);
    expect(textOf(answer)).toMatch(/January 10, 2026|Jan 10, 2026|10 January 2026/);
    expect(textOf(answer)).not.toMatch(/\b0 EGP/);
  });
});

describe("two periods", () => {
  const compare = {
    field: "Day",
    current: { from: "2026-02-01", to: "2026-02-28" },
    previous: { from: "2026-01-01", to: "2026-01-31" },
  };

  it("are compared in amounts and in percent", async () => {
    const text = textOf(
      await say("Compare the income of February 2026 with January", {
        measures: [income],
        compare,
      }),
    );
    expect(text).toMatch(/200 EGP.*150 EGP.*up 50 EGP \(33\.3%\)/);
  });

  it("have no percentage where one of them has nothing", async () => {
    const text = textOf(
      await say("Compare the income of May 2026 with April 2026", {
        measures: [income],
        compare: {
          field: "Day",
          current: { from: "2026-05-01", to: "2026-05-31" },
          previous: { from: "2026-04-01", to: "2026-04-30" },
        },
      }),
    );
    expect(text).toMatch(/can't be compared/);
    expect(text).not.toMatch(/%/);
  });
});

it("a word that was found under another name is said, so that the person can object", async () => {
  const blue = { field: "Room", op: "equals", value: "الزرقا", said: "الزرقا", names: ["Blue"] };
  const { told } = await say("دخل الأوضة الزرقا كام؟", { where: [blue], measures: [income] });
  const understood = told.filter(({ kind }) => kind === "understood");
  expect(understood.map(({ text }) => text.ar.replace(/[\u2068\u2069]/g, ""))).toEqual([
    "فهمت إن الزرقا معناها Blue.",
  ]);
});

describe("a difference", () => {
  const average = { as: "average", op: "avg", field: "Paid (EGP)" };
  let thirds: Awaited<ReturnType<typeof startTalk>>;
  beforeAll(async () => {
    // On average 20.666… and 10.333…, which the page shows as 20.67 and 10.33.
    thirds = await startTalk({
      title: "Fees",
      columns: ["Month", "Desk", "Paid (EGP)"],
      rows: ["10.00", "10.00", "11.00", "20.00", "21.00", "21.00"].map((paid, index) => [
        index < 3 ? "2026-01-05" : "2026-02-05",
        index < 3 ? "North" : "South",
        paid,
      ]),
    });
  });
  afterAll(() => thirds.close());

  it("between two lines is that of the numbers that everybody sees", async () => {
    const answer = answerIn(
      await thirds.ask(
        "Average paid by desk, highest first",
        plan({
          ...{ kind: "summary", groupBy: [{ field: "Desk" }], measures: [average] },
          sort: [{ by: "average", direction: "desc" }],
        }),
      ),
    );
    expect(textOf(answer)).toMatch(/20\.67 EGP.*10\.33 EGP/);
    expect(textOf(answer)).toContain("South is 10.34 EGP (100.1%) above North");
  });

  it("between two periods is the one that the page has beside them", async () => {
    thirds.startAnew();
    const answer = answerIn(
      await thirds.ask(
        "Compare the average paid in February 2026 with January 2026",
        plan({
          ...{ kind: "summary", measures: [average] },
          compare: {
            field: "Month",
            current: { from: "2026-02-01", to: "2026-02-28" },
            previous: { from: "2026-01-01", to: "2026-01-31" },
          },
        }),
      ),
    );
    const figure = answer.result.kind === "summary" && answer.result.groups[0]?.figures.average;
    expect(figure && "change" in figure && figure.change.value).toMatch(/^10\.33/);
    expect(textOf(answer)).toContain("up 10.33 EGP (100%)");
  });
});

describe("the two languages", () => {
  it("say the same with the same numbers, and the answer knows which one was asked in", async () => {
    const english = await say("Income by room, highest first", { ...inRooms, ...highest });
    const rooms = [{ field: "Room", said: "لكل غرفة", names: ["room", "غرفة"] }];
    const arabic = await say("الدخل لكل غرفة، الأعلى الأول", {
      ...{ ...inRooms, ...highest, groupBy: rooms },
    });
    expect([english.language, arabic.language]).toEqual(["en", "ar"]);
    expect(arabic.told).toEqual(english.told);
    const numbers = (text: string) =>
      (text.replace(/\u2068[^\u2069]*\u2069/g, " ").match(/\d[\d,.]*\d|\d/g) ?? []).toSorted();
    for (const { text } of english.told) expect(numbers(text.ar)).toEqual(numbers(text.en));
    expect(textOf(arabic, "ar")).toMatch(/أعلى/);
  });

  it("answer Arabic in Latin letters in Arabic", async () => {
    const { language } = await say("3ayez el income le kol room, el a3la el awel", {
      ...{ ...inRooms, ...highest },
    });
    expect(language).toBe("ar");
  });
});
