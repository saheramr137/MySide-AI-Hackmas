import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AMOUNT,
  askTarget,
  byCategory,
  december,
  EXPENSES,
  mostFirst,
  setLimit,
  total,
  type Talk,
} from "./expenses.js";
import { answerIn, plan, startTalk, textOf, type Answer } from "./talk.js";

/* Texts that ask several things, that point back at an answer, or that compare what is new with what is not. */

let talk: Talk;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-02T09:00:00Z") });
  talk = await startTalk(EXPENSES);
});
afterEach(async () => {
  await talk.close();
  vi.useRealTimers();
});

const show = (answer: Answer) => {
  if (process.env.SHOW) console.log(textOf(answer), "\n--\n", textOf(answer, "ar"));
  return answer;
};
const inDecember = (said?: string) =>
  plan({
    kind: "summary",
    where: [december],
    groupBy: [byCategory(said)],
    measures: [total()],
    sort: mostFirst(),
  });
const onlyTotal = plan({ kind: "summary", where: [december], measures: [total()] });
const daysOf = ({ result }: Answer) =>
  result.evidence.filters.flatMap(({ field, from, to }) => (field === "Date" ? [from, to] : []));
const first = ({ result }: Answer) =>
  result.kind === "summary" ? [result.groups[0]?.by[0], result.groups[0]?.figures] : [];

describe("several questions at once", () => {
  const ASKED =
    "أنا صرفت كام في شهر ديسمبر 2026؟ وإيه أكتر حاجة صرفت عليها؟ وهل أنا عديت الميزانية اللي حددتها قبل كده؟";

  it("answers how much, what most of it was, and whether it is within the limit", async () => {
    await setLimit(talk);
    // First only the total, as on the public page. It is told once what is missing.
    const answer = show(answerIn(await talk.ask(ASKED, onlyTotal, inDecember("حاجة"))));
    const text = textOf(answer, "ar");
    expect(answer.language).toBe("ar");
    expect(text).toMatch(/^في ديسمبر 2026، إجمالي Amount كان 9,982\.10 جنيه\. أكبر جزء Home/);
    expect(text).toMatch(/Home بـ 7,800 جنيه، وده 78\.1% من الإجمالي/);
    expect(text).toMatch(
      /لسه فاضلك 2,017\.90 جنيه من الحد اللي حددته لـ ديسمبر 2026 \(12,000 جنيه\)/,
    );
  });

  it("says what stays open if the model finds no answer to a part of it", async () => {
    await setLimit(talk);
    const answer = show(answerIn(await talk.ask(ASKED, onlyTotal, onlyTotal)));
    expect(textOf(answer, "ar")).toContain("مالقيتش إجابة هنا لـ «إيه أكتر حاجة صرفت عليها»");
    expect(textOf(answer, "ar")).toContain("لسه فاضلك 2,017.90");
  });

  it("says that no limit is known, and invents none", async () => {
    const answer = answerIn(
      await talk.ask(
        "How much did I spend in December 2026, and am I within my budget?",
        onlyTotal,
      ),
    );
    expect(textOf(answer)).toContain("You have not told me a target or a limit for this");
  });

  it("plans the data first when a target is asked for beside it", async () => {
    await setLimit(talk);
    const TEXT = "مصاريفي حسب البند في ديسمبر 2026؟ وفاضلي كام من ميزانيتي؟";
    const both = {
      tool: "remember",
      input: {
        parts: [
          { said: "مصاريفي حسب البند في ديسمبر 2026", is: "question" },
          { said: "فاضلي كام من ميزانيتي", is: "ask_target" },
        ],
      },
    };
    const answer = answerIn(await talk.ask(TEXT, both, inDecember("البند")));
    expect(textOf(answer, "ar")).toContain("لسه فاضلك 2,017.90");
  });

  it("shows what the data can say to somebody who asks what to reduce, and asks nothing back", async () => {
    const answer = show(
      answerIn(
        await talk.ask(
          "Where did most of my money go in December, and which expenses should I focus on reducing?",
          {
            tool: "ask_question",
            input: {
              question: "Which expenses should you focus on reducing?",
              choices: ["Home", "Food", "Fun"],
            },
          },
          inDecember(""),
          inDecember("expenses"),
        ),
      ),
    );
    const text = textOf(answer);
    expect(text).toContain("7,800 EGP for Home, 78.1% of the total");
    expect(text).toContain("Higher than in November 2026: Fun (+680 EGP) and Food (+205.70 EGP)");
    expect(text).toContain("the data does not say what is fixed or necessary");
  });
});

describe("a question for the most of something without a name for it", () => {
  const byWhat = (said: string) =>
    plan({
      kind: "summary",
      where: [december],
      groupBy: [{ field: "Category", said, names: ["category"] }],
      measures: [total()],
      sort: mostFirst(),
    });

  it("takes the column that the model proposes, and says so", async () => {
    const answer = answerIn(
      await talk.ask("What thing did I spend the most on in December 2026?", byWhat("thing")),
    );
    expect(textOf(answer)).toContain("I took thing to mean Category.");
  });

  it("still asks if a word is said that no column is called", async () => {
    const asked = await talk.ask(
      "Which supplier cost the most in December 2026?",
      byWhat("supplier"),
      byWhat("supplier"),
    );
    expect(asked.kind).toBe("question");
  });

  it("still asks after a word that was only heard", async () => {
    const asked = await talk.send(
      {
        ...{
          datasetId: talk.datasetId,
          text: "What thing did I spend the most on in December 2026?",
        },
        heard: { unsure: ["thing"] },
      },
      byWhat("thing"),
    );
    expect(asked.kind).toBe("question");
  });
});

describe("pointing back", () => {
  const everything = plan({
    kind: "summary",
    groupBy: [byCategory("category")],
    measures: [total()],
    sort: mostFirst(),
  });
  const DECEMBER = ["2026-12-01", "2026-12-31"];

  it.each([
    ["What was the largest category of that amount?", DECEMBER],
    ["And which category was the largest that month?", DECEMBER],
    ["Which category is largest in those records?", DECEMBER],
    ["طب إيه أكبر category في الشهر ده؟", DECEMBER],
    ["أكبر category في نفس الفترة؟", DECEMBER],
  ])("keeps the days after a grouped answer: %s", async (text, days) => {
    await talk.ask("Show December 2026 by category", inDecember());
    expect(daysOf(answerIn(await talk.ask(text, everything)))).toEqual(days);
  });

  it.each(["What about the previous month?", "طب واللي قبله؟", "والشهر اللي قبله؟"])(
    "takes the month before the one on the page: %s",
    async (text) => {
      await talk.ask("Show December 2026 by category", inDecember());
      // A model that counts from today would take December again.
      const answer = answerIn(await talk.ask(text, inDecember()));
      expect(daysOf(answer)).toEqual(["2026-11-01", "2026-11-30"]);
      expect(first(answer)).toMatchObject(["Home", { total_amount: { value: "7920" } }]);
    },
  );

  it("takes the month that is named, and all of them if that is asked", async () => {
    await talk.ask("Show December 2026 by category", inDecember());
    const october = plan({
      kind: "summary",
      where: [{ field: "Date", op: "equals", value: "2026-10" }],
      groupBy: [byCategory("category")],
      measures: [total()],
    });
    const named = answerIn(await talk.ask("And by category in October 2026?", october));
    expect(daysOf(named)).toEqual(["2026-10-01", "2026-10-31"]);
    const all = show(answerIn(await talk.ask("And by category over all time?", everything)));
    expect(daysOf(all)).toEqual([]);
    expect(textOf(all)).toContain("This is about all dates now, and not only about October 2026.");
  });

  it("says so when a new question is about every day", async () => {
    await talk.ask("Show December 2026 by category", inDecember());
    const answer = answerIn(await talk.ask("Which category is the largest?", everything));
    expect(textOf(answer)).toContain("not only about December 2026");
  });

  it("keeps no condition of an answer in another question about something else", async () => {
    await talk.ask(
      "How much of December 2026 was paid by card, by category?",
      plan({
        kind: "summary",
        where: [
          december,
          { field: "Paid by card", op: "equals", value: "yes", said: "paid by card" },
        ],
        groupBy: [byCategory("category")],
        measures: [total()],
      }),
    );
    const same = answerIn(
      await talk.ask("And which category was the largest that month?", everything),
    );
    expect(same.result.evidence.filters.map(({ field }) => field)).toEqual(["Date"]);
  });

  it("never lets anybody else go on from it", async () => {
    await setLimit(talk);
    const TEXT = "هو أنا كنت محدد ميزانية كام لشهر ديسمبر؟";
    const goal = await talk.ask(TEXT, askTarget(TEXT));
    const other = talk.server.addPerson(talk.identity, "somebody-else", "personal");
    const { status } = await other.post("/api/datasets/query", {
      ...{ datasetId: talk.datasetId, text: "What was most of that amount?" },
      conversationId: goal.conversationId,
    });
    expect(status).toBe(404);
  });
});

describe("two months beside each other", () => {
  const compared = plan({
    kind: "summary",
    groupBy: [byCategory("category")],
    measures: [total()],
    compare: {
      field: "Date",
      current: { from: "2026-12", to: "2026-12" },
      previous: { from: "2026-11", to: "2026-11" },
    },
  });
  const ASKED =
    "Compare my December 2026 spending with November 2026. Show the absolute difference and percentage change for each category and the overall total.";

  it("says the same of what is new and what is gone in the words and in the table", async () => {
    const answer = show(answerIn(await talk.ask(ASKED, compared)));
    if (answer.result.kind !== "summary") throw new Error("no summary");
    const { groups } = answer.result;
    const lineOf = (name: string) => groups.find(({ by }) => by[0] === name)?.figures.total_amount;
    expect(lineOf("Clothes")).toMatchObject({
      current: { value: null, reason: "no_records" },
      change: { value: "-2150", unit: "EGP" },
      changePercent: { value: "-100", unit: "%" },
    });
    expect(lineOf("Fun")).toMatchObject({
      previous: { value: null, reason: "no_records" },
      change: { value: "680", unit: "EGP" },
      // Of nothing, nobody can say how much more it is in percent.
      changePercent: { value: null, reason: "no_records" },
    });
    const text = textOf(answer);
    expect(text).toMatch(/Clothes contributed most .*down 2,150 EGP \(100%\)/);
    expect(text).toMatch(/fell by 1,384\.30 EGP \(12\.2%\), from 11,366\.40 EGP/);
    expect(text).toContain(
      "New in December 2026, without any record in November 2026: Fun (680 EGP)",
    );
    expect(text).not.toMatch(/Fun[^.]*%/);
  });

  it("does not take a missing amount for zero", async () => {
    await talk.close();
    talk = await startTalk({
      ...EXPENSES,
      // Clothes are there in December, and nobody has written down what they cost.
      rows: [...EXPENSES.rows, ["2026-12-28", "Scarf", "Clothes", "", "yes"]],
    });
    const answer = show(answerIn(await talk.ask(ASKED, compared)));
    if (answer.result.kind !== "summary") throw new Error("no summary");
    const clothes = answer.result.groups.find(({ by }) => by[0] === "Clothes");
    expect(clothes?.figures.total_amount).toMatchObject({
      current: { value: null, reason: "no_values" },
      change: { value: null, reason: "no_values" },
      changePercent: { value: null, reason: "no_values" },
    });
    expect(textOf(answer)).toContain("How Clothes changed is not known");
    expect(textOf(answer)).not.toMatch(/Clothes[^.]*(?:down|2,150)/);
  });
});

describe("in the person's language", () => {
  it("says a month once", async () => {
    const answer = show(
      answerIn(
        await talk.ask(
          "صرفت كام في ديسمبر 2026؟",
          plan({
            kind: "summary",
            where: [december],
            groupBy: [{ field: "Date", bucket: "month", said: "ديسمبر 2026", names: ["شهر"] }],
            measures: [total()],
          }),
        ),
      ),
    );
    expect(textOf(answer, "ar").split("\n")[0]).toBe(
      "في ديسمبر 2026، إجمالي Amount كان 9,982.10 جنيه.",
    );
  });

  it("answers in the language that is wished for", async () => {
    const answer = answerIn(
      await talk.ask("صرفت كام في ديسمبر 2026؟ جاوبني بالإنجليزي", onlyTotal),
    );
    expect(answer.language).toBe("en");
  });

  it("gives an answer about a target in Arabic to an Arabic question, and in English to an English one", async () => {
    await setLimit(talk);
    const TEXT = "فاضلي كام من ميزانيتي؟";
    expect(await talk.ask(TEXT, askTarget(TEXT))).toMatchObject({ kind: "focus", language: "ar" });
    expect(await talk.ask(`How am I doing against my ${AMOUNT} limit?`)).toMatchObject({
      ...{ kind: "focus", about: "goal", language: "en" },
    });
  });
});
