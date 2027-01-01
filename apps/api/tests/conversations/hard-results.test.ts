import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { unsupportedNumbers } from "./judge.js";
import { dice } from "./retail.js";
import { answerIn, plan, startTalk, textOf, type Answer } from "./talk.js";

/*
 * Results that a sentence can easily get wrong: nothing at all, gaps, two currencies, amounts below zero and equal ranks, in many small
 * tables with other numbers each time. What is right is added up here, in whole piasters and without the engine.
 */

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T18:00:00Z") });
});
afterAll(() => {
  vi.useRealTimers();
});

/** The only reasons that the code may give are those of its own arithmetic and rules. */
const OWN_REASONS =
  /because (?:there is no value|no record|too few records|it would|the (?:amounts|currencies)|a value)|لأن (?:مفيش|وراهم|القسمة|العملات|المبالغ|كل قيمة)/g;
const CAUSES =
  /\b(?:because|due to|caused?|thanks to|as a result|result of|led to|leads to|driven|therefore|hence|why|reason|explain\w*|impact\w*|expect\w*|forecast\w*|predict\w*|likely|probably|should|recommend\w*|improv\w*|success\w*|problem\w*|worr\w*)\b|بسبب|نتيجة لـ|نتيجة ل|أدى|سبب|عشان|لأن|علشان|لذلك|متوقع|هتزيد|هتقل|لازم|ننصح|يفضل|الأفضل|نجاح|مشكلة/iu;
function checkWords(answer: Answer) {
  for (const language of ["en", "ar"] as const) {
    const names = /\u2068[^\u2069]*\u2069/g;
    const said = answer.told
      .map(({ text }) => text[language].replace(names, " "))
      .join("\n")
      .replace(OWN_REASONS, " ");
    expect(said).not.toMatch(CAUSES);
  }
}

const ROOMS = ["Amber", "Birch", "Coral", "Dune"];
type Kind = "ties" | "below zero" | "gaps" | "two currencies";
const shown = (piasters: number) =>
  `${piasters < 0 ? "-" : ""}${Math.floor(Math.abs(piasters) / 100)}.${String(Math.abs(piasters) % 100).padStart(2, "0")}`;
const digits = (piasters: number) =>
  shown(Math.abs(piasters))
    .replace(/\.00$/, "")
    .replace(/^\d+/, (whole) => whole.replace(/\B(?=(?:\d{3})+$)/g, ","));

/** A table of one kind. For equal ranks, the first two rooms get the same total in other parts. */
function tableFor(kind: Kind, seed: number) {
  const { whole, pick } = dice(seed);
  const rows = Array.from({ length: 24 }, (_, index) => ({
    day: `2026-0${(index % 6) + 1}-1${index % 10}`,
    room: ROOMS[index % 4] ?? "",
    amount: kind === "below zero" ? whole(-90_000, 70_000) : whole(100, 90_000),
    currency: kind === "two currencies" ? pick(["EGP", "USD"]) : "EGP",
    isGap: kind === "gaps" && index % 5 === 1,
  }));
  if (kind === "ties") {
    const own = (room: string) => rows.filter((row) => row.room === room);
    const top = 1_000_000 + seed;
    for (const room of ROOMS.slice(0, 2)) {
      const [first, ...others] = own(room);
      if (first) first.amount = top - others.reduce((sum, { amount }) => sum + amount, 0);
    }
  }
  const total = (some: typeof rows) =>
    some.reduce((sum, { amount, isGap }) => sum + (isGap ? 0 : amount), 0);
  const columns = ["Day", "Room", "Amount"];
  return {
    rows,
    total,
    byRoom: ROOMS.map((room) => ({ room, amount: total(rows.filter((row) => row.room === room)) })),
    table: {
      ...{ title: "Made up", columns },
      rows: rows.map(({ day, room, amount, currency, isGap }) => [
        ...[day, room, isGap ? "" : `${currency} ${shown(amount)}`],
      ]),
    },
  };
}
const amount = { as: "amount", op: "sum", field: "Amount" };
const ranked = plan({
  ...{ kind: "summary", groupBy: [{ field: "Room" }], measures: [amount] },
  sort: [{ by: "amount", direction: "desc" }],
});
const unranked = plan({ kind: "summary", groupBy: [{ field: "Room" }], measures: [amount] });
const all = plan({ kind: "summary", measures: [amount] });
const compared = plan({
  ...{ kind: "summary", measures: [amount] },
  compare: {
    field: "Day",
    current: { from: "2026-02", to: "2026-02" },
    previous: { from: "2026-01", to: "2026-01" },
  },
});
const never = plan({
  kind: "summary",
  measures: [amount],
  where: [{ field: "Day", op: "equals", value: "2019" }],
});

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
async function answersFor(kind: Kind, seed: number) {
  const made = tableFor(kind, seed);
  const talk = await startTalk(made.table);
  const days = made.rows.map(({ day }) => day);
  const say = async (text: string, call: ReturnType<typeof plan>) => {
    talk.startAnew();
    vi.setSystemTime(Date.now() + 60_000);
    const answer = answerIn(await talk.ask(text, call));
    expect(unsupportedNumbers(answer, days)).toEqual([]);
    checkWords(answer);
    return answer;
  };
  try {
    return {
      ...made,
      total: await say("How much is it?", all),
      ranking: await say(
        "How much for each room, highest first?",
        kind === "two currencies" ? unranked : ranked,
      ),
      change: await say("Compare February 2026 with January 2026", compared),
      nothing: await say("How much was it in 2019?", never),
      sum: made.total(made.rows),
    };
  } finally {
    await talk.close();
  }
}

describe.each(SEEDS)("table %i", (seed) => {
  it("with equal ranks makes neither of them the first", async () => {
    const { ranking, byRoom, total, sum } = await answersFor("ties", seed);
    const [amber, birch] = byRoom;
    expect(amber?.amount).toBe(birch?.amount);
    for (const said of [textOf(ranking), textOf(ranking, "ar")]) {
      expect(said).toContain(digits(amber?.amount ?? 0));
      expect(said).toMatch(/Amber[^]*Birch/);
      // Nobody is ahead of somebody with the same amount.
      expect(said).not.toMatch(/(?:Amber|Birch) is [^.]*above|(?:Amber|Birch) أعلى/);
    }
    expect(textOf(total)).toContain(`${digits(sum)} EGP`);
  });

  it("with amounts below zero has signs, and no share of a total", async () => {
    const { ranking, byRoom, total, sum, change } = await answersFor("below zero", seed);
    const best = byRoom.toSorted((one, other) => other.amount - one.amount)[0];
    const said = textOf(ranking);
    expect(said).toContain(best?.room);
    expect(textOf(total)).toMatch(
      new RegExp(`${sum < 0 ? "[-−]" : "(?<![-−])"}${digits(sum).replace(".", "\\.")} EGP`),
    );
    if (byRoom.some((one) => one.amount < 0)) {
      expect(said).not.toMatch(/of the total/);
      expect(textOf(ranking, "ar")).not.toMatch(/من الإجمالي/);
      expect(ranking.told.some(({ kind }) => kind === "exception")).toBe(true);
    }
    // A percentage of something below zero would turn the direction around.
    const january = change.result.kind === "summary" && change.result.groups[0]?.figures.amount;
    if (january && "previous" in january && Number(january.previous.value) <= 0) {
      expect(textOf(change)).not.toMatch(/%/);
    }
  });

  it("with gaps says how many records have no value, and counts none of them as zero", async () => {
    const { ranking, total, rows, sum } = await answersFor("gaps", seed);
    const missing = rows.filter(({ isGap }) => isGap).length;
    expect(missing).toBeGreaterThan(1);
    for (const answer of [ranking, total]) {
      expect(textOf(answer)).toContain(`${missing} records have no Amount`);
      expect(answer.result.evidence.warnings).toContainEqual({
        ...{ code: "missing_values", field: "Amount", count: missing },
      });
    }
    expect(textOf(total)).toContain(`${digits(sum)} EGP`);
  });

  it("with two currencies has a total for each, and none of both", async () => {
    const { ranking, total, rows } = await answersFor("two currencies", seed);
    const said = textOf(total);
    for (const code of ["EGP", "USD"]) {
      const own = rows.filter(({ currency }) => currency === code);
      expect(said).toContain(
        `${digits(own.reduce((sum, { amount: one }) => sum + one, 0))} ${code}`,
      );
    }
    const both = digits(rows.reduce((sum, { amount: one }) => sum + one, 0));
    for (const text of [said, textOf(ranking), textOf(ranking, "ar")]) {
      expect(text).not.toContain(both);
      expect(text).not.toMatch(/above|of the total|من الإجمالي|أعلى بنسبة/);
    }
  });

  it("without any fitting record says so, and gives no amount", async () => {
    for (const kind of ["ties", "gaps"] as const) {
      const { nothing } = await answersFor(kind, seed);
      expect(textOf(nothing)).toMatch(/no records/i);
      expect(textOf(nothing)).not.toMatch(/EGP|%/);
      expect(textOf(nothing, "ar")).not.toMatch(/جنيه|%/);
    }
  });
});
