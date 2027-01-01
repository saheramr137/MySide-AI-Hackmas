import { describe, expect, it } from "vitest";
import { profileFor } from "../../src/modules/datasets/engine.js";
import {
  personForModel,
  rememberInput,
  statementOf,
  type Part,
} from "../../src/modules/focus/for-model.js";
import { clinic, lab, studio } from "./tables.js";

/*
 * What a model may say about the person who speaks. It only understands: a column, an amount, a month or a word that the person has not said is never
 * proposed to them as theirs, and what is missing is told.
 */

const profile = profileFor(clinic);
const understood = (text: string, parts: Part[], of = profile, hasAnswer = false) =>
  statementOf(rememberInput().parse({ parts }).parts, of, text, { contents: [], hasAnswer });
const read = (text: string, ...parts: Part[]) => {
  const { statement } = understood(text, parts);
  return statement?.kind === "remember" ? statement.contents : statement;
};
const plain = (texts: readonly { en: string }[]) =>
  texts.map(({ en }) => en.replace(/[\u2066-\u2069]/g, ""));
const MINUTES = "Waited (min)";
const FEE = "Fee (USD)";

describe("what a model has understood", () => {
  it("becomes a rule of the person if every part of it was said", () => {
    const wish =
      "Please shout when people sit there for more than 15 minutes in December, per department";
    expect(
      read(wish, {
        ...{ said: wish, is: "watch_records", field: MINUTES, op: "more_than", amount: "15" },
        ...{ by: "Department", period: "2026-12" },
      }),
    ).toEqual([
      {
        ...{ kind: "flag", field: MINUTES, op: "more_than", value: "15", by: "Department" },
        ...{ every: "month", period: { kind: "fixed", from: "2026-12-01", to: "2026-12-31" } },
      },
    ]);
    expect(
      read("عايز الرسوم توصل 2000 في آخر شهر كامل", {
        ...{ said: "عايز الرسوم توصل 2000 في آخر شهر كامل", is: "target", field: FEE },
        ...{ amount: "2000", period: "latest_complete" },
      }),
    ).toMatchObject([
      { kind: "goal", target: "2000", every: "month", period: { kind: "latest_complete" } },
    ]);
    expect(
      read("The time on the bench is what we call Waited", {
        ...{ said: "The time on the bench is what we call Waited", is: "calls_field" },
        ...{ field: MINUTES, name: "time on the bench" },
      }),
    ).toEqual([{ kind: "meaning", field: MINUTES, means: "time on the bench" }]);
    expect(
      read("Nothing is missing for November any more", {
        ...{ said: "Nothing is missing for November any more", is: "complete", period: "2026-11" },
      }),
    ).toEqual([{ kind: "coverage", through: "2026-11-30", open: null }]);
  });

  it("is dropped where the person has not said it", () => {
    const rule = { is: "watch_records", field: MINUTES, op: "more_than" } as const;
    // Another limit than theirs.
    const waits = "Please shout at waits over 15 minutes";
    expect(read(waits, { ...rule, said: waits, amount: "20" })).toBeNull();
    // A month that they have not named: the rule goes with the latest one, and the card says so.
    expect(read(waits, { ...rule, said: waits, amount: "15", period: "2026-11" })).toMatchObject([
      { kind: "flag", period: { kind: "latest" } },
    ]);
    // The month of another year than the one that they have named: theirs counts.
    const fees = "For November 2025 the fees had better come to 900";
    expect(
      read(fees, { said: fees, is: "target", field: FEE, amount: "900", period: "2026-11" }),
    ).toEqual([
      {
        ...{ kind: "goal", measure: { op: "sum", field: FEE }, target: "900", every: "month" },
        ...{ isLimit: false, period: { kind: "fixed", from: "2025-11-01", to: "2025-11-30" } },
      },
    ]);
    // Words of its own for a column, a column that is not there, and words that nobody has said.
    const bench = "Waited is what I look at";
    expect(
      read(bench, { said: bench, is: "calls_field", field: MINUTES, name: "queue length" }),
    ).toBeNull();
    const salaries = "Shout at salaries over 15";
    expect(read(salaries, { ...rule, said: salaries, field: "Salary", amount: "15" })).toBeNull();
    expect(read("Good morning to you", { said: "they like charts", is: "charts" })).toBeNull();
    // That a month is complete is nothing that a model can know.
    expect(
      read("How was November?", { said: "How was November?", is: "complete", period: "2025-11" }),
    ).toBeNull();
  });

  it("can be a way to see the page, with an amount only if it was said", () => {
    const tried = (text: string) =>
      read(text, { said: text, is: "try_amount", view: "goal", amount: "1300" });
    expect(tried("and if it had to be 1,300?")).toEqual({
      ...{ kind: "view", view: "goal", whatIf: "1300" },
    });
    expect(tried("and if it were a bit more?")).toEqual({
      ...{ kind: "view", view: "goal", whatIf: null },
    });
  });

  it("cannot be anything else than these fields", () => {
    const said = "x";
    for (const wrong of [
      { said, is: "watch_records", field: MINUTES, op: "drop table", amount: "1" },
      { said, is: "open_view", view: "dashboard" },
      { said, is: "charts", html: "<script>" },
      { said, is: "delete_everything" },
      { is: "charts" },
    ]) {
      expect(rememberInput().safeParse({ parts: [wrong] }).success).toBe(false);
    }
  });
});

describe("a long text", () => {
  const TEXT =
    "I head the ward. Fees had better come to 2,000 in December 2026, department by department. Pictures help me, and please be brief.";
  const target: Part = {
    ...{ said: "Fees had better come to 2,000 in December 2026", is: "target", field: FEE },
    ...{ amount: "2000", every: "month", period: "2026-12" },
  };
  const division: Part = {
    ...{ said: "department by department", is: "divide_by", field: "Department" },
  };
  const charts: Part = { said: "Pictures help me", is: "charts" };
  const short: Part = { said: "please be brief", is: "short_answers" };
  const who: Part = { said: "I head the ward", is: "nothing" };

  it("is complete if every piece of it is in a part", () => {
    const { statement, left } = understood(TEXT, [who, target, division, charts, short]);
    expect(left).toEqual([]);
    expect(statement).toEqual({
      kind: "remember",
      contents: [
        {
          ...{ kind: "goal", measure: { op: "sum", field: FEE }, target: "2000", every: "month" },
          ...{ isLimit: false, period: { kind: "fixed", from: "2026-12-01", to: "2026-12-31" } },
        },
        { kind: "breakdown", field: "Department" },
        { kind: "look", prefer: "charts" },
        { kind: "answers", length: "short" },
      ],
      notes: [],
    });
  });

  it.each([
    ["a division", [who, target, charts, short], /department by department/],
    ["what they like", [who, target, division, short], /Pictures help me/],
    ["a target", [who, division, charts, short], /Fees had better come to 2,000/],
  ])("without %s says what is missing, in the person's words", (_, parts, words) => {
    const { statement, left } = understood(TEXT, parts);
    expect(left.join("|")).toMatch(words);
    expect(statement).toMatchObject({ kind: "remember", left });
  });

  it("is complete with what a second answer adds, and keeps the first", () => {
    const first = understood(TEXT, [who, target, division]);
    expect(first.left).toEqual(["Pictures help me", "be brief"]);
    const { statement, left } = understood(TEXT, [who, target, division, charts, short]);
    expect(left).toEqual([]);
    expect(statement).toMatchObject({ contents: [{ target: "2000" }, {}, {}, {}] });
  });

  it("does not pass over words that the model calls nothing, if they name an amount, a column or a liking", () => {
    for (const said of [
      "Fees had better come to 2,000 in December 2026, department by department",
      "department by department",
    ]) {
      const { left } = understood(TEXT, [{ said, is: "nothing" }, charts, short, who]);
      expect(left.some((words) => words.includes("department"))).toBe(true);
    }
    // Who somebody is, is nothing to remember.
    expect(understood("I head the ward", [who])).toEqual({ statement: null, left: [] });
  });

  it("can hold several rules and targets", () => {
    const text =
      "Shout when people sit there over 15 minutes, and also when fees go above 190. Fees had better come to 2,000.";
    const contents = read(
      text,
      {
        ...{ said: "Shout when people sit there over 15 minutes", is: "watch_records" },
        ...{ field: MINUTES, op: "more_than", amount: "15" },
      },
      {
        ...{ said: "when fees go above 190", is: "watch_records", field: FEE },
        ...{ op: "more_than", amount: "190" },
      },
      { said: "Fees had better come to 2,000", is: "target", field: FEE, amount: "2000" },
    );
    expect(contents).toMatchObject([
      { kind: "flag", field: MINUTES, value: "15" },
      { kind: "flag", field: FEE, value: "190" },
      { kind: "goal", target: "2000" },
    ]);
  });

  it("is looked through even where the model has quoted all of it for one thing", () => {
    const text =
      "Shout when people sit there over 15 minutes, department by department, in a table, and I want 2,000";
    const { statement, left } = understood(text, [
      {
        ...{ said: text, is: "watch_records", field: MINUTES, op: "more_than", amount: "15" },
      },
    ]);
    // The division was in the words, so it belongs to the rule. The rest is in no part.
    expect(statement).toMatchObject({ contents: [{ kind: "flag", by: "Department" }] });
    expect(left).toEqual(["in a table", "I want 2,000"]);
    // Only the word, where the same phrase also says what was understood.
    const short = "Shout when people sit there over 15 minutes in a table";
    const rule = { is: "watch_records", field: MINUTES, op: "more_than", amount: "15" } as const;
    expect(understood(short, [{ ...rule, said: short }]).left).toEqual(["table"]);
  });

  it("is not turned around where somebody says what they do not want", () => {
    for (const [text, parts, prefer] of [
      [
        "No charts please, tables",
        [
          ["No charts please", "charts"],
          ["tables", "tables"],
        ],
        "tables",
      ],
      [
        "No charts please, tables",
        [
          ["tables", "tables"],
          ["charts", "charts"],
        ],
        "tables",
      ],
      ["Pictures, not tables, for everybody", [["tables", "tables"]], "charts"],
      ["Graphs are easier for me than tables", [["tables", "tables"]], "charts"],
      ["من غير جداول لو سمحت", [["جداول", "tables"]], "charts"],
      ["Not only charts, for a start", [["charts", "charts"]], "charts"],
    ] as const) {
      const { statement } = understood(
        text,
        parts.map(([said, is]) => ({ said, is })),
      );
      expect([text, statement]).toMatchObject([text, { contents: [{ kind: "look", prefer }] }]);
      expect(statement?.kind === "remember" && statement.notes).toEqual([]);
    }
  });

  it("in Arabic is looked through as well", () => {
    const text = "عايز رسوم بيانية وإجابات مختصرة";
    const { statement, left } = understood(text, [
      { said: "وإجابات مختصرة", is: "short_answers" },
      { said: "x عايز رسوم بيانية", is: "charts" },
    ]);
    expect(statement).toMatchObject({ contents: [{ kind: "answers" }] });
    expect(left.join()).toMatch(/رسوم بيانية/);
  });

  it("is not told about words that only name what is there already, or how much to say", () => {
    const text =
      "Could you look after our fees? They had better come to 2,000. One or two sentences are enough.";
    const { statement, left } = understood(text, [
      { said: "Could you look after our fees?", is: "nothing" },
      { said: "They had better come to 2,000", is: "target", field: FEE, amount: "2000" },
      { said: "One or two sentences are enough", is: "short_answers" },
    ]);
    expect(left).toEqual([]);
    expect(statement).toMatchObject({ contents: [{ kind: "goal" }, { kind: "answers" }] });
    expect(statement).not.toHaveProperty("left");
  });

  it("can say one rule in two sentences", () => {
    const first = "My patience ends at 15 minutes for each visit.";
    const second =
      "Whatever goes over it in December 2026 should stand out, department by department";
    const limit = { said: first, field: MINUTES, amount: "15" } as const;
    const flag = {
      ...{ kind: "flag", field: MINUTES, op: "more_than", value: "15", by: "Department" },
      ...{ every: "month", period: { kind: "fixed", from: "2026-12-01", to: "2026-12-31" } },
    };
    for (const parts of [
      // What lies above an amount is single records, whatever the model calls it.
      [
        { ...limit, is: "limit", op: "more_than" },
        { said: second, is: "watch_records" },
      ],
      [
        { said: second, is: "watch_records", by: "Department", period: "2026-12" },
        { ...limit, is: "watch_records", op: "more_than" },
      ],
    ] as const) {
      const { statement, left } = understood(`${first} ${second}.`, [...parts]);
      expect(left).toEqual([]);
      expect(statement).toMatchObject({ contents: [flag] });
      expect(statement?.kind === "remember" && plain(statement.notes).join()).not.toMatch(/two/);
    }
    // A month has no "more than" to stay below, and keeps its limit.
    const month = "The fees should not go over 2,000 in any month";
    expect(
      read(month, { said: month, is: "limit", field: FEE, op: "at_most", amount: "2000" }),
    ).toMatchObject([{ kind: "goal", isLimit: true }]);
  });

  it("is not missing if it was said once as a whole and then piece by piece", () => {
    const of = profileFor(studio);
    const text = "What we keep counts for me more than what comes in.";
    const { statement, left } = understood(
      text,
      [
        { said: text, is: "matters" },
        { said: "What we keep", is: "matters", field: "Profit (EGP)" },
        { said: "what comes in", is: "matters_less", field: "Income (EGP)" },
      ],
      of,
    );
    expect(left).toEqual([]);
    expect(statement).toMatchObject({
      contents: [
        { kind: "metrics", measures: [{ field: "Profit (EGP)" }, { field: "Income (EGP)" }] },
      ],
    });
  });

  it("is told without the word that joined it to what was said before", () => {
    const text = "Pictures help me, and one or two sentences are enough for everybody";
    const { left } = understood(text, [{ said: "Pictures help me", is: "charts" }]);
    expect(left).toEqual(["one or two sentences are enough for everybody"]);
  });

  it("says what was not understood once, in the longer words", () => {
    const text = "Pictures help me. Whatever goes over it should stand out, for everybody.";
    const { left } = understood(text, [
      { said: "Pictures help me", is: "charts" },
      { said: "Whatever goes over it", is: "watch_records" },
      { said: "Whatever goes over it should stand out, for everybody", is: "watch_records" },
    ]);
    expect(left).toEqual(["Whatever goes over it should stand out, for everybody"]);
  });

  it("does not mix up the amounts of two wishes", () => {
    const text =
      "Shout when people sit there over 15 minutes. Fees had better come to 2,000 this month.";
    const { statement, left } = understood(text, [
      {
        ...{ said: "Shout when people sit there over 15 minutes", is: "watch_records" },
        ...{ field: MINUTES, op: "more_than", amount: "2000" },
      },
      {
        ...{ said: "Fees had better come to 2,000 this month", is: "target", field: FEE },
        ...{ amount: "15" },
      },
    ]);
    expect(statement).toBeNull();
    expect(left).toHaveLength(2);
    // An amount that stands in other words of the same text is found there.
    expect(
      read(
        text,
        { said: "Fees had better come", is: "target", field: FEE, amount: "2000" },
        { said: "over 15 minutes", is: "nothing" },
      ),
    ).toMatchObject([{ kind: "goal", target: "2000" }]);
  });

  it("read again in better words is no second wish", () => {
    const text = "Shout when people sit there over 15 minutes, department by department";
    const rule = { is: "watch_records", field: MINUTES, op: "more_than", amount: "15" } as const;
    const { statement } = understood(text, [
      { ...rule, said: "Shout when people sit there over 15 minutes" },
      { ...rule, said: text, by: "Department" },
    ]);
    expect(statement).toMatchObject({ contents: [{ kind: "flag", by: "Department" }] });
    // Only that the column was a guess, and nothing about two ways.
    expect(statement?.kind === "remember" && plain(statement.notes)).toEqual([
      "I understood Waited (min) here, although you have not named it.",
    ]);
  });

  it("leaves to the rules what they have read, also if the model quotes more words", () => {
    const text = "Please flag waits over 15 minutes, by department. Pictures help me.";
    const rule = "Please flag waits over 15 minutes, by department";
    const { statement, left } = understood(text, [
      // Without the column and the amount, this alone would be of no use.
      { said: rule, is: "watch_records", op: "more_than" },
      { said: "Pictures help me", is: "charts" },
    ]);
    expect(left).toEqual([]);
    expect(statement).toMatchObject({
      contents: [{ kind: "flag", value: "15", by: "Department" }, { kind: "look" }],
    });
    expect(statement).not.toHaveProperty("left");
  });

  it("keeps what the rules have read beside what the model adds", () => {
    const of = profileFor(studio);
    const { statement } = understood(
      "I care about Profit. What comes in counts as well, honestly.",
      [{ said: "What comes in counts as well", is: "matters", field: "Income (EGP)" }],
      of,
    );
    expect(statement).toMatchObject({
      contents: [
        { kind: "metrics", measures: [{ field: "Profit (EGP)" }, { field: "Income (EGP)" }] },
      ],
    });
  });

  it("with several questions about themselves answers one, and says which ones wait", () => {
    const { statement } = understood("Where am I with it, and what else is up, and who am I?", [
      { said: "Where am I with it", is: "ask_target" },
      { said: "what else is up", is: "ask_attention" },
      { said: "who am I", is: "ask_memory" },
    ]);
    expect(statement).toEqual({
      ...{ kind: "show", what: "goal", left: ["what else is up", "who am I"] },
    });
  });

  it("adds nothing that was concluded from a target", () => {
    const said = "Fees had better come to 2,000";
    const contents = read(
      said,
      { said, is: "target", field: FEE, amount: "2000" },
      { said, is: "matters", field: FEE },
    );
    expect(contents).toMatchObject([{ kind: "goal" }]);
  });

  it("tells a question and a command apart from what is to be remembered", () => {
    const { statement, left } = understood("Pictures help me. Who waited longest in November?", [
      charts,
      { said: "Who waited longest in November?", is: "question" },
    ]);
    // Understood, so the model is not asked again, and told, because nothing was made of it.
    expect(left).toEqual([]);
    expect(statement).toMatchObject({
      contents: [{ kind: "look" }],
      left: ["Who waited longest in November?"],
    });
  });
});

describe("a target", () => {
  const notesOf = (text: string, part: Omit<Part, "said" | "is">) => {
    const { statement } = understood(text, [{ said: text, is: "target", ...part }]);
    return statement?.kind === "remember" ? plain(statement.notes) : null;
  };

  it("for a column that nobody has named says which one was taken", () => {
    expect(notesOf("It had better come to 2,000", { field: FEE, amount: "2000" })).toEqual([
      "I understood Fee here, although you have not named it.",
    ]);
  });

  it("is not taken for another column than the one in the words", () => {
    expect(notesOf("Waited had better come to 20", { field: FEE, amount: "20" })).toBeNull();
  });

  it("in another currency says that nothing is converted", () => {
    const notes = notesOf("Fees had better come to 2,000 EUR", { field: FEE, amount: "2000" });
    expect(notes?.join()).toMatch(/is in USD, and I can't convert EUR/);
  });

  it("for a quarter does not pass over the month that was said with it", () => {
    const text = "Every quarter the fees had better come to 2,000, as in November 2026";
    const part = { field: FEE, amount: "2000", every: "quarter", period: "2026-11" } as const;
    expect(notesOf(text, part)?.join()).toMatch(/is about one quarter, so it goes with the latest/);
  });

  it("has the period of its own words, and takes no other word for a month", () => {
    const text = "Fees had better come to 2,000 in December 2026, unlike November 2026";
    const said = "Fees had better come to 2,000 in December 2026";
    const target = { said, is: "target", field: FEE, amount: "2000" } as const;
    for (const period of ["2026-11", undefined])
      expect(read(text, { ...target, ...(period && { period }) })).toMatchObject([
        { period: { from: "2026-12-01" } },
      ]);
    const may = "Fees may have to come to 2,000";
    expect(read(may, { said: may, is: "target", field: FEE, amount: "2000" })).toEqual([
      {
        ...{ kind: "goal", measure: { op: "sum", field: FEE }, target: "2000", every: "month" },
        isLimit: false,
      },
    ]);
  });
});

describe("a word for a column", () => {
  it("that is not its name is the model's reading, and is told", () => {
    const text = "The takings count for me, honestly speaking";
    const { statement } = understood(text, [{ said: "The takings", is: "matters", field: FEE }]);
    expect(statement).toMatchObject({ kind: "remember" });
    expect(statement?.kind === "remember" && plain(statement.notes)).toEqual([
      "I took “The takings” for Fee.",
    ]);
  });

  it("that is in the names of two columns is told with both of them", () => {
    const of = profileFor(lab);
    const { statement } = understood(
      "الوزن مهم ليا، weight",
      [{ said: "weight", is: "matters", field: "Net weight" }],
      of,
    );
    expect(statement?.kind === "remember" && plain(statement.notes)).toEqual([
      "I took “weight” for Net weight. It could also be Gross weight, which you can choose under Edit.",
    ]);
  });

  it("that something else matters more than is not passed over, in any language", () => {
    const of = profileFor(studio);
    for (const [text, other] of [
      ["الربح أهم عندي من المبيعات", "المبيعات"],
      ["What we keep is more important to me than what comes in", "what comes in"],
    ] as const) {
      const first = { said: text, is: "matters", field: "Profit (EGP)" } as const;
      expect(understood(text, [first], of).left).toEqual([other]);
      const second = { said: other, is: "matters_less", field: "Income (EGP)" } as const;
      const { statement, left } = understood(text, [first, second], of);
      expect(left).toEqual([]);
      expect(statement).toMatchObject({
        contents: [{ measures: [{ field: "Profit (EGP)" }, { field: "Income (EGP)" }] }],
      });
    }
    // What matters less is an amount as well. A model can take "sales" for a column that only has the word in its name.
    const text = "الربح أهم عندي من المبيعات";
    const wrong = understood(
      text,
      [
        { said: text, is: "matters", field: "Profit (EGP)" },
        { said: text, is: "matters_less", field: "Room" },
      ],
      of,
    );
    expect(wrong.left).toEqual(["المبيعات"]);
    expect(wrong.statement).toMatchObject({ contents: [{ kind: "metrics" }], left: ["المبيعات"] });
    // Nothing is compared here.
    const plainly = "الربح أهم حاجة عندي";
    const only = { said: plainly, is: "matters", field: "Profit (EGP)" } as const;
    expect(understood(plainly, [only], of).left).toEqual([]);
  });

  it("that stands in the words is found, if the model does not say which column it is", () => {
    const of = profileFor(studio);
    const both = {
      kind: "metrics",
      measures: [{ field: "Profit (EGP)" }, { field: "Income (EGP)" }],
    };
    for (const [text, first, second] of [
      ["الأول Profit before Income", "Profit before Income", "Profit before Income"],
      ["أول حاجة Profit، وبعدها Income", "أول حاجة Profit", "وبعدها Income"],
    ] as const) {
      const { statement, left } = understood(
        text,
        [
          { said: first, is: "matters" },
          { said: second, is: "matters_less" },
        ],
        of,
      );
      expect([text, left]).toEqual([text, []]);
      expect(statement).toMatchObject({ contents: [both] });
    }
  });

  it("that is no amount says by what they look at things", () => {
    const text = "It is the department that counts, as far as I can see";
    expect(read(text, { said: text, is: "matters", field: "Department" })).toEqual([
      { kind: "breakdown", field: "Department" },
    ]);
  });

  it("that is the name of another column is not taken", () => {
    const of = profileFor(studio);
    const { statement, left } = understood(
      "المهم عندي Income",
      [{ said: "Income", is: "matters", field: "Profit (EGP)" }],
      of,
    );
    expect(statement).toBeNull();
    expect(left).toEqual(["Income"]);
  });
});

describe("forgetting", () => {
  it("is offered only if the person has asked for it", () => {
    for (const text of ["Pictures help me, nice and clear", "عايز رسومات واضحة"]) {
      const { statement, left } = understood(text, [{ said: text, is: "forget", forget: "look" }]);
      expect(statement).toBeNull();
      expect(left).toEqual([text]);
    }
    expect(
      read("انسى الهدف بتاعي", { said: "انسى الهدف بتاعي", is: "forget", forget: "goal" }),
    ).toEqual({ kind: "forget", what: ["goal"] });
  });

  it("is never of everything where nobody has said so", () => {
    for (const [text, isAll] of [
      ["I no longer need that", false],
      ["بلاش ده", false],
      ["I no longer need any of it, everything can go", true],
      ["انسى كل حاجة", true],
    ] as const) {
      const { statement } = understood(text, [{ said: text, is: "forget", forget: "all" }]);
      expect([text, statement]).toEqual([text, isAll ? { kind: "forget", what: ["all"] } : null]);
    }
  });

  it("is settled first, and says what waits", () => {
    const text = "I no longer need that target. Pictures help me.";
    const { statement } = understood(text, [
      { said: "I no longer need that target", is: "forget", forget: "goal" },
      { said: "Pictures help me", is: "charts" },
    ]);
    expect(statement).toEqual({ kind: "forget", what: ["goal"], left: ["Pictures help me"] });
  });
});

it("tells the model what they call a column, and no amount, limit or month", () => {
  const person = personForModel(
    [
      { kind: "metrics", measures: [{ op: "sum", field: FEE }] },
      { kind: "meaning", field: MINUTES, means: "bench time" },
      {
        ...{ kind: "flag", field: MINUTES, op: "more_than", value: "4321", by: "Nurse" },
        ...{ every: "month", period: { kind: "fixed", from: "2026-11-01", to: "2026-11-30" } },
      },
    ],
    profile,
  );
  expect(person).toEqual({
    person: { matters: [FEE], calls: [{ field: MINUTES, means: "bench time" }] },
  });
  // Nothing about a column of another table.
  expect(
    personForModel([{ kind: "meaning", field: MINUTES, means: "x" }], profileFor(lab)),
  ).toEqual({});
});
