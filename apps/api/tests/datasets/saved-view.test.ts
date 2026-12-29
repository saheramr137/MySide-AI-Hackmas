import { describe, expect, test } from "vitest";
import type { Cell, Dataset } from "../../src/modules/datasets/dataset.js";
import { DatasetError } from "../../src/modules/datasets/dataset.js";
import { discover } from "../../src/modules/datasets/discovery.js";
import type { Access } from "../../src/modules/datasets/engine.js";
import type { Figure } from "../../src/modules/datasets/result.js";
import {
  keepView,
  openView,
  PresentationSchema,
  SavedViewSchema,
  type OpenedView,
} from "../../src/modules/datasets/saved-view.js";
import { allBut, ana, open, policyFor } from "./examples.js";
import { applicants, everyWorkspace, expenses, projects } from "./workspaces.js";

const presentation = { title: "Where it goes", display: "auto" as const };
const planFor = ({ id, version }: Dataset, plan: object) => ({
  kind: "summary",
  dataset: { id, version },
  ...plan,
});
const byKind = (dataset: Dataset, more: object = {}) =>
  planFor(dataset, {
    groupBy: [{ field: "Kind" }],
    measures: [{ as: "total", op: "sum", field: "Paid (EGP)" }],
    ...more,
  });
const kept = (more: object = {}) =>
  keepView(open(expenses), { plan: byKind(expenses, more), presentation });
const next = (change: (rows: Cell[][]) => Cell[][], more: Partial<Dataset> = {}): Access =>
  open({ ...expenses, version: 2, rows: change(expenses.rows.map((row) => [...row])), ...more });
const totals = (opened: OpenedView) => {
  if (opened.status !== "ready" || opened.result.kind !== "summary") throw new Error(opened.status);
  return opened.result.groups.map(
    ({ by, figures }) => `${String(by[0])}: ${(figures.total as Figure).value}`,
  );
};
const codeOf = (action: () => unknown) => {
  try {
    action();
  } catch (error) {
    if (error instanceof DatasetError) return error.code;
    throw error;
  }
  return "accepted";
};

describe("keep this view", () => {
  test("every suggestion for every kind of work can be kept, stored as JSON and opened again", () => {
    for (const dataset of everyWorkspace) {
      const access = open(dataset);
      for (const { plan, result, displays } of discover(access).questions) {
        const stored: unknown = JSON.parse(
          JSON.stringify(keepView(access, { plan, presentation })),
        );
        expect(openView(access, stored)).toMatchObject({
          status: "ready",
          result,
          display: displays[0],
          notices: [],
        });
      }
    }
  });

  test("it holds no result and no permission", () => {
    const view = kept();
    expect(Object.keys(view)).toEqual(["viewVersion", "owner", "plan", "fields", "presentation"]);
    expect(JSON.stringify(view)).not.toMatch(/6850|Transport|grant|role/);
    expect(SavedViewSchema.parse(view)).toEqual(view);
  });

  test("only an answer that this person can get now", () => {
    const fields = allBut(expenses, "Paid (EGP)");
    const without = { ...open(expenses), policy: policyFor(expenses, fields) };
    const keep = (access: Access, plan: unknown) =>
      codeOf(() => keepView(access, { plan, presentation }));
    expect(keep(without, byKind(expenses))).toBe("unknown_field");
    expect(keep(open(expenses), byKind({ ...expenses, version: 0 }))).toBe("stale_version");
    expect(keep(open(expenses), byKind({ ...expenses, id: "other" }))).toBe("invalid_plan");
    expect(keep(open(expenses), { sql: "select *" })).toBe("invalid_plan");
  });

  test("only a way of showing it that fits the answer", () => {
    const keep = (display: string, title = "T") =>
      codeOf(() =>
        keepView(open(expenses), { plan: byKind(expenses), presentation: { title, display } }),
      );
    expect(["auto", "bar", "table"].map((one) => keep(one))).toEqual(Array(3).fill("accepted"));
    expect(["line", "kpi", "pie"].map((one) => keep(one))).toEqual(Array(3).fill("not_supported"));
    expect(
      ["", "  ", "a\nb", "a\u202eb", "x".repeat(101)].map((title) => keep("auto", title)),
    ).toEqual(Array(5).fill("not_supported"));
  });
});

describe("open it again", () => {
  test("the figures are those of today, also in a new version", () => {
    const access = next((rows) => [...rows, ["2026-04-01", "Bus", "Transport", "10", true]]);
    const opened = openView(access, kept());
    expect(totals(opened)).toEqual(["Fun: 430.25", "Home: 6850.5", "Transport: 225"]);
    expect(opened).toMatchObject({ plan: { dataset: { id: "expenses", version: 2 } } });
  });

  test("more kinds than a category can have are no change of meaning", () => {
    const more = Array.from({ length: 40 }, (_, n): Cell[] => [
      "2026-04-01",
      "x",
      `K${n}`,
      "1",
      true,
    ]);
    const opened = openView(
      next((rows) => [...rows, ...more]),
      kept(),
    );
    expect(opened).toMatchObject({ status: "ready", display: "table" });
  });

  test("the preference stays, and another display is said when it does not fit", () => {
    const view = { ...kept(), presentation: { title: "T", display: "bar" as const } };
    expect(openView(open(expenses), view)).toMatchObject({ display: "bar", notices: [] });
    const negative = next((rows) => [...rows, ["2026-04-01", "Refund", "Fun", "-900", true]]);
    expect(openView(negative, view)).toMatchObject({
      display: "table",
      notices: ["other_display"],
    });
    expect(view.presentation.display).toBe("bar");
  });

  test("how it looks changes nothing that is calculated", () => {
    const view = kept();
    const results = (["auto", "bar", "table", "line", "kpi"] as const).map((display) => {
      const opened = openView(open(expenses), {
        ...view,
        presentation: PresentationSchema.parse({ title: "Other", display }),
      });
      return opened.status === "ready" ? opened.result : null;
    });
    expect(new Set(results.map((result) => JSON.stringify(result))).size).toBe(1);
    expect(results[0]).not.toBeNull();
  });

  test("days stay the days that were asked for, and that is said", () => {
    const march = {
      where: [{ field: "When", op: "between", from: "2026-02-01", to: "2026-02-28" }],
    };
    expect(openView(open(expenses), kept(march))).toMatchObject({ notices: ["fixed_days"] });
    expect(
      openView(open(expenses), kept({ where: [{ field: "When", op: "is_present" }] })),
    ).toMatchObject({ notices: [] });
  });
});

describe("never something else than what was kept", () => {
  test.each([
    ["another person", { userId: "u-ben" }],
    ["another organization", { tenantId: "t2" }],
  ])("%s", (_, person) => {
    const access = { ...open(expenses), person: { ...ana, ...person } };
    expect(openView(access, kept())).toEqual({ status: "not_available" });
  });

  test("the same person and the same dataset ID in another organization", () => {
    const elsewhere = { ...expenses, tenantId: "t2" };
    const access = {
      dataset: elsewhere,
      policy: policyFor(elsewhere),
      person: { ...ana, tenantId: "t2" },
    };
    expect(openView(access, kept())).toEqual({ status: "not_available" });
  });

  test("another dataset, no grant any more, and stored data that is damaged look the same", () => {
    const view = kept();
    const none = { ...open(expenses), policy: { ...policyFor(expenses), grants: [] } };
    for (const [access, stored] of [
      [open({ ...expenses, id: "other" }), view],
      [none, view],
      [open(expenses), null],
      [open(expenses), { ...view, viewVersion: 2 }],
      [open(expenses), { ...view, isAdmin: true }],
    ] as const) {
      expect(openView(access, stored)).toEqual({ status: "not_available" });
    }
  });

  test("a deleted column and a forbidden one cannot be told apart", () => {
    const fields = allBut(expenses, "Paid (EGP)");
    const forbidden = { ...open(expenses), policy: policyFor(expenses, fields) };
    const deleted = next((rows) => rows.map((row) => row.filter((_, index) => index !== 3)), {
      columns: expenses.columns.filter((name) => name !== "Paid (EGP)"),
    });
    const answer = { status: "fields_not_available", fields: ["Paid (EGP)"] };
    expect(openView(forbidden, kept())).toEqual(answer);
    expect(openView(deleted, kept())).toEqual(answer);
  });

  test("access that became smaller: a list is refused, and an allowed total protects small groups", () => {
    const fields = { "Wants to earn": { totalsBy: "Team" }, Team: "read" } as const;
    const smaller = {
      ...open(applicants),
      policy: policyFor(applicants, fields, "all", { minGroupSize: 3 }),
    };
    const keep = (plan: object) =>
      keepView(open(applicants), { plan: planFor(applicants, plan), presentation });
    const highest = keep({ measures: [{ as: "top", op: "max", field: "Wants to earn" }] });
    expect(openView(smaller, highest)).toEqual({
      status: "fields_not_available",
      fields: ["Wants to earn"],
    });
    const average = keep({
      groupBy: [{ field: "Team" }],
      measures: [{ as: "average", op: "avg", field: "Wants to earn" }],
    });
    const opened = openView(smaller, average);
    expect(opened.status).toBe("ready");
    expect(JSON.stringify(opened)).not.toContain("90000");
  });

  test("records that this person may not see any more are gone from the figures", () => {
    const access = {
      ...open(expenses),
      policy: policyFor(expenses, undefined, [{ field: "Kind", isOneOf: ["Fun"] }]),
    };
    expect(totals(openView(access, kept()))).toEqual(["Fun: 430.25"]);
  });

  test("a column that means something else now is reported, and nothing is calculated", () => {
    const paid = (cell: (old: Cell) => Cell) => (rows: Cell[][]) =>
      rows.map((row) => row.map((one, index) => (index === 3 ? cell(one) : one)));
    const changed = (access: Access) => openView(access, kept());
    expect(changed(next(paid(() => "paid")))).toEqual({
      status: "changed",
      fields: [{ name: "Paid (EGP)", change: "type" }],
    });
    expect(changed(next(paid((old) => (old === null ? null : `USD ${String(old)}`))))).toEqual({
      status: "changed",
      fields: [{ name: "Paid (EGP)", change: "currency" }],
    });
    // Every amount of this file could be read with a decimal comma as well.
    expect(changed(next(paid(() => "1,500")))).toEqual({
      status: "changed",
      fields: [{ name: "Paid (EGP)", change: "reading" }],
    });
    expect(
      changed(
        next((rows) => rows, {
          interpretations: { "Paid (EGP)": { type: "money", currency: "USD" } },
        }),
      ),
    ).toMatchObject({ status: "changed" });
  });

  test("a time beside a day changes no day", () => {
    const view = kept({ groupBy: [{ field: "When", bucket: "month" }] });
    const timed = next((rows) => rows.map(([day, ...rest]) => [`${String(day)}T09:30`, ...rest]));
    expect(openView(timed, view)).toMatchObject({ status: "ready" });
  });

  test("fewer currencies are only other data", () => {
    const plan = planFor(projects, { measures: [{ as: "total", op: "sum", field: "Fee" }] });
    const view = keepView(open(projects), { plan, presentation });
    const later = { ...projects, version: 2, rows: projects.rows.slice(1, 2) };
    expect(openView(open(later), view)).toMatchObject({
      status: "ready",
      result: { groups: [{ figures: { total: { value: "18000", unit: "EGP" } } }] },
    });
  });

  test("older data, such as from a backup, is not taken for today's", () => {
    const access = next((rows) => rows);
    const view = keepView(access, { plan: byKind(access.dataset), presentation });
    expect(openView(open(expenses), view)).toEqual({ status: "older_data" });
  });
});
