import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { unsupportedNumbers } from "./judge.js";
import { answerIn, plan, startTalk, textOf } from "./talk.js";

/* A conversation about how much there was at the end of each month. The months cannot be added up, and the accounts of one month can. */

const MONTHS = ["2026-01-31", "2026-02-28", "2026-03-31"];
const HELD = { Nile: [100, 150, 120], Delta: [40, 60, 90], Sinai: [10, 5, 30] };
let talk: Awaited<ReturnType<typeof startTalk>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-10T09:00:00Z") });
  talk = await startTalk({
    title: "Accounts",
    columns: ["Month end", "Account", "Balance (EGP)"],
    rows: MONTHS.flatMap((day, month) =>
      Object.entries(HELD).map(([name, held]) => [day, name, `${held[month]}.00`]),
    ),
  });
});
afterAll(async () => {
  await talk.close();
  vi.useRealTimers();
});
const total = { as: "total", op: "sum", field: "Balance (EGP)" };
const summary = (more: object = {}) => plan({ kind: "summary", measures: [total], ...more });
const march = { where: [{ field: "Month end", op: "equals", value: "2026-03" }] };
const wait = () => vi.setSystemTime(Date.now() + 60_000);

it("asks which month, and answers the one that is chosen", async () => {
  talk.startAnew();
  talk.tasks.length = 0;
  const asked = await talk.ask("إجمالي الأرصدة كام؟", summary());
  if (asked.kind !== "question") throw new Error(JSON.stringify(asked));
  expect(asked.question).toContain("في لحظة معيّنة");
  const [latest = ""] = asked.choices;
  expect(latest).toContain("2026-03");
  wait();
  // The model has a name in the place of the month, because it was not told the days of this table.
  const hidden = { where: [{ field: "Month end", op: "equals", value: "known-value-1" }] };
  const answer = answerIn(await talk.ask(latest, summary(hidden)));
  // 120 + 90 + 30.
  expect(textOf(answer, "ar")).toContain("240 جنيه");
  expect(textOf(answer, "ar")).toContain("مارس 2026");
  const told = talk.tasks.map((task) => {
    const { conversation, table } = task as Record<string, unknown>;
    return { conversation, table };
  });
  expect(JSON.stringify(told)).toContain("known-value-1");
  expect(JSON.stringify(told)).not.toMatch(/2026-0[123]/);
  expect(unsupportedNumbers(answer)).toEqual([]);
});

it("adds up the accounts of one month, and never the months", async () => {
  talk.startAnew();
  wait();
  const byAccount = { groupBy: [{ field: "Account" }], sort: [{ by: "total", direction: "desc" }] };
  const accounts = answerIn(
    await talk.ask(
      "The balance of each account in March 2026, highest first",
      summary({ ...march, ...byAccount }),
    ),
  );
  expect(textOf(accounts)).toMatch(/All together[^]*240 EGP/);
  talk.startAnew();
  wait();
  const months = answerIn(
    await talk.ask(
      "Balance month by month",
      summary({ groupBy: [{ field: "Month end", bucket: "month" }] }),
    ),
  );
  expect(textOf(months)).toMatch(/150 EGP[^]*240 EGP/);
  // 150 + 215 + 240 is what nobody ever had.
  expect(textOf(months)).not.toMatch(/All together|605/);
  expect(months.result.evidence.warnings).toEqual([]);
});

it("does not offer a total of all records", async () => {
  talk.startAnew();
  wait();
  const records = plan({ kind: "records", select: ["Account", "Month end", "Balance (EGP)"] });
  const { followUps } = answerIn(await talk.ask("Show the balances", records));
  expect(followUps.length).toBeGreaterThan(0);
  expect(followUps.map(({ text }) => text.en).join("\n")).not.toMatch(/total/i);
});
