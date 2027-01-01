import { describe, expect, it } from "vitest";
import type { FieldClass } from "../../src/modules/datasets/access.js";
import type { Dataset } from "../../src/modules/datasets/dataset.js";
import type { Access } from "../../src/modules/datasets/engine.js";
import type { QueryContext } from "../../src/modules/datasets/query-agent.js";
import { askWith } from "./asking.js";
import { campaigns, listings, open } from "./examples.js";

/*
 * A plan may hold only what the person said. Each test gives a question and a plan that a model could propose for it. The model hears
 * once what is missing, and if it says the same again, the person is asked.
 */

const spend = { as: "spend", op: "sum", field: "Spend (EGP)" };
const shared: Record<string, FieldClass> = { Channel: "public", Campaign: "public" };
const all = open(campaigns, shared);
/** What the channel is called in these questions. A model has to say that for every division. */
const CHANNEL = /channels?|(?:ال)?قنا(?:ة|تين)|قنوات|montageen/i;
const withReason = (text: string, plan: object) => {
  const [said] = CHANNEL.exec(text) ?? [];
  return said !== undefined && "groupBy" in plan
    ? { ...plan, groupBy: [{ field: "Channel", said, names: ["channel", said] }] }
    : plan;
};
const ask = (text: string, plans: object | readonly object[], more: Partial<QueryContext> = {}) =>
  askWith(
    text,
    [plans].flat().map((plan: object) => withReason(text, plan)),
    { access: all, ...more },
  );

const summary = (more: object = {}) => ({ kind: "summary", measures: [spend], ...more });
const only = (field: string, value: unknown, more: object = {}) =>
  summary({ where: [{ field, op: "equals", value, ...more }] });
const month = (value: string) => only("Started", value);
const ranked = (more: object = {}) =>
  summary({
    groupBy: [{ field: "Channel" }],
    sort: [{ by: "spend", direction: "desc" }],
    ...more,
  });
const planIn = ({ answer }: Awaited<ReturnType<typeof ask>>) => {
  if (answer.kind !== "answer") throw new Error(`no answer: ${JSON.stringify(answer)}`);
  return answer.plan;
};

describe("a value that nobody has named", () => {
  it("is not taken, and the person is asked if the model insists", async () => {
    const insisted = await ask("How much did we spend?", only("Channel", "Search"));
    expect(insisted.told).toEqual(["value_not_stated"]);
    expect(insisted.answer).toMatchObject({ kind: "question" });
    expect(JSON.stringify(insisted.answer)).toContain("Search");
    const corrected = await ask("How much did we spend?", [only("Channel", "Search"), summary()]);
    expect(planIn(corrected).where).toEqual([]);
  });

  it.each([
    ["How much did Search cost?", "Search"],
    ["How much did the searches cost?", "Search"],
    ["what about print", "Print"],
    ["How much was Spring A?", "Spring A"],
  ])("is taken from the person's words: %s", async (text, value) => {
    const field = value === "Spring A" ? "Campaign" : "Channel";
    expect(await ask(text, only(field, value))).toMatchObject({ told: [], calls: 1 });
  });

  it("can be said in another language, with the person's own words as the reason", async () => {
    const text = "صرفنا كام على البحث؟";
    const quoted = await ask(text, only("Channel", "Search", { said: "البحث" }));
    expect(quoted).toMatchObject({ told: [], calls: 1 });
    // Without a reason the model has to look again. Only it can read both languages.
    const confirmed = await ask(text, only("Channel", "Search"));
    expect(confirmed).toMatchObject({ told: ["value_not_stated"], calls: 2 });
    expect(planIn(confirmed).where).toHaveLength(1);
  });

  it.each([
    ["words that are not there", "How much did we spend?", "on search"],
    ["the name of the column", "How much did we spend for each channel?", "channel"],
    ["the name of another value", "How much did Print cost?", "Print"],
  ])("is not proved by %s", async (_, text, said) => {
    const { told } = await ask(text, only("Channel", "Search", { said }));
    expect(told).toEqual(["value_not_stated"]);
  });

  it("counts as said if the person has agreed to it", async () => {
    const earlier = [
      { from: "person" as const, text: "How much did it cost?" },
      { from: "you" as const, text: "Do you mean Search?" },
    ];
    expect(await ask("yes", only("Channel", "Search"), { earlier })).toMatchObject({ told: [] });
    // Yes is no answer to a question that offers two things.
    const several = [earlier[0]!, { from: "you" as const, text: "Search or Print?" }];
    const { told } = await ask("yes", only("Channel", "Search"), { earlier: several });
    expect(told).toEqual(["value_not_stated"]);
  });
});

describe("a period that nobody has named", () => {
  it.each([
    ["How much did we spend?", "2026-01"],
    ["How much did we spend in February?", "2026-01"],
    ["How much did we spend in February 2026?", "2025-02"],
    ["صرفنا كام في فبراير؟", "2026-01"],
    ["sarafna kam fe february?", "2026-01"],
  ])("is not taken: %s with %s", async (text, value) => {
    const { told, answer } = await ask(text, month(value));
    expect(told).toEqual(["period_not_stated"]);
    expect(answer.kind).toBe("question");
  });

  it.each([
    ["How much did we spend in February?", "2026-02"],
    ["How much did we spend in 2026?", "2026"],
    ["صرفنا كام في شهر يناير ٢٠٢٦؟", "2026-01"],
    ["sarafna kam fe january?", "2026-01"],
    ["How much did we spend last month?", "2026-02"],
    ["What did we spend on 20/01/2026?", "2026-01-20"],
  ])("is taken from the person's words: %s", async (text, value) => {
    expect(await ask(text, month(value))).toMatchObject({ told: [], calls: 1 });
  });

  it("can stand beside the one of the answer before", async () => {
    const shown = planIn(await ask("Spend in February 2026", month("2026-02")));
    const next = await ask("and the month before?", month("2026-01"), { previousPlan: shown });
    expect(next).toMatchObject({ told: [], calls: 1 });
    const other = await ask("only Search", [
      summary({
        where: [
          { field: "Started", op: "equals", value: "2025-06" },
          { field: "Channel", op: "equals", value: "Search" },
        ],
      }),
    ]);
    expect(other.told).toEqual(["period_not_stated"]);
  });
});

describe("the other period of a comparison", () => {
  const february = { from: "2026-02-01", to: "2026-02-28" };
  const january = { from: "2026-01-01", to: "2026-01-31" };
  const compared = (more: object = {}) =>
    ranked({
      compare: { field: "Started", current: february, previous: january },
      sort: [{ by: "spend", direction: "desc", of: "change" }],
      ...more,
    });
  const IN_FEBRUARY = { field: "Started", op: "between", ...february };

  it.each([
    "Compare what we spent by channel in February 2026, and rank the channels from highest to lowest",
    "What did we spend in February, for each channel? Compare them",
    "قارن صرفنا كام لكل قناة في فبراير ٢٠٢٦، من الأعلى للأقل",
    "قارن الصرف لكل قناة في فبراير ٢٠٢٦ من الأكبر للأصغر",
    "2arenly el sarf le kol channel fe february 2026",
  ])("is left out if the person compares something else: %s", async (text) => {
    const found = await ask(text, compared());
    expect(found).toMatchObject({ told: [], calls: 1 });
    const plan = planIn(found);
    expect(plan).not.toHaveProperty("compare");
    expect(plan).toMatchObject({
      where: [IN_FEBRUARY],
      sort: [{ measure: "spend", direction: "desc" }],
    });
    // The same answer as without a comparison.
    const plain = await ask(text, ranked({ where: [IN_FEBRUARY] }));
    expect(found.answer).toEqual(plain.answer);
  });

  it("is no matter of a limit, which also says than", async () => {
    const limit = { field: "Spend (EGP)", op: "more_than", value: 100 };
    const text = "Compare the spend by channel for campaigns of more than 100 EGP in February 2026";
    const found = await ask(text, compared({ where: [limit] }));
    expect(found).toMatchObject({ told: [], calls: 1 });
    expect(planIn(found).where).toEqual([limit, IN_FEBRUARY]);
  });

  it.each([
    ["it is named", "Compare February with January 2026 by channel"],
    ["it is the one before", "Compare February by channel with the month before"],
    ["it is another one of last year", "قارن فبراير بيناير ٢٠٢٦ لكل قناة"],
  ])("stays if %s: %s", async (_, text) => {
    const found = await ask(text, compared());
    expect(found).toMatchObject({ told: [], calls: 1 });
    expect(planIn(found)).toMatchObject({ compare: { current: february, previous: january } });
  });

  it.each([
    ["of a change", "How did the spend by channel change in February 2026?"],
    ["of a change", "اتغير الصرف لكل قناة ازاي في فبراير ٢٠٢٦؟"],
    ["of a change", "الصرف لكل قناة في فبراير ٢٠٢٦ والتغير فيه"],
    ["of a change", "Which channel spent more than usual in February 2026?"],
    ["of what it is compared with", "Compare February 2026 by channel with our average"],
    ["of what it is compared with", "Compare February 2026 by channel with the usual"],
  ])("is asked for if the person speaks %s: %s", async (_, text) => {
    const { told, answer } = await ask(text, compared());
    expect(told).toEqual(["period_not_stated"]);
    expect(answer.kind).toBe("question");
  });

  it("is asked for if there is nothing else to compare, or no period at all", async () => {
    const compare = { field: "Started", current: february, previous: january };
    for (const [text, plan] of [
      ["Compare what we spent in February 2026", summary({ compare })],
      ["Compare what we spent by channel", compared()],
      ["Compare what we spent by channel in March 2026", compared()],
    ] as const) {
      const { told, answer } = await ask(text, plan);
      expect(told).toEqual(["period_not_stated"]);
      expect(answer.kind).toBe("question");
    }
  });
});

describe("a currency", () => {
  const access = open(listings);
  const price = { as: "price", op: "sum", field: "Asking price" };

  it("is not chosen for the person where a column has several", async () => {
    const where = [{ field: "Asking price", op: "more_than", value: 4000000, currency: "EGP" }];
    const plan = { kind: "summary", where, measures: [{ as: "n", op: "count" }] };
    const { told, answer } = await ask("How many cost more than 4,000,000?", plan, { access });
    expect(told).toEqual(["currency_not_stated"]);
    expect(answer).toMatchObject({ kind: "question", choices: ["EGP", "USD"] });
    const said = await ask("How many cost more than 4,000,000 pounds, I mean EGP?", plan, {
      access,
    });
    expect(said.told).toEqual([]);
  });

  it.each([
    ["How much did we spend in dollars?", "USD"],
    ["صرفنا كام بالدولار؟", "USD"],
    ["How much is that in euros?", "EUR"],
  ])("that the amounts are not in is never put on them: %s", async (text, wanted) => {
    const { told, answer } = await ask(text, summary());
    expect(told).toEqual(["other_currency"]);
    expect(answer).toMatchObject({ kind: "question" });
    expect(JSON.stringify(answer)).toMatch(new RegExp(`EGP.*${wanted}|${wanted}.*EGP`));
  });

  it("may stand in the name of a column", async () => {
    expect(await ask("The total of Spend (EGP), please", summary())).toMatchObject({ told: [] });
    expect(await ask("How much in dollars?", { kind: "summary", measures: [price] }, { access }))
      // There are dollars in it, so there is something to answer.
      .toMatchObject({ told: [] });
  });
});

describe("words that sound like a currency", () => {
  it.each([
    "What was the real total spend?",
    "How much did we spend at dinner?",
    "My dream: how much was spent?",
  ])("are none: %s", async (text) => {
    const { answer, told } = await ask(text, summary());
    expect({ kind: answer.kind, told }).toEqual({ kind: "answer", told: [] });
  });
  it("and riyals still are", async () => {
    for (const text of ["How much did we spend in riyals?", "صرفنا كام بالريال؟"]) {
      expect((await ask(text, summary())).told).toEqual(["other_currency"]);
    }
  });
});

it("yes is no answer to a question that asks what somebody wants", async () => {
  const only2026 = summary({ where: [{ field: "Channel", op: "equals", value: "Search" }] });
  const offered = (question: string) =>
    ask("OK", only2026, {
      earlier: [
        { from: "person", text: "How much did we spend?" },
        { from: "you", text: question },
      ],
    });
  expect((await offered("Do you mean only Search?")).told).toEqual([]);
  expect(
    (await offered("That has several parts. What would you like to see, Search for example?")).told,
  ).toEqual(["value_not_stated"]);
});

describe("how many lines there are", () => {
  it.each([
    ["Spend for each channel", 1, 50],
    ["Which channel cost the most?", 1, 50],
    ["The top 2 channels by spend", undefined, 2],
    ["The top 2 channels by spend", 3, 2],
    ["أعلى قناتين في المصاريف", 2, 2],
    ["وريني أعلى ٢ قنوات في الصرف", undefined, 2],
    ["a3la montageen fel masareef", 2, 2],
    ["Only the single channel with the highest spend", 1, 1],
  ])("follows the person's words: %s, limit %s", async (text, limit, lines) => {
    const result = await ask(text, ranked(limit === undefined ? {} : { limit }));
    expect(result.told).toEqual([]);
    expect(planIn(result).limit).toBe(lines);
  });

  it("is no limit for the values", async () => {
    const wrong = ranked({ where: [{ field: "Spend (EGP)", op: "at_least", value: 2 }] });
    const { told } = await ask("The top 2 channels by spend", [wrong, ranked({ limit: 2 })]);
    expect(told).toEqual(["number_not_stated"]);
  });
});

describe("what is best", () => {
  it.each([
    "Which channel is the best?",
    "What was our worst channel?",
    "مين أسوأ قناة عندنا؟",
    "meen a7san channel?",
  ])("is for the person to say: %s", async (text) => {
    const isArabic = !/^W/.test(text);
    const { told, answer } = await ask(text, [
      ranked(),
      // For an Arabic question the model may know that it was said. Here it does not, and asks.
      ...(isArabic ? [] : [ranked()]),
    ]);
    expect(told).toEqual(["rank_not_stated"]);
    if (isArabic) return;
    expect(answer).toMatchObject({ kind: "question" });
    expect(answer.kind === "question" && answer.choices.join()).toContain("Spend (EGP)");
  });

  it.each([
    "Which channel is the best by spend?",
    "Which channel had the highest spend?",
    "Which channel costs the most?",
    "أعلى قناة في الصرف",
  ])("needs no question if they have: %s", async (text) => {
    expect(await ask(text, ranked())).toMatchObject({ told: [], calls: 1 });
  });

  it("is what the answer before was ranked by", async () => {
    const shown = planIn(await ask("Spend by channel, highest first", ranked()));
    const next = await ask("only the best 2", ranked({ limit: 2 }), { previousPlan: shown });
    expect(next).toMatchObject({ told: [], calls: 1 });
  });
});

describe("a sum of prices", () => {
  const jobs: Dataset = {
    ...campaigns,
    id: "jobs",
    columns: ["Client", "Pieces", "Price", "Paid"],
    rows: Array.from({ length: 12 }, (_, index) => {
      const [pieces, price] = [index + 2, 10 + (index % 3) * 5];
      return [
        index % 2 ? "Orbit" : "Kestrel",
        pieces,
        `USD ${price}.50`,
        `USD ${(price + 0.5) * pieces}`,
      ];
    }),
  };
  const access = open({ ...jobs, interpretations: { Pieces: { type: "number" } } });
  const sum = (field: string) => ({ kind: "summary", measures: [{ as: "x", op: "sum", field }] });
  const average = { kind: "summary", measures: [{ as: "x", op: "avg", field: "Price" }] };

  it.each([
    ["the sum of the prices", sum("Price")],
    ["their average", average],
    ["what was paid", sum("Paid")],
    [
      "what was paid for each piece",
      {
        kind: "summary",
        measures: [
          {
            as: "x",
            op: "ratio",
            of: { op: "sum", field: "Paid" },
            per: { op: "sum", field: "Pieces" },
          },
        ],
      },
    ],
  ])("is no sum, and nothing else takes its place without asking: %s", async (_, plan) => {
    const { told, answer, calls } = await ask("What is the total price?", plan, { access });
    // Only the person knows what they want, so that the model is not asked again.
    expect({ told, calls }).toEqual({ told: [], calls: 1 });
    expect(answer).toMatchObject({ kind: "question" });
    expect(answer.kind === "question" && answer.choices.join("\n")).toMatch(
      /Paid[^]*Price[^]*Paid[^]*Pieces/,
    );
  });

  it("is told to a model that adds up prices for another question", async () => {
    const corrected = await ask("How much did we take in?", [sum("Price"), sum("Paid")], {
      access,
    });
    expect(corrected.told).toEqual(["sum_of_unit_values"]);
    expect(planIn(corrected)).toMatchObject({ measures: [{ field: "Paid" }] });
  });

  it("can be wanted all the same, and then says what it is", async () => {
    const first = await ask("What is the total price?", sum("Price"), { access });
    if (first.answer.kind !== "question") throw new Error("no question");
    const { question, choices } = first.answer;
    const { answer, told } = await ask(choices.at(-1) ?? "", sum("Price"), {
      access,
      earlier: [
        { from: "person", text: "What is the total price?" },
        { from: "you", text: question },
      ],
    });
    expect(told).toEqual([]);
    expect(answer.kind === "answer" && answer.result.evidence.warnings).toContainEqual(
      expect.objectContaining({ code: "sum_of_unit_values", field: "Price" }),
    );
  });

  it("is replaced by an average only where there is nothing else to offer, and with a word about it", async () => {
    const lots = open({
      ...jobs,
      columns: ["Client", "Unit price", "Colour"],
      rows: jobs.rows.map(([client, pieces, price]) => [client ?? "", price ?? "", `c${pieces}`]),
      interpretations: {},
    });
    const instead = await ask(
      "What is the total unit price?",
      { kind: "summary", measures: [{ as: "x", op: "avg", field: "Unit price" }] },
      { access: lots },
    );
    expect(instead.answer).toMatchObject({
      kind: "answer",
      limitations: expect.arrayContaining(["average_instead_of_total"]) as unknown,
    });
    for (const text of ["What is the average price?", "What does one cost?"]) {
      const { answer } = await ask(text, average, { access });
      expect(answer.kind === "answer" && answer.limitations).not.toContain(
        "average_instead_of_total",
      );
    }
  });
});

describe("a value that the person names otherwise, in a column that the model may not see", () => {
  const desks: Dataset = {
    ...campaigns,
    id: "desks",
    columns: ["Desk", "Clerk"],
    rows: ["Front hall", "Back hall", "Garden", "Garden"].flatMap((desk) =>
      ["Nour", "Salma", "Hany"].map((clerk) => [desk, clerk]),
    ),
  };
  const access = open(desks);
  const where = (field: string, value: string, names: string[]) => ({
    kind: "summary",
    where: [{ field, op: "equals", value, said: value, names }],
    measures: [{ as: "n", op: "count" }],
  });

  it("is found if exactly one value has another of its names, and the person is told", async () => {
    const { answer } = await ask("كام واحد في الجنينة؟", where("Desk", "الجنينة", ["garden"]), {
      access,
    });
    expect(answer).toMatchObject({
      ...{ kind: "answer", matched: [{ said: "الجنينة", value: "Garden", by: "meaning" }] },
      result: { groups: [{ figures: { n: { value: "6" } } }] },
    });
  });

  it("is asked for if several fit", async () => {
    const names = ["Front hall", "Back hall"];
    const { answer } = await ask("كام واحد في الصالة؟", where("Desk", "الصالة", names), { access });
    expect(answer).toMatchObject({ kind: "value_question", field: "Desk", said: "الصالة" });
  });

  it("is asked for if it only spells the name in another way: it can be somebody else", async () => {
    const { answer } = await ask("How many for Noor?", where("Clerk", "Noor", ["Nour"]), {
      access,
    });
    expect(answer).toMatchObject({ kind: "value_question", field: "Clerk", said: "Noor" });
  });
});

describe("a column that answers yes or no, with values that the model may not see", () => {
  const rows = ["Yes", "No", "Yes", "Yes", "No", "No", "No", "Yes", "No"];
  const visits: Dataset = {
    ...campaigns,
    id: "visits",
    columns: ["Doctor", "Came"],
    rows: rows.map((came, index) => [index % 2 ? "Dr Nour" : "Dr Salma", came]),
  };
  const access: Access = open(visits);
  const where = (value: string, said: string, names?: string[]) => ({
    kind: "summary",
    where: [{ field: "Came", op: "equals", value, said, ...(names && { names }) }],
    measures: [{ as: "n", op: "count" }],
  });

  it.each([
    ["How many did not show up?", where("no-show", "not show up", ["no", "لا"]), "5"],
    ["How many came?", where("yes", "came"), "4"],
    ["كام واحد مجاش؟", where("مجاش", "مجاش", ["no"]), "5"],
    ["كام واحد جه؟", where("جه", "جه", ["نعم"]), "4"],
  ])("is found from the meaning of the answer: %s", async (text, plan, count) => {
    const { answer, calls } = await ask(text, plan, { access });
    expect(calls).toBe(1);
    expect(answer).toMatchObject({
      kind: "answer",
      result: { groups: [{ figures: { n: { value: count } } }] },
    });
  });

  // As the real model has put it: the column's own name as the value, and no "yes" anywhere.
  it.each([
    ["How many came?", where("came", "came", ["came", "حضر"])],
    ["How many came?", where("Came", "came")],
    ["كام واحد حضر؟", where("came", "حضر", ["came", "حضر"])],
  ])("means yes by the column's own name: %s", async (text, plan) => {
    const { answer, calls } = await ask(text, plan, { access });
    expect(calls).toBe(1);
    expect(answer).toMatchObject({
      kind: "answer",
      // It says that the word was found under another name.
      limitations: ["only_records_you_may_see", "value_matched_by_meaning"],
      result: { groups: [{ figures: { n: { value: "4" } } }] },
    });
  });

  it.each([
    ["How many haven't come?", where("came", "haven't come")],
    ["How many never came?", where("never came", "never came", ["came"])],
    ["كام واحد مش موجود؟", where("came", "مش موجود")],
  ])("never takes the opposite for a yes: %s", async (text, plan) => {
    const { answer } = await ask(text, plan, { access });
    expect(answer).toMatchObject({ kind: "value_question", field: "Came" });
  });

  it("has no yes in its name if the column says more than yes and no", async () => {
    const more = { ...visits, rows: [...visits.rows, ["Dr Nour", "Late"]] };
    const { answer } = await ask("How many came?", where("came", "came"), { access: open(more) });
    expect(answer).toMatchObject({ kind: "value_question", field: "Came" });
  });

  it("asks if the model does not know which of the two is meant", async () => {
    const { answer } = await ask("How many came late?", where("late", "late"), { access });
    expect(answer).toMatchObject({ kind: "value_question", field: "Came" });
  });
});
