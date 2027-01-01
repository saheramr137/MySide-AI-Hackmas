import { describe, expect, it } from "vitest";
import { profileFor } from "../../src/modules/datasets/engine.js";
import {
  personForModel,
  rememberInput,
  statementOf,
  type RememberInput,
} from "../../src/modules/focus/for-model.js";
import { clinic, lab } from "./tables.js";

/*
 * What a model may say about the person who speaks. It only understands: a column, an amount, a month or a word that the person has not said is never
 * proposed to them as theirs.
 */

const profile = profileFor(clinic);
const read = (text: string, input: RememberInput) => {
  const parsed = rememberInput().parse(input);
  const statement = statementOf(parsed, profile, text, false);
  return statement?.kind === "remember" ? statement.contents : statement;
};
const MINUTES = "Waited (min)";

describe("what a model has understood", () => {
  it("becomes a rule of the person if every part of it was said", () => {
    expect(
      read(
        "Please shout when people sit there for more than 15 minutes in December, per department",
        {
          flag: {
            ...{ field: MINUTES, op: "more_than", value: "15", by: "Department" },
            period: "2026-12",
          },
        },
      ),
    ).toEqual([
      {
        ...{ kind: "flag", field: MINUTES, op: "more_than", value: "15", by: "Department" },
        ...{ every: "month", period: { kind: "fixed", from: "2026-12-01", to: "2026-12-31" } },
      },
    ]);
    expect(
      read("عايز الرسوم توصل 2000 في آخر شهر كامل", {
        target: { field: "Fee (USD)", amount: "2000", period: "latest_complete" },
      }),
    ).toMatchObject([
      { kind: "goal", target: "2000", every: "month", period: { kind: "latest_complete" } },
    ]);
    expect(
      read("The time on the bench is what we call Waited", {
        meaning: { field: MINUTES, means: "time on the bench" },
      }),
    ).toEqual([{ kind: "meaning", field: MINUTES, means: "time on the bench" }]);
    expect(
      read("Nothing is missing for November any more", {
        complete: { period: "2026-11", isComplete: true },
      }),
    ).toEqual([{ kind: "coverage", through: "2026-11-30", open: null }]);
  });

  it("is dropped where the person has not said it", () => {
    // Another limit than theirs.
    expect(
      read("Flag waits over 15 minutes", {
        flag: { field: MINUTES, op: "more_than", value: "20" },
      }),
    ).toBeNull();
    // A month that they have not named: the rule goes with the latest one, and the card says so.
    expect(
      read("Flag waits over 15 minutes", {
        flag: { field: MINUTES, op: "more_than", value: "15", period: "2026-11" },
      }),
    ).toMatchObject([{ kind: "flag", period: { kind: "latest" } }]);
    // The month of another year than the one that they have named.
    expect(
      read("My fee target for November 2025 is 900", {
        target: { field: "Fee (USD)", amount: "900", period: "2026-11" },
      }),
    ).toEqual([
      {
        ...{ kind: "goal", measure: { op: "sum", field: "Fee (USD)" }, target: "900" },
        ...{ every: "month", isLimit: false },
      },
    ]);
    // Words of its own for a column, and a column that is not there.
    expect(
      read("Waited is important", {
        meaning: { field: MINUTES, means: "queue length" },
      }),
    ).toBeNull();
    expect(
      read("Flag salaries over 15", {
        flag: { field: "Salary", op: "more_than", value: "15" },
      }),
    ).toBeNull();
    // That a month is complete is nothing that a model can know.
    expect(
      read("How was November?", {
        complete: { period: "2025-11", isComplete: true },
      }),
    ).toBeNull();
  });

  it("can be a way to see the page, with an amount only if it was said", () => {
    const view = (text: string, input: RememberInput) => read(text, input);
    expect(view("and if it had to be 1,300?", { view: "goal", whatIf: "1300" })).toEqual({
      ...{ kind: "view", view: "goal", whatIf: "1300" },
    });
    expect(view("and if it were a bit more?", { view: "goal", whatIf: "1300" })).toEqual({
      ...{ kind: "view", view: "goal", whatIf: null },
    });
  });

  it("cannot be anything else than these fields", () => {
    for (const wrong of [
      { flag: { field: MINUTES, op: "drop table", value: "1" } },
      { view: "dashboard" },
      { html: "<script>" },
      { target: { amount: "5", sql: "select" } },
    ]) {
      expect(rememberInput().safeParse(wrong).success).toBe(false);
    }
  });
});

it("tells the model what they call a column, and no amount, limit or month", () => {
  const person = personForModel(
    [
      { kind: "metrics", measures: [{ op: "sum", field: "Fee (USD)" }] },
      { kind: "meaning", field: MINUTES, means: "bench time" },
      {
        ...{ kind: "flag", field: MINUTES, op: "more_than", value: "4321", by: "Nurse" },
        ...{ every: "month", period: { kind: "fixed", from: "2026-11-01", to: "2026-11-30" } },
      },
    ],
    profile,
  );
  expect(person).toEqual({
    person: { matters: ["Fee (USD)"], calls: [{ field: MINUTES, means: "bench time" }] },
  });
  // Nothing about a column of another table.
  expect(
    personForModel([{ kind: "meaning", field: MINUTES, means: "x" }], profileFor(lab)),
  ).toEqual({});
});
