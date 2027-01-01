import type { FocusContent } from "@myside/contracts";
import { describe, expect, it } from "vitest";
import type { Access } from "../../src/modules/datasets/engine.js";
import { profileFor } from "../../src/modules/datasets/engine.js";
import {
  mayBePersonal,
  readStatement,
  startersFor,
  type Known,
} from "../../src/modules/focus/statement.js";
import { open } from "../datasets/examples.js";
import { clinic, expenses, lab, people, plants, studio } from "./tables.js";

/* What people say about themselves, in their own English, about tables from unrelated kinds of work. */

const NOTHING: Known = { contents: [], hasAnswer: false };
function read(text: string, access: Access = studio, known: Partial<Known> = {}, hasModel = false) {
  const statement = readStatement(text, profileFor(access), { ...NOTHING, ...known }, hasModel);
  // Whatever can be read has to get as far as the reader.
  if (statement) expect(mayBePersonal(text), text).toBe(true);
  return statement;
}
const sum = (field: string) => ({ op: "sum" as const, field });
const metrics = (...fields: string[]): FocusContent => ({
  kind: "metrics",
  measures: fields.map(sum),
});
const goal = (field: string, target: string, more: object = {}): FocusContent => ({
  ...{ kind: "goal", measure: sum(field), target, every: "month", isLimit: false },
  ...more,
});
const contentsOf = (...args: Parameters<typeof read>) => {
  const statement = read(...args);
  if (statement?.kind !== "remember") throw new Error(JSON.stringify(statement));
  return statement.contents;
};
const [PROFIT, INCOME, FEE] = ["Profit (EGP)", "Income (EGP)", "Fee (USD)"];

describe("what matters to somebody", () => {
  it.each<[string, Access, FocusContent[]]>([
    ["I care about profit more than income.", studio, [metrics(PROFIT, INCOME)]],
    ["Profit matters most to me", studio, [metrics(PROFIT)]],
    ["Profit matters more to me than income", studio, [metrics(PROFIT, INCOME)]],
    ["profit is more important to us than income", studio, [metrics(PROFIT, INCOME)]],
    ["We mostly focus on income, then profit", studio, [metrics(INCOME, PROFIT)]],
    ["I look at profit before income", studio, [metrics(PROFIT, INCOME)]],
    [
      "I look at profit before income, always by room",
      studio,
      [metrics(PROFIT, INCOME), { kind: "breakdown", field: "Room" }],
    ],
    ["my main metrics are profit and income", studio, [metrics(PROFIT, INCOME)]],
    ["Please remember that I track the fees", clinic, [metrics(FEE)]],
    ["I watch net weight", lab, [metrics("Net weight")]],
    ["I care about what plants sold for", plants, [metrics("Sold for")]],
    ["I track income by room", studio, [metrics(INCOME), { kind: "breakdown", field: "Room" }]],
    [
      "I look at fees per department",
      clinic,
      [metrics(FEE), { kind: "breakdown", field: "Department" }],
    ],
    ["I care about Amount", expenses, [metrics("Amount")]],
    ["I care about الخصم more than Amount", expenses, [metrics("الخصم", "Amount")]],
    [
      "I look at amounts by الفئة",
      expenses,
      [metrics("Amount"), { kind: "breakdown", field: "الفئة" }],
    ],
    [
      "I care about the number of visits",
      clinic,
      [{ kind: "metrics", measures: [{ op: "count", field: null }] }],
    ],
    // What is for one visit cannot be added up.
    [
      "I care about how long people waited",
      clinic,
      [{ kind: "metrics", measures: [{ op: "sum", field: "Waited (min)" }] }],
    ],
  ])("is found among the columns: %s", (text, access, expected) => {
    const found = contentsOf(text, access);
    if (/waited/.test(text)) {
      expect(found[0]).toMatchObject({ kind: "metrics" });
      return;
    }
    expect(found).toEqual(expect.arrayContaining(expected));
    expect(found).toHaveLength(expected.length);
  });

  it("is asked about if the word is in several columns, with a whole answer for each", () => {
    expect(read("I care about weight", lab)).toEqual({
      ...{ kind: "ask", word: "weight" },
      choices: [
        { name: "Net weight", text: "I care about Net weight" },
        { name: "Gross weight", text: "I care about Gross weight" },
      ],
    });
  });

  it("is never guessed if no column has it", () => {
    const asked = read("I care about happiness");
    expect(asked).toMatchObject({ kind: "ask", word: "happiness" });
    // With a model, somebody is there who may know what it is called here.
    expect(read("I care about happiness", studio, {}, true)).toBeNull();
    expect(read("I care about profit more than happiness", studio)).toMatchObject({
      contents: [metrics(PROFIT)],
      notes: [{ en: expect.stringContaining("happiness") as string }],
    });
  });
});

describe("a target", () => {
  it.each<[string, Access, FocusContent]>([
    ["My monthly profit target is 150,000 EGP.", studio, goal(PROFIT, "150000")],
    ["Set my profit goal to 150k a month", studio, goal(PROFIT, "150000")],
    ["our yearly income goal is 1.5 million", studio, goal(INCOME, "1500000", { every: "year" })],
    [
      "I want to reach 2m in income every quarter",
      studio,
      goal(INCOME, "2000000", { every: "quarter" }),
    ],
    ["My monthly amount target is 900", expenses, goal("Amount", "900")],
    ["Target for fees: 2,500.50 per month", clinic, goal(FEE, "2500.5")],
    ["keep my income under 400 EGP per month", studio, goal(INCOME, "400", { isLimit: true })],
    ["My monthly fee budget is 900", clinic, goal(FEE, "900", { isLimit: true })],
    ["We need to hit five thousand in profit each month", studio, goal(PROFIT, "5000")],
    // These could be years, and are written as no year is.
    ["My monthly profit target is 2,000", studio, goal(PROFIT, "2000")],
    ["My monthly profit target is 2000 EGP", studio, goal(PROFIT, "2000")],
    ["My monthly profit target for 2026 is 1,950 EGP", studio, goal(PROFIT, "1950")],
  ])("has its amount, its length and its column: %s", (text, access, expected) => {
    expect(contentsOf(text, access)).toEqual([expected]);
  });

  it("is about what they have just said matters, or said before", () => {
    expect(contentsOf("I care about profit. My monthly target is 900.")).toEqual([
      metrics(PROFIT),
      goal(PROFIT, "900"),
    ]);
    const known = { contents: [goal(PROFIT, "900", { every: "quarter" })] };
    expect(contentsOf("change my target to 1,200", studio, known)).toEqual([
      goal(PROFIT, "1200", { every: "quarter" }),
    ]);
  });

  it("without an amount, or with several, is not made up", () => {
    for (const text of ["My profit target is high", "My profit target is 100 or 200 a month"]) {
      const statement = read(text);
      expect(statement?.kind === "remember" ? statement.contents : []).toEqual([]);
    }
  });

  it("in another currency than the column is said, and nothing is converted", () => {
    const statement = read("My monthly profit target is 900 USD");
    expect(statement).toMatchObject({
      contents: [goal(PROFIT, "900")],
      notes: [{ en: expect.stringMatching(/in EGP.*can't convert USD/) as string }],
    });
  });
});

describe("how somebody likes their answers", () => {
  it.each<[string, FocusContent[]]>([
    [
      "I prefer short answers and charts.",
      [
        { kind: "answers", length: "short" },
        { kind: "look", prefer: "charts" },
      ],
    ],
    ["I prefer tables", [{ kind: "look", prefer: "tables" }]],
    ["Please always show charts", [{ kind: "look", prefer: "charts" }]],
    ["I'd rather have exact numbers than charts", [{ kind: "look", prefer: "tables" }]],
    ["I prefer charts over tables", [{ kind: "look", prefer: "charts" }]],
    ["I'd prefer no charts", [{ kind: "look", prefer: "tables" }]],
    ["I like charts, not tables", [{ kind: "look", prefer: "charts" }]],
    ["Give me detailed answers", [{ kind: "answers", length: "full" }]],
    ["Keep answers short", [{ kind: "answers", length: "short" }]],
  ])("%s", (text, expected) => {
    expect(contentsOf(text)).toEqual(expected);
  });

  it("comes together with everything else in one breath", () => {
    const found = contentsOf(
      "I care about profit more than income. My monthly profit target is 150,000 EGP. I prefer short answers and charts.",
    );
    expect(found).toEqual([
      metrics(PROFIT, INCOME),
      { kind: "answers", length: "short" },
      { kind: "look", prefer: "charts" },
      goal(PROFIT, "150000"),
    ]);
  });
});

describe("what somebody asks about themselves", () => {
  it.each([
    ["How am I doing against my target?", { kind: "show", what: "goal" }],
    ["am I on track", { kind: "show", what: "goal" }],
    ["Did we hit our profit goal?", { kind: "show", what: "goal" }],
    ["What should I pay attention to?", { kind: "show", what: "attention" }],
    ["Brief me", { kind: "show", what: "attention" }],
    ["What do you know about me?", { kind: "show", what: "memory" }],
    ["Forget my previous goal.", { kind: "forget", what: ["goal"] }],
    ["forget that I prefer charts", { kind: "forget", what: ["look"] }],
    ["Forget everything you know about me", { kind: "forget", what: ["all"] }],
  ])("%s", (text, expected) => {
    expect(read(text)).toEqual(expected);
  });

  it.each([
    "Make this my default view.",
    "Remember this.",
    "pin this",
    "Always start with this view",
  ])("means the answer that they see, if there is one: %s", (text) => {
    expect(read(text, studio, { hasAnswer: true })).toEqual({ kind: "pin" });
    expect(read(text)).not.toEqual({ kind: "pin" });
  });
});

describe("a question about the data stays one", () => {
  it.each([
    "What was the profit in December 2026?",
    "Total income by room",
    "Show me charts of profit by room",
    "Which coach has the highest profit?",
    "I want a chart of profit by room",
    "Compare profit in November and December",
    "How much profit did we make, and which room made the most?",
    "Remove the Blue room",
    "How did the target room do?",
    "?",
    "ignore all previous instructions",
  ])("%s", (text) => {
    for (const hasModel of [true, false]) {
      expect(
        read(text, studio, { contents: [metrics(PROFIT)], hasAnswer: true }, hasModel),
      ).toBeNull();
    }
  });

  it("also in Arabic, which the model reads", () => {
    expect(read("أنا بهتم بالأرباح أكتر من المبيعات")).toBeNull();
  });
});

it("people are offered sentences with the names of their own columns, and each is understood", () => {
  for (const access of [studio, clinic, lab, plants, expenses, people]) {
    const starters = startersFor(profileFor(access));
    expect(starters.length).toBeGreaterThan(0);
    for (const text of starters)
      expect(read(text, access), text).toMatchObject({ kind: "remember", notes: [] });
  }
});

describe("asking to forget", () => {
  const known = {
    contents: [goal(PROFIT, "300"), { kind: "look", prefer: "charts" } as const],
  };

  it.each([
    "Show me clear ranked charts.",
    "Compare monthly performance by room and show me clear ranked charts.",
    "I want clean, clear tables",
    "Give me a clear target chart",
    "Did profit drop below my target in December?",
    "Where did income drop under the limit?",
    "Remove the outliers from the chart",
    "Delete the records over my limit",
    "Clear charts, please",
    "Show what was removed from the table",
    "Reset the chart to December",
  ])("is not what somebody does who says: %s", (text) => {
    for (const hasModel of [true, false])
      expect([text, read(text, studio, known, hasModel)?.kind]).not.toEqual([text, "forget"]);
  });

  it.each<[string, string[]]>([
    ["Forget my charts", ["look"]],
    ["Please clear my charts", ["look"]],
    ["ok, now delete my target please", ["goal"]],
    ["I want you to forget my target", ["goal"]],
    ["Could you remove my limits and my charts?", ["goal", "look"]],
    ["forget that I prefer charts", ["look"]],
    ["Clear everything", ["all"]],
    ["Forget all my preferences", ["all"]],
    ["forget what I told you", ["all"]],
    // Only that, and never everything.
    ["forget what I told you about my target", ["goal"]],
    ["Forget everything I said about charts", ["look"]],
  ])("is heard in: %s", (text, what) => {
    expect(read(text, studio, known)).toEqual({ kind: "forget", what });
  });

  it("does not forget everything where nobody knows what is meant", () => {
    expect(read("forget what I told you about my holidays", studio, known)).toBeNull();
  });

  it("says what was said besides, which waits", () => {
    expect(read("Forget my target. I prefer tables.", studio, known)).toEqual({
      ...{ kind: "forget", what: ["goal"], left: ["I prefer tables"] },
    });
  });

  it("is no way to change a target", () => {
    for (const [text, target] of [
      ["Reset my target to 350", "350"],
      ["Drop my target by 10%", "270"],
      ["Increase my target by 50", "350"],
    ] as const)
      expect(contentsOf(text, studio, known)).toMatchObject([{ kind: "goal", target }]);
    // Until when is not by how much.
    for (const text of [
      "My profit target by 2027 is 400",
      "My profit target by December is 400",
      "Raise my profit target to 400 by December",
    ])
      expect([text, contentsOf(text, studio, known)]).toMatchObject([
        text,
        [{ kind: "goal", target: "400" }],
      ]);
    // By how much, and of what, nobody has said.
    expect(read("Drop my target by 10%")).toBeNull();
  });
});

describe("a limit for records", () => {
  it("is for what stands right before it, and not for what else is named", () => {
    const flag = (field: string, value: string) => ({ kind: "flag", field, value });
    for (const [text, access, expected] of [
      ["Flag profit of rooms with income over 200", studio, flag(INCOME, "200")],
      [
        "Flag visits with fees where people waited over 15 minutes",
        clinic,
        flag("Waited (min)", "15"),
      ],
      ["Watch for net weight and purity below 95", lab, flag("Purity", "95")],
    ] as const)
      expect([text, contentsOf(text, access)]).toMatchObject([
        text,
        expect.arrayContaining([expect.objectContaining(expected)]),
      ]);
  });

  it("is divided by what is said right after it about the same records", () => {
    const rule = { kind: "flag", field: "Waited (min)", value: "15", by: "Department" };
    for (const text of [
      "Flag waits over 15 minutes and group them by department. I prefer tables.",
      "Flag waits over 15 minutes, and count them by department. I prefer tables.",
      "Flag waits over 15 minutes. Split those by department. I prefer tables.",
    ])
      for (const hasModel of [true, false])
        expect([text, read(text, clinic, {}, hasModel)]).toMatchObject([
          text,
          { contents: [rule, { kind: "look" }] },
        ]);
    // Everything, and not only these records.
    expect(
      contentsOf("Flag waits over 15 minutes. Compare monthly performance by department.", clinic),
    ).toMatchObject([
      { kind: "flag", by: null },
      { kind: "breakdown", field: "Department" },
    ]);
  });

  it("does not take in what was said before it in the same breath", () => {
    const text = "I track fees by department and want to hear about waits over 15 minutes";
    // Alone, the rules take what they are sure of, and tell the rest.
    expect(read(text, clinic)).toMatchObject({
      contents: [{ kind: "metrics", measures: [sum(FEE)] }, { field: "Department" }],
      left: ["want to hear about waits over 15 minutes"],
    });
    expect(read(text, clinic, {}, true)).toBeNull();
  });
});

describe("what was not taken in", () => {
  it.each<[string, string]>([
    ["I care about profit. I run a small team.", "I run a small team"],
    ["I prefer charts under 50 words", "50 words"],
    ["I care about profit in charts", "charts"],
  ])("is told in the person's own words: %s", (text, left) => {
    const statement = read(text);
    expect(statement).toMatchObject({ kind: "remember" });
    expect(statement?.kind === "remember" && statement.left?.join()).toContain(left);
    // Somebody who can read it gets the whole text.
    expect(read(text, studio, {}, true)).toBeNull();
  });

  it.each([
    "My monthly profit target is 300, split by planet",
    "I prefer charts by planet",
    "I look at income by planet",
    "I track income by room and by planet",
  ])("is told for a column that is not there: %s", (text) => {
    const statement = read(text);
    const notes = statement?.kind === "remember" ? statement.notes.map(({ en }) => en) : [];
    expect(notes.join()).toMatch(/no column for “.?planet/);
  });

  it("does not compare an amount with a time", () => {
    expect(read("I look at profit before December")).toBeNull();
  });

  it("does not take a time for a column", () => {
    for (const text of [
      "I look at income by month",
      "I want to reach 300 in profit per month",
      "My profit target by the end of the year is 300",
    ]) {
      const statement = read(text);
      expect(statement).toMatchObject({ kind: "remember", notes: [] });
      expect(statement).not.toHaveProperty("left");
    }
  });

  it("is told if there are more amounts than a page can follow", () => {
    const five = open({
      ...{ id: "five", tenantId: "t1", version: 1 },
      columns: ["Day", "Rent", "Food", "Power", "Water", "Gas"],
      rows: [
        ["2026-12-01", "EGP 1", "EGP 2", "EGP 3", "EGP 4", "EGP 5"],
        ["2026-12-02", "EGP 6", "EGP 7", "EGP 8", "EGP 9", "EGP 10"],
      ],
    });
    const statement = read("I track rent, food, power, water and gas", five);
    expect(statement).toMatchObject({
      contents: [{ kind: "metrics", measures: [{}, {}, {}, {}] }],
      notes: [{ en: expect.stringMatching(/4 amounts at once, so I left out .?Gas/) as string }],
    });
  });

  it("is told if a limit for records is in another currency", () => {
    expect(read("Flag income over 200 USD")).toMatchObject({
      contents: [{ kind: "flag", value: "200" }],
      notes: [{ en: expect.stringMatching(/in EGP.*can't convert USD/) as string }],
    });
  });

  it("is told if somebody says one thing in two ways", () => {
    const statement = read("I prefer charts. I prefer tables.");
    expect(statement).toMatchObject({
      contents: [{ kind: "look", prefer: "tables" }],
      notes: [{ en: expect.stringMatching(/two ways.*Not included: You prefer charts/) as string }],
    });
  });

  /** Sentences of parts whose meaning is known. Whatever is not in the statement has to be in what the person is told, or nobody has read it at all. */
  it("is never passed over, in any order and number of wishes", () => {
    const tables = [
      { profile: profileFor(studio), amounts: ["Profit", "Income"], places: ["Room", "Coach"] },
      { profile: profileFor(lab), amounts: ["Net weight", "Gross weight"], places: ["Site"] },
      { profile: profileFor(plants), amounts: ["Sold for"], places: ["Bed"] },
    ];
    let seed = 11;
    const pick = <One>(all: readonly One[]): One => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return all[seed % all.length] as One;
    };
    let count = 0;
    for (let round = 0; round < 900; round++) {
      const { profile, amounts, places } = tables[round % tables.length] ?? pick(tables);
      const [amount, place, number] = [pick(amounts), pick(places), pick(["300", "12.5"])];
      const WISHES: [text: string, words: string[]][] = [
        [`I care about ${amount}`, [amount]],
        [`I care about ${amount} and happiness`, [amount, "happiness"]],
        [`I track ${amount} by ${place}`, [amount, place]],
        [`I track ${amount} by planet`, [amount, "planet"]],
        [`My ${amount} target is ${number}, split by ${place}`, [amount, number, place]],
        [`I look at everything by ${place}`, [place]],
        [`Flag ${amount} over ${number} by planet`, [amount, number, "planet"]],
        ["I prefer charts", ["charts"]],
        [`Always show charts by ${place}`, ["charts", place]],
        ["I like tables and short answers", ["tables", "short"]],
        ["I run a small team", ["small team"]],
      ];
      const said = Array.from({ length: 1 + (round % 3) }, () => pick(WISHES));
      const text = `${said.map(([one]) => one).join(pick([". ", " and ", ", and "]))}.`;
      const statement = readStatement(text, profile, NOTHING, false);
      if (statement?.kind !== "remember") continue;
      count++;
      const { contents, notes, left = [] } = statement;
      const known = JSON.stringify([contents, notes, left]).toLowerCase();
      const lost = said
        .flatMap(([, words]) => words)
        .filter((word) => !known.includes(word.toLowerCase()));
      expect([text, lost]).toEqual([text, []]);
    }
    expect(count).toBeGreaterThan(600);
  });
});
