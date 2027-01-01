import { describe, expect, it } from "vitest";
import { periodsBeside } from "../../src/modules/datasets/calendar.js";
import { profileFor, runPlan } from "../../src/modules/datasets/engine.js";
import { checkPlan } from "../../src/modules/datasets/plan.js";
import { NoSuchLine, pointedAt, shownPeriod } from "../../src/modules/datasets/pointing.js";
import { campaigns, open } from "./examples.js";

/* "The second one", "those two" and "the month before that". The model points, and the code looks up what stands there. */

const access = open(campaigns);
const profile = profileFor(access);
const shownBy = (input: object) => {
  const plan = checkPlan({ dataset: profile.dataset, ...input }, profile);
  return { plan, result: runPlan(access, plan) };
};
const byChannel = shownBy({
  kind: "summary",
  groupBy: [{ field: "Channel" }],
  measures: [{ as: "spend", op: "sum", field: "Spend (EGP)" }],
  sort: [{ measure: "spend", direction: "desc" }],
});
const point = (value: unknown, field = "Channel", op = "equals", shown = byChannel) =>
  pointedAt({ field, op, value }, profile, shown);

describe("a line of the answer", () => {
  it("is what stands on it", () => {
    // Search has 3,200.70, Social 1,200.30 and Print 450.
    expect(point("line-2")).toEqual([{ field: "Channel", op: "equals", value: "Social" }]);
    expect(point("lines")).toEqual([
      { field: "Channel", op: "in", values: ["Search", "Social", "Print"] },
    ]);
    expect(point("line-1", "Channel", "not_equals")).toEqual([
      { field: "Channel", op: "not_equals", value: "Search" },
    ]);
  });

  it("is a whole period if it is a month", () => {
    const months = shownBy({
      kind: "summary",
      groupBy: [{ field: "Started", bucket: "month" }],
      measures: [{ as: "n", op: "count" }],
    });
    expect(point("line-1", "Started", "equals", months)).toEqual([
      { field: "Started", op: "between", from: "2026-01-01", to: "2026-01-31" },
    ]);
    expect(point("lines", "Started", "equals", months)).toEqual([
      { field: "Started", op: "between", from: "2026-01-01", to: "2026-02-28" },
    ]);
  });

  it("is a record in a list", () => {
    const records = shownBy({ kind: "records", select: ["Campaign", "Channel"], limit: 2 });
    expect(point("line-2", "Campaign", "equals", records)).toEqual([
      { field: "Campaign", op: "equals", value: "Spring B" },
    ]);
  });

  it("that does not exist is no other line", () => {
    expect(() => point("line-9")).toThrow(NoSuchLine);
    expect(() =>
      pointedAt({ field: "Channel", op: "equals", value: "line-1" }, profile, null),
    ).toThrow(NoSuchLine);
    expect(() => point("line-1", "Campaign")).toThrow(NoSuchLine);
  });

  it("is only meant by these words", () => {
    const filter = { field: "Channel", op: "equals", value: "line two" };
    expect(pointedAt(filter, profile, byChannel)).toEqual([filter]);
  });
});

describe("the period of the answer", () => {
  it.each([
    ["2026-01-01", "2026-01-31", "2025-12-01", "2025-12-31", "2026-02-01", "2026-02-28"],
    ["2024-02-01", "2024-02-29", "2024-01-01", "2024-01-31", "2024-03-01", "2024-03-31"],
    ["2026-10-01", "2026-12-31", "2026-07-01", "2026-09-30", "2027-01-01", "2027-03-31"],
    ["2026-01-01", "2026-12-31", "2025-01-01", "2025-12-31", "2027-01-01", "2027-12-31"],
    // No month and no quarter: as many days before and after.
    ["2026-03-05", "2026-03-11", "2026-02-26", "2026-03-04", "2026-03-12", "2026-03-18"],
  ])("%s to %s has the ones beside it", (from, to, before, beforeEnd, after, afterEnd) => {
    expect(periodsBeside({ from, to })).toMatchObject({
      before: { from: before, to: beforeEnd },
      after: { from: after, to: afterEnd },
    });
  });

  it("is told to the model without any result, and only if there is one", () => {
    const where = [{ field: "Started", op: "between", from: "2026-02-01", to: "2026-02-28" }];
    const summary = { kind: "summary", measures: [{ as: "n", op: "count" }] };
    const { plan } = shownBy({ ...summary, where });
    expect(shownPeriod(plan, profile)).toMatchObject({
      ...{ field: "Started", from: "2026-02-01", to: "2026-02-28" },
      before: { from: "2026-01-01", to: "2026-01-31" },
    });
    expect(shownPeriod(shownBy(summary).plan, profile)).toBeNull();
  });
});
