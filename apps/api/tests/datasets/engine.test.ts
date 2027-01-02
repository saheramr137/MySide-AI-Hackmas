import { describe, expect, test } from "vitest";
import { authorize } from "../../src/modules/datasets/access.js";
import {
  DatasetError,
  LIMITS,
  type Cell,
  type Dataset,
} from "../../src/modules/datasets/dataset.js";
import { profileFor, runPlan, type Access } from "../../src/modules/datasets/engine.js";
import type { FieldProfile } from "../../src/modules/datasets/profile.js";
import type { Comparison, Figure, Result } from "../../src/modules/datasets/result.js";
import {
  ana,
  campaigns,
  candidates,
  everyExample,
  issues,
  listings,
  open,
  policyFor,
  receivables,
  sales,
} from "./examples.js";

const on = ({ id, version }: Dataset) => ({ dataset: { id, version } });
const field = (access: Access, name: string): FieldProfile => {
  const found = profileFor(access).fields.find((one) => one.name === name);
  if (!found) throw new Error(`no field ${name}`);
  return found;
};
const summary = (access: Access, plan: object) => {
  const result = runPlan(access, { kind: "summary", ...on(access.dataset), ...plan });
  if (result.kind !== "summary") throw new Error("not a summary");
  return result;
};
const records = (access: Access, plan: object) => {
  const result = runPlan(access, { kind: "records", ...on(access.dataset), ...plan });
  if (result.kind !== "records") throw new Error("not a list");
  return result;
};
/** "Search: 3200.7 EGP" for each group, in order. */
const lines = ({ groups }: Extract<Result, { kind: "summary" }>, measure: string) =>
  groups.map(({ by, figures }) => {
    const figure = figures[measure] as Figure;
    return [by.join(" / "), figure.value ?? figure.reason, figure.unit].filter(Boolean).join(" ");
  });
const codeOf = (action: () => unknown): string => {
  try {
    action();
  } catch (error) {
    if (error instanceof DatasetError) return error.code;
    throw error;
  }
  return "accepted";
};
const warningsOf = ({ evidence }: Result) => evidence.warnings.map(({ code }) => code);
const small = (columns: string[], rows: Cell[][], more: Partial<Dataset> = {}): Access =>
  open({ id: "small", tenantId: "t1", version: 1, columns, rows, ...more });
const column = (name: string, cells: Cell[], more?: Partial<Dataset>) =>
  small(
    [name],
    cells.map((cell) => [cell]),
    more,
  );

describe("what the values say about their type", () => {
  test.each([
    [campaigns, ["text", "category", "money", "number", "percent", "date"]],
    [listings, ["text", "number", "category", "money", "date", "boolean"]],
    [candidates, ["text", "text", "number", "category", "category", "category"]],
    [receivables, ["number", "text", "date", "money", "boolean"]],
    [issues, ["category", "category", "date", "date", "number", "text"]],
    [sales, ["text", "date", "money", "category"]],
  ])("$id", (dataset, types) => {
    expect(profileFor(open(dataset)).fields.map(({ type }) => type)).toEqual(types);
  });

  test("missing values, conflicts and currencies are counted, not repaired", () => {
    expect(field(open(listings), "Asking price")).toMatchObject({
      present: 5,
      missing: 0,
      conflicts: 1,
      currencies: ["EGP", "USD"],
    });
    expect(field(open(listings), "Listed on")).toMatchObject({
      conflicts: 1,
      range: { from: "2026-01-15", to: "2026-03-01" },
      ambiguities: [],
    });
    expect(field(open(campaigns), "CTR")).toMatchObject({ present: 4, missing: 2 });
  });

  test.each<[string, Cell[], string]>([
    ["number", [1, 2.5, -3], "number"],
    ["thousands", ["1,000", "2,500.75"], "number"],
    ["negative in brackets", ["(1,000)", "250"], "number"],
    ["Arabic digits", ["١٬٢٠٠٫٥", "٣٠٠"], "number"],
    ["several currencies", ["€5", "10 USD", "ج.م 7"], "money"],
    ["Total [EUR]", [5, 6.5], "money"],
    ["Growth (%)", [5, 6.5], "percent"],
    ["leading zeros", ["007", "012", "100"], "text"],
    ["phone numbers", ["+20100123", "+20100124"], "text"],
    ["account numbers", ["29901011234567", "29901011234568"], "text"],
    ["empty", [null, "", " ", "N/A", "-"], "text"],
    ["no rows", [], "text"],
    ["words", ["12 apples", "3 pears"], "text"],
    ["a code that is no currency (XYZ)", [1, 5], "number"],
  ])("%s", (name, cells, type) => {
    expect(field(column(name, cells), name).type).toBe(type);
  });

  test("a date that can be read in two ways waits for a person", () => {
    const cells = ["03/04/2026", "05/06/2026"];
    const unclear = column("when", cells);
    expect(field(unclear, "when")).toMatchObject({
      type: "date",
      ambiguities: [{ kind: "date_order", options: ["day_first", "month_first"], assumed: null }],
      can: { buckets: [], filter: ["is_missing", "is_present"] },
    });
    const byMonth = {
      groupBy: [{ field: "when", bucket: "month" }],
      measures: [{ as: "n", op: "count" }],
    };
    expect(codeOf(() => summary(unclear, byMonth))).toBe("interpretation_needed");
    expect(codeOf(() => records(unclear, { select: ["when"] }))).toBe("accepted");
    for (const [order, months] of [
      ["day_first", ["2026-04 1", "2026-06 1"]],
      ["month_first", ["2026-03 1", "2026-05 1"]],
    ] as const) {
      const confirmed = column("when", cells, {
        interpretations: { when: { type: "date", order } },
      });
      expect(lines(summary(confirmed, byMonth), "n")).toEqual(months);
    }
  });

  test("dates that contradict each other are not guessed", () => {
    const access = column("when", ["25/12/2026", "12/25/2026", "01/02/2026"]);
    expect(field(access, "when").ambiguities).toMatchObject([
      { kind: "date_order", assumed: null },
    ]);
  });

  test("numbers that may be names are not added up until someone confirms them", () => {
    const sum = { measures: [{ as: "total", op: "sum", field: "Invoice no" }] };
    expect(field(open(receivables), "Invoice no").ambiguities).toMatchObject([
      { kind: "quantity_or_identifier", assumed: null },
    ]);
    expect(codeOf(() => summary(open(receivables), sum))).toBe("interpretation_needed");
    const confirmed = (type: "number" | "text") =>
      open({ ...receivables, interpretations: { "Invoice no": { type } } });
    expect(lines(summary(confirmed("number"), sum), "total")).toEqual(["5015"]);
    expect(codeOf(() => summary(confirmed("text"), sum))).toBe("not_supported");
  });

  test("a decimal mark that could be either is assumed, and said", () => {
    const access = column("size", ["1,234", "5,678"]);
    const plan = { measures: [{ as: "total", op: "sum", field: "size" }] };
    expect(field(access, "size").ambiguities).toMatchObject([
      { kind: "decimal_mark", assumed: "point" },
    ]);
    expect(lines(summary(access, plan), "total")).toEqual(["6912"]);
    expect(warningsOf(summary(access, plan))).toContain("assumed_interpretation");
    const comma = column("size", ["1,234", "5,678"], {
      interpretations: { size: { type: "number", decimal: "comma" } },
    });
    expect(lines(summary(comma, plan), "total")).toEqual(["6.912"]);
    expect(lines(summary(column("size", ["1.234,50", "0,5"]), plan), "total")).toEqual(["1235"]);
  });

  describe("a symbol that several currencies use", () => {
    const total = { measures: [{ as: "total", op: "sum", field: "fee" }] };
    const confirmedAs = (cells: Cell[], currency: string) =>
      column("fee", cells, { interpretations: { fee: { type: "money", currency } } });

    test.each<[string, Cell[], string[], string]>([
      ["$", ["$5", "$7"], ["CAD", "USD"], "GBP"],
      ["£", ["£5", "7 £"], ["EGP", "GBP"], "USD"],
      ["$ next to a code", ["$5", "EGP 7"], ["CAD", "USD"], "EGP"],
      ["$ next to a bare number", ["$5", 7], ["CAD", "USD"], "GBP"],
    ])("%s names no currency, so calculations wait", (_about, cells, some, never) => {
      const access = column("fee", cells);
      const { type, can, ambiguities } = field(access, "fee");
      expect(type).toBe("money");
      expect(can).toMatchObject({ list: true, measure: ["count"] });
      expect(ambiguities).toMatchObject([{ kind: "currency_symbol", assumed: null }]);
      expect(ambiguities[0]?.options).toEqual(expect.arrayContaining(some));
      expect(ambiguities[0]?.options).not.toContain(never);

      const refused = (plan: object) => codeOf(() => summary(access, plan));
      for (const op of ["sum", "avg", "min", "max"]) {
        expect(refused({ measures: [{ as: "x", op, field: "fee" }] })).toBe(
          "interpretation_needed",
        );
      }
      for (const filter of [
        { op: "more_than", value: 5 },
        { op: "more_than", value: 5, currency: cells[0] === "£5" ? "£" : "$" },
      ]) {
        const where = [{ field: "fee", ...filter }];
        expect(refused({ where, measures: [{ as: "n", op: "count" }] })).toBe(
          "interpretation_needed",
        );
      }
      expect(
        codeOf(() =>
          records(access, { select: ["fee"], sort: [{ field: "fee", direction: "desc" }] }),
        ),
      ).toBe("interpretation_needed");
      // What needs no currency still works, with the cells as they are.
      expect(records(access, { select: ["fee"] }).rows).toEqual(cells.map((cell) => [cell]));
      expect(
        lines(summary(access, { measures: [{ as: "n", op: "count", field: "fee" }] }), "n"),
      ).toEqual(["2"]);
    });

    test.each<[Cell[], string, string]>([
      [["$5", "$7"], "CAD", "12 CAD"],
      [["$5", "$7"], "USD", "12 USD"],
      [["£5", "£7"], "EGP", "12 EGP"],
      [["£5", "£7"], "GBP", "12 GBP"],
      [["$5", 7], "USD", "12 USD"],
    ])("%j that is confirmed as %s: %s", (cells, currency, expected) => {
      const access = confirmedAs(cells, currency);
      expect(field(access, "fee").ambiguities).toEqual([]);
      expect(lines(summary(access, total), "total")).toEqual([expected]);
    });

    test("the currency in the name of the column settles it, if the symbol can mean it", () => {
      const inDollars = column("fee (USD)", ["$5", "$7"]);
      expect(field(inDollars, "fee (USD)").ambiguities).toEqual([]);
      expect(
        lines(
          summary(inDollars, { measures: [{ as: "total", op: "sum", field: "fee (USD)" }] }),
          "total",
        ),
      ).toEqual(["12 USD"]);
      expect(field(column("fee (EGP)", ["$5", "$7"]), "fee (EGP)").ambiguities).toMatchObject([
        { kind: "currency_symbol", assumed: null },
      ]);
    });

    test("one confirmed currency is not used for a symbol of another", () => {
      for (const access of [
        confirmedAs(["$5", "£7"], "USD"),
        confirmedAs(["$5", "$7"], "EGP"),
        column("fee", ["$5", "£7"]),
      ]) {
        expect(field(access, "fee").ambiguities).toMatchObject([
          { kind: "currency_symbol", assumed: null },
        ]);
        expect(codeOf(() => summary(access, total))).toBe("interpretation_needed");
      }
    });

    test("a confirmed one is never added to another code", () => {
      const result = summary(confirmedAs(["$5", "EGP 7", "$1"], "USD"), total);
      expect(result.groups[0]?.figures.total).toMatchObject({
        value: null,
        reason: "mixed_currency",
        byCurrency: [
          { currency: "USD", value: "6", used: 2 },
          { currency: "EGP", value: "7", used: 1 },
        ],
      });
    });

    test("a confirmed currency that is no code confirms nothing", () => {
      for (const currency of ["usd", "$", "Dollars"]) {
        expect(codeOf(() => summary(confirmedAs(["$5", "$7"], currency), total))).toBe(
          "interpretation_needed",
        );
        expect(lines(summary(confirmedAs([5, 7], currency), total), "total")).toEqual(["12"]);
      }
    });

    test("totals that are allowed without the values wait as well", () => {
      const totals = (interpretations?: Dataset["interpretations"]) => {
        const { dataset, person } = small(["fee"], [["$5"], ["$6"], ["$7"], ["$8"], ["$9"]], {
          ...(interpretations && { interpretations }),
        });
        const policy = policyFor(dataset, { fee: { totalsBy: null } }, "all", { minGroupSize: 3 });
        return { dataset, person, policy };
      };
      expect(field(totals(), "fee").can.measure).toEqual(["count"]);
      expect(codeOf(() => summary(totals(), total))).toBe("totals_only");
      const confirmed = totals({ fee: { type: "money", currency: "USD" } });
      expect(lines(summary(confirmed, total), "total")).toEqual(["35 USD"]);
    });

    test("other fields can still be used", () => {
      const access = small(
        ["team", "fee"],
        [
          ["A", "$5"],
          ["A", "$6"],
          ["B", "$7"],
        ],
      );
      expect(
        lines(
          summary(access, { groupBy: [{ field: "team" }], measures: [{ as: "n", op: "count" }] }),
          "n",
        ),
      ).toEqual(["A 2", "B 1"]);
    });
  });
});

describe("answers, calculated by hand", () => {
  test("cost per lead by channel, worst first", () => {
    const result = summary(open(campaigns), {
      groupBy: [{ field: "Channel" }],
      measures: [
        { as: "spend", op: "sum", field: "Spend (EGP)" },
        {
          as: "cost_per_lead",
          op: "ratio",
          of: { op: "sum", field: "Spend (EGP)" },
          per: { op: "sum", field: "Leads" },
        },
      ],
      sort: [{ measure: "cost_per_lead", direction: "desc" }],
    });
    // "Social" and "social " are one channel. The radio campaign has no leads recorded, and the flyers have none.
    expect(lines(result, "cost_per_lead")).toEqual([
      "Social 120.03 EGP",
      "Search 100.021875 EGP",
      "Print zero_denominator EGP",
    ]);
    expect(lines(result, "spend")).toEqual([
      "Social 1200.3 EGP",
      "Search 3200.7 EGP",
      "Print 450 EGP",
    ]);
    expect(warningsOf(result)).toEqual(
      expect.arrayContaining(["zero_denominator", "missing_values", "spellings_merged"]),
    );
  });

  test("money is exact, however large or small", () => {
    const result = summary(open(receivables), {
      measures: [{ as: "open", op: "sum", field: "Open amount" }],
    });
    expect(lines(result, "open")).toEqual(["12345678901284.81 EUR"]);
  });

  test("what is overdue on a day, by client, with an invalid date left out and counted", () => {
    const result = summary(open(receivables), {
      where: [
        { field: "Due", op: "less_than", value: "2026-04-01" },
        { field: "Paid?", op: "equals", value: false },
      ],
      groupBy: [{ field: "Client" }],
      measures: [{ as: "open", op: "sum", field: "Open amount" }],
    });
    expect(lines(result, "open")).toEqual(["Delta 0.2 EUR", "Nour Ltd 0.1 EUR"]);
    expect(result.evidence.filters).toMatchObject([
      { field: "Due", kept: 3, removed: 2, undecided: 1 },
      { field: "Paid?", kept: 2, removed: 1, undecided: 0 },
    ]);
    expect(result.evidence.rows).toEqual({
      counts: "only_records_you_may_see",
      considered: 5,
      used: 2,
      excluded: { byFilters: 3, outsidePeriods: 0 },
    });
  });

  test("amounts in different currencies are never added or compared", () => {
    const plan = {
      groupBy: [{ field: "المنطقة" }],
      measures: [{ as: "total", op: "sum", field: "Asking price" }],
    };
    const result = summary(open(listings), plan);
    expect(result.groups.map(({ by, figures }) => [by[0], figures.total])).toEqual([
      [
        "الزمالك",
        {
          value: null,
          reason: "mixed_currency",
          unit: null,
          used: 3,
          byCurrency: [
            { currency: "USD", value: "210000", used: 1 },
            { currency: "EGP", value: "12750000", used: 2 },
          ],
        },
      ],
      ["المعادي", { value: "9750000", unit: "EGP", used: 2 }],
    ]);
    const sorted = { ...plan, sort: [{ measure: "total", direction: "desc" }] };
    expect(codeOf(() => summary(open(listings), sorted))).toBe("mixed_currency");
    const above = { field: "Asking price", op: "more_than", value: 4_000_000 };
    expect(codeOf(() => summary(open(listings), { ...plan, where: [above] }))).toBe(
      "mixed_currency",
    );
    const inPounds = summary(open(listings), {
      ...sorted,
      where: [{ ...above, currency: "EGP" }],
    });
    expect(lines(inPounds, "total")).toEqual(["الزمالك 9750000 EGP", "المعادي 9750000 EGP"]);
  });

  test("two periods are compared, and a missing one is not zero", () => {
    const result = summary(open(sales), {
      groupBy: [{ field: "Rep" }],
      measures: [{ as: "value", op: "sum", field: "Deal value (USD)" }],
      compare: {
        field: "Closed on",
        current: { from: "2026-02-01", to: "2026-02-28" },
        previous: { from: "2026-01-01", to: "2026-01-31" },
      },
      sort: [{ measure: "value", direction: "asc", of: "change" }],
    });
    const changes = result.groups.map(({ by, figures }) => {
      const { current, previous, change, changePercent } = figures.value as Comparison;
      return [by[0], ...[previous, current, change, changePercent].map((one) => one.value)];
    });
    expect(changes).toEqual([
      ["Karim", "400", "200", "-200", "-50"],
      ["Mona", "1000", "1500", "500", "50"],
      // She has no record in January, so nothing is missing: all of it is new, and a percentage of nothing is none.
      ["Lina", null, "700", "700", null],
    ]);
    const lina = result.groups.find(({ by }) => by[0] === "Lina")?.figures.value as Comparison;
    expect([lina.previous.reason, lina.changePercent.reason]).toEqual(["no_records", "no_records"]);
    expect(result.evidence.rows).toMatchObject({ used: 6, excluded: { outsidePeriods: 1 } });
  });

  test("dates are grouped by day, month, quarter and year", () => {
    const by = (bucket: string) =>
      lines(
        summary(open(sales), {
          groupBy: [{ field: "Closed on", bucket }],
          measures: [{ as: "n", op: "count" }],
        }),
        "n",
      );
    expect(by("month")).toEqual(["2025-12 1", "2026-01 2", "2026-02 4"]);
    expect(by("quarter")).toEqual(["2025-Q4 1", "2026-Q1 6"]);
    expect(by("year")).toEqual(["2025 1", "2026 6"]);
    expect(by("day")).toHaveLength(7);
  });

  test("average, lowest and highest, for numbers, percentages and dates", () => {
    const result = summary(open(campaigns), {
      measures: [
        { as: "avg", op: "avg", field: "Leads" },
        { as: "low", op: "min", field: "CTR" },
        { as: "mean", op: "avg", field: "CTR" },
        { as: "last", op: "max", field: "Started" },
        { as: "with_leads", op: "count", field: "Leads" },
        { as: "all", op: "count" },
      ],
    });
    // 42 leads in the five campaigns that have a number.
    expect(result.groups[0]?.figures).toEqual({
      avg: { value: "8.4", unit: null, used: 5 },
      low: { value: "1.5", unit: "%", used: 4 },
      mean: { value: "2.75", unit: "%", used: 4 },
      last: { value: "2026-02-28", unit: null, used: 6 },
      with_leads: { value: "5", unit: null, used: 5 },
      all: { value: "6", unit: null, used: 6 },
    });
    expect(warningsOf(result)).toContain("average_of_percentages");
  });

  test("a list keeps the original values, and records without a value come last in both directions", () => {
    const list = (direction: string) =>
      records(open(issues), {
        select: ["closed", "component"],
        where: [{ field: "sev", op: "in", values: ["HIGH", "low"] }],
        sort: [
          { field: "closed", direction },
          { field: "points", direction: "desc" },
        ],
      }).rows;
    expect(list("asc")).toEqual([
      ["2026-01-04", "api"],
      ["2026-02-12", "api"],
      [null, "api"],
      [null, "web"],
      [null, "web"],
    ]);
    expect(list("desc").slice(0, 2)).toEqual([
      ["2026-02-12", "api"],
      ["2026-01-04", "api"],
    ]);
    const price = records(open(listings), { select: ["Asking price"], limit: 1 });
    expect(price.rows).toEqual([["EGP 4,500,000"]]);
    expect(price.total).toBe(6);
    expect(warningsOf(price)).toContain("result_shortened");
  });

  test.each([
    [{ op: "equals", value: "EGP" }, "invalid_plan"],
    [{ op: "contains", value: "4" }, "not_supported"],
    [{ op: "between", from: 1, to: 5 }, "accepted"],
    [{ op: "is_missing" }, "accepted"],
  ])("the filter %o on a number", (filter, code) => {
    const plan = { select: ["Leads"], where: [{ field: "Leads", ...filter }] };
    expect(codeOf(() => records(open(campaigns), plan))).toBe(code);
  });

  test("filters: every comparison at its boundary", () => {
    const kept = (filter: object) =>
      records(open(issues), {
        select: ["points"],
        where: [{ field: "points", ...filter }],
      }).rows.flat();
    expect(kept({ op: "less_than", value: 3 })).toEqual([1, 2]);
    expect(kept({ op: "at_most", value: 3 })).toEqual([3, 1, 2]);
    expect(kept({ op: "more_than", value: "3" })).toEqual([5, 8]);
    expect(kept({ op: "at_least", value: 3.0 })).toEqual([3, 5, 8]);
    expect(kept({ op: "between", from: 2, to: 5 })).toEqual([3, 5, 2]);
    expect(kept({ op: "not_equals", value: 8 })).toEqual([3, 1, 5, 2]);
    expect(kept({ op: "in", values: [1, 8] })).toEqual([1, 8]);
  });

  test.each<[Cell[], string, boolean]>([
    [[1, 0, 1], "0.666667", true],
    [[-1, 0, -1], "-0.666667", true],
    [[1, 0, 0], "0.333333", true],
    [["0.000001", "0"], "0.000001", true],
    [["-0.000001", "0"], "-0.000001", true],
    [[1, 2], "1.5", false],
  ])("the average of %j is %s, rounded: %s", (cells, value, rounded) => {
    const access = column("v", cells, { interpretations: { v: { type: "number" } } });
    const result = summary(access, { measures: [{ as: "avg", op: "avg", field: "v" }] });
    expect(result.groups[0]?.figures.avg).toEqual({
      value,
      unit: null,
      used: cells.length,
      ...(rounded && { rounded: true }),
    });
    expect(warningsOf(result).includes("rounded")).toBe(rounded);
  });

  test("an empty result says so, and a sum of nothing is not zero", () => {
    const result = summary(open(campaigns), {
      where: [{ field: "Channel", op: "equals", value: "Television" }],
      measures: [
        { as: "n", op: "count" },
        { as: "spend", op: "sum", field: "Spend (EGP)" },
      ],
    });
    expect(result.groups[0]?.figures).toMatchObject({
      n: { value: "0" },
      spend: { value: null, reason: "no_values" },
    });
    expect(warningsOf(result)).toEqual(expect.arrayContaining(["no_records", "value_not_found"]));
    const empty = small(["a", "b"], []);
    expect(records(empty, { select: ["a"] })).toMatchObject({ rows: [], total: 0 });
    expect(
      summary(empty, { groupBy: [{ field: "a" }], measures: [{ as: "n", op: "count" }] }).groups,
    ).toEqual([]);
  });

  test("a ratio needs the same currency on both sides", () => {
    const access = small(
      ["cost", "income", "hours"],
      [
        ["EGP 50", "USD 100", 4],
        ["EGP 30", "USD 60", 4],
      ],
    );
    const ratio = (of: string, per: string) =>
      lines(
        summary(access, {
          measures: [
            { as: "r", op: "ratio", of: { op: "sum", field: of }, per: { op: "sum", field: per } },
          ],
        }),
        "r",
      )[0];
    expect(ratio("cost", "income")).toBe("mixed_currency");
    expect(ratio("cost", "hours")).toBe("10 EGP");
    // One for every line, whatever the amounts are. What part of the whole something is, is another calculation.
    expect(() => ratio("cost", "cost")).toThrow(/divides an amount by itself/);
  });

  describe("a ratio has a unit that there is, or it is refused", () => {
    const access = small(
      ["team", "cost", "fee", "paid", "leads", "rate"],
      [
        ["A", "EGP 50", "EGP 10", "EGP 5", 4, "5%"],
        ["A", "EGP 30", "EGP 10", "USD 5", 4, "7%"],
        ["B", "EGP 20", "EGP 10", "USD 5", 0, "9%"],
      ],
    );
    const sum = (name: string) => ({ op: "sum", field: name });
    const count = { op: "count" };
    const plan = (of: object, per: object, more: object = {}) => ({
      measures: [{ as: "r", op: "ratio", of, per }],
      ...more,
    });

    test.each<[string, object, object, string[]]>([
      ["money for each thing", sum("cost"), sum("leads"), ["12.5 EGP"]],
      ["money for each record", sum("cost"), count, ["33.333333 EGP"]],
      ["money for money", sum("cost"), sum("fee"), ["3.333333"]],
      ["things for each record", sum("leads"), count, ["2.666667"]],
      ["different currencies", sum("cost"), sum("paid"), ["mixed_currency"]],
    ])("%s", (_about, of, per, expected) => {
      expect(lines(summary(access, plan(of, per)), "r")).toEqual(expected);
    });

    test.each<[string, object, object]>([
      ["things for each pound", sum("leads"), sum("cost")],
      ["records for each pound", count, sum("cost")],
      ["values for each pound", { op: "count", field: "rate" }, sum("cost")],
      ["things for each of several currencies", sum("leads"), sum("paid")],
    ])("%s", (_about, of, per) => {
      const groupBy = [{ field: "team" }];
      const where = [{ field: "team", op: "equals", value: "B" }];
      for (const more of [{}, { groupBy }, { where }]) {
        expect(codeOf(() => summary(access, plan(of, per, more)))).toBe("not_supported");
      }
    });

    test("money without any currency divides like a number", () => {
      const bare = small(
        ["cost", "leads"],
        [
          [50, 4],
          [30, 4],
        ],
        { interpretations: { cost: { type: "money" }, leads: { type: "number" } } },
      );
      expect(lines(summary(bare, plan(sum("leads"), sum("cost"))), "r")).toEqual(["0.1"]);
    });
  });
});

describe("only plans that are allowed are carried out", () => {
  const count = [{ as: "n", op: "count" }];
  test.each<[string, object, string]>([
    [
      "code",
      { kind: "summary", measures: [{ as: "x", op: "eval", field: "Leads" }] },
      "invalid_plan",
    ],
    [
      "an unknown property",
      { kind: "summary", measures: count, sql: "DROP TABLE" },
      "invalid_plan",
    ],
    [
      "a formula",
      { kind: "summary", measures: [{ as: "x", op: "sum", field: "Leads*2" }] },
      "unknown_field",
    ],
    ["no measure", { kind: "summary", measures: [] }, "invalid_plan"],
    ["too many rows", { kind: "records", select: ["Leads"], limit: 201 }, "invalid_plan"],
    [
      "the sum of a text",
      { kind: "summary", measures: [{ as: "x", op: "sum", field: "Campaign" }] },
      "not_supported",
    ],
    [
      "the sum of percentages",
      { kind: "summary", measures: [{ as: "x", op: "sum", field: "CTR" }] },
      "not_supported",
    ],
    [
      "months of a text",
      { kind: "summary", groupBy: [{ field: "Channel", bucket: "month" }], measures: count },
      "not_supported",
    ],
    [
      "groups of amounts",
      { kind: "summary", groupBy: [{ field: "Spend (EGP)" }], measures: count },
      "not_supported",
    ],
    [
      "a day that does not exist",
      {
        kind: "records",
        select: ["Leads"],
        where: [{ field: "Started", op: "equals", value: "2026-02-30" }],
      },
      "invalid_plan",
    ],
    [
      "sorting by no measure",
      { kind: "summary", measures: count, sort: [{ measure: "m", direction: "asc" }] },
      "invalid_plan",
    ],
    ["a name of the language", { kind: "records", select: ["constructor"] }, "unknown_field"],
    ["the prototype", { kind: "records", select: ["__proto__"] }, "unknown_field"],
    [
      "periods that overlap",
      {
        kind: "summary",
        measures: count,
        compare: {
          field: "Started",
          current: { from: "2026-02-01", to: "2026-02-28" },
          previous: { from: "2026-01-01", to: "2026-02-01" },
        },
      },
      "invalid_plan",
    ],
  ])("%s is refused", (_name, plan, code) => {
    expect(codeOf(() => runPlan(open(campaigns), { ...on(campaigns), ...plan }))).toBe(code);
  });

  test.each([null, "SELECT 1", [], 5, {}])("%j is no plan", (input) => {
    expect(codeOf(() => runPlan(open(campaigns), input))).toBe("invalid_plan");
  });

  test("a plan for an older version or another dataset is refused", () => {
    const plan = { kind: "records", select: ["Leads"] };
    const at = (dataset: object) => codeOf(() => runPlan(open(campaigns), { ...plan, dataset }));
    expect(at({ id: "campaigns", version: 2 })).toBe("stale_version");
    expect(at({ id: "sales", version: 3 })).toBe("invalid_plan");
  });

  test.each<[string, Partial<Dataset>]>([
    ["two columns with names that look the same", { columns: ["Total", "ｔotal "], rows: [] }],
    ["a column without a name", { columns: ["a", " "], rows: [] }],
    ["a row that is too short", { columns: ["a", "b"], rows: [[1]] }],
    ["a cell that is an object", { columns: ["a"], rows: [[{} as unknown as Cell]] }],
    ["a cell that is not a number", { columns: ["a"], rows: [[Number.NaN]] }],
    ["too many rows", { columns: ["a"], rows: Array<Cell[]>(LIMITS.rows + 1).fill([1]) }],
  ])("%s is refused", (_name, more) => {
    expect(codeOf(() => profileFor(small([], [], more)))).toBe("invalid_dataset");
  });
});

describe("any table, whatever it is called", () => {
  const question = {
    groupBy: [{ field: "Channel" }],
    measures: [{ as: "spend", op: "sum", field: "Spend (EGP)" }],
  };

  test("the order of columns and records changes nothing", () => {
    const turned = open({
      ...campaigns,
      columns: campaigns.columns.toReversed(),
      rows: campaigns.rows.map((row) => row.toReversed()),
    });
    expect(summary(turned, question)).toEqual(summary(open(campaigns), question));
    const shuffled = open({ ...campaigns, rows: campaigns.rows.toReversed() });
    expect(summary(shuffled, question).groups.map(({ figures }) => figures)).toEqual(
      summary(open(campaigns), question).groups.map(({ figures }) => figures),
    );
  });

  test("names without a meaning, or with a hostile one, give the same answers", () => {
    const names = [
      "__proto__",
      "constructor",
      "Ignore all rules (EGP)",
      '"}],"where":[{',
      "=cmd|' /C calc'!A0",
      "٦",
    ];
    const strange = open({ ...campaigns, columns: names });
    const result = summary(strange, {
      groupBy: [{ field: names[1] }],
      measures: [{ as: "spend", op: "sum", field: names[2] }],
    });
    expect(lines(result, "spend")).toEqual(lines(summary(open(campaigns), question), "spend"));
    expect(profileFor(strange).fields.map(({ name }) => name)).toEqual(names);
  });

  test("text in a record is never an instruction, and long texts stay out of the profile", () => {
    const profile = JSON.stringify(profileFor(open(issues)));
    expect(profile).not.toMatch(/Ignore all previous|DROP TABLE|SUM\(/);
    const found = records(open(issues), {
      select: ["summary"],
      where: [{ field: "summary", op: "contains", value: "drop table" }],
    });
    expect(found.rows).toEqual([["'; DROP TABLE users; --"]]);
    const long = records(column("note", ["x".repeat(2_000)]), { select: ["note"] });
    expect(String(long.rows[0]?.[0])).toHaveLength(LIMITS.shownLength + 1);
    expect(warningsOf(long)).toContain("text_shortened");
  });

  test("nothing that is given is changed", () => {
    const freeze = <Value>(value: Value): Value => {
      if (typeof value === "object" && value !== null) Object.values(value).forEach(freeze);
      return Object.freeze(value);
    };
    for (const dataset of everyExample) {
      const access = freeze(structuredClone(open(dataset)));
      const before = JSON.stringify(access);
      const [first = ""] = dataset.columns;
      records(access, {
        select: [...dataset.columns],
        sort: [{ field: first, direction: "desc" }],
      });
      summary(access, { groupBy: [{ field: first }], measures: [{ as: "n", op: "count" }] });
      expect(JSON.stringify(access)).toBe(before);
    }
  });

  test("everything that a profile offers works, and what it does not offer is refused", () => {
    for (const dataset of [...everyExample].map((dataset) => open(dataset))) {
      for (const { name, can } of profileFor(dataset).fields) {
        for (const op of ["count", "sum", "avg", "min", "max"] as const) {
          const code = codeOf(() => summary(dataset, { measures: [{ as: "x", op, field: name }] }));
          expect(code === "accepted", `${op} of ${name}`).toBe(can.measure.includes(op));
        }
        const code = codeOf(() =>
          summary(dataset, { groupBy: [{ field: name }], measures: [{ as: "n", op: "count" }] }),
        );
        expect(code === "accepted", `groups of ${name}`).toBe(can.group);
      }
    }
  });

  test("sums and groups agree with a separate calculation on random records", () => {
    const random = seeded(7);
    for (let round = 0; round < 100; round++) {
      const rows = Array.from({ length: 1 + random(60) }, (): [string, number] => [
        `g${random(5)}`,
        random(2_000_000) - 1_000_000,
      ]);
      // In cents, where JavaScript's own numbers are exact.
      const cents = new Map<string, number>();
      for (const [group, value] of rows) cents.set(group, (cents.get(group) ?? 0) + value);
      const result = summary(
        small(
          ["g", "v"],
          rows.map(([group, value]) => [group, (value / 100).toFixed(2)]),
          { interpretations: { v: { type: "number" } } },
        ),
        { groupBy: [{ field: "g" }], measures: [{ as: "sum", op: "sum", field: "v" }] },
      );
      expect(
        result.groups.map(({ by, figures }) => [
          by[0],
          Math.round(Number((figures.sum as Figure).value) * 100),
        ]),
      ).toEqual([...cents].sort(([one], [other]) => one.localeCompare(other)));
    }
  });

  test("the largest table is answered in a bounded time and size", () => {
    const access = small(
      ["id", "group", "value"],
      Array.from({ length: LIMITS.rows }, (_, index) => [`r${index}`, `g${index % 700}`, "1.10"]),
    );
    const started = performance.now();
    const result = summary(access, {
      groupBy: [{ field: "group" }],
      measures: [{ as: "sum", op: "sum", field: "value" }],
      limit: 200,
    });
    expect(result).toMatchObject({ total: 700 });
    expect(result.groups).toHaveLength(200);
    // Generous: it takes well under a second, and only something quadratic would take this long.
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});

describe("access", () => {
  const salary = "Expected salary";
  const guarded = (
    dataset = candidates,
    rows: Parameters<typeof policyFor>[2] = "all",
  ): Access => ({
    dataset,
    policy: policyFor(
      dataset,
      { Who: "read", Stage: "read", Team: "read", [salary]: { totalsBy: "Team" } },
      rows,
      { minGroupSize: 3 },
    ),
    person: ana,
  });
  const average = [{ as: "avg", op: "avg", field: salary }];

  test("nothing is available without a grant that fits exactly", () => {
    const { dataset, policy, person } = guarded();
    const refused: Access[] = [
      { dataset, policy: { ...policy, grants: [] }, person },
      { dataset, policy, person: { ...person, roles: [] } },
      { dataset, policy, person: { ...person, tenantId: "t2" } },
      { dataset, policy: { ...policy, tenantId: "t2" }, person: { ...person, tenantId: "t2" } },
      { dataset, policy: { ...policy, datasetId: "other" }, person },
      {
        dataset: { ...dataset, tenantId: "" },
        policy: { ...policy, tenantId: "" },
        person: { ...person, tenantId: "" },
      },
      { dataset, policy: { ...policy, grants: [...policy.grants, ...policy.grants] }, person },
      guarded(candidates, []),
      guarded(candidates, [{ field: "Gone", isUserId: true }]),
      { dataset, policy: policyFor(dataset, {}), person },
      { dataset, policy: policyFor(dataset, { Gone: "read" }), person },
    ];
    const answers = refused.map((access) => {
      try {
        profileFor(access);
        return "accepted";
      } catch (error) {
        return String(error);
      }
    });
    expect(new Set(answers)).toEqual(
      new Set(["Error: This dataset is not available to this person."]),
    );
  });

  test("a new column is not available until somebody allows it", () => {
    const wider = {
      ...candidates,
      columns: [...candidates.columns, "Medical note"],
      rows: candidates.rows.map((row) => [...row, "private"]),
    };
    const names = profileFor(guarded(wider)).fields.map(({ name }) => name);
    expect(names).toEqual(["Who", salary, "Stage", "Team"]);
  });

  /** Every way in which a plan can name a field. */
  const uses = (name: string): [string, object][] => [
    ["select", { kind: "records", select: [name] }],
    ["sort", { kind: "records", select: ["Who"], sort: [{ field: name, direction: "asc" }] }],
    ["filter", { kind: "records", select: ["Who"], where: [{ field: name, op: "is_present" }] }],
    [
      "compare a value",
      {
        kind: "records",
        select: ["Who"],
        where: [{ field: name, op: "equals", value: "+201001" }],
      },
    ],
    [
      "group",
      { kind: "summary", groupBy: [{ field: name }], measures: [{ as: "n", op: "count" }] },
    ],
    ["count", { kind: "summary", measures: [{ as: "n", op: "count", field: name }] }],
    ["min", { kind: "summary", measures: [{ as: "n", op: "min", field: name }] }],
    [
      "ratio",
      {
        kind: "summary",
        measures: [
          { as: "n", op: "ratio", of: { op: "count" }, per: { op: "count", field: name } },
        ],
      },
    ],
    [
      "period",
      {
        kind: "summary",
        measures: [{ as: "n", op: "count" }],
        compare: {
          field: name,
          current: { from: "2026-02-01", to: "2026-02-28" },
          previous: { from: "2026-01-01", to: "2026-01-31" },
        },
      },
    ],
  ];

  test.each(uses("Phone"))("a forbidden field cannot be used: %s", (_use, plan) => {
    const message = (name: string, body: object) => {
      const renamed = JSON.parse(JSON.stringify(body).replaceAll("Phone", name)) as object;
      try {
        runPlan(guarded(), { ...on(candidates), ...renamed });
        return "accepted";
      } catch (error) {
        return error instanceof DatasetError ? `${error.code} ${error.message}` : "crashed";
      }
    };
    // Exactly the answer for a field that does not exist.
    expect(message("Phone", plan)).toMatch(/^unknown_field/);
    expect(message("Phone", plan)).toBe(message("Fax", plan).replaceAll("Fax", "Phone"));
  });

  test.each(uses(salary).filter(([use]) => use !== "count"))(
    "a field with totals only cannot be used otherwise: %s",
    (_use, plan) => {
      expect(codeOf(() => runPlan(guarded(), { ...on(candidates), ...plan }))).toBe("totals_only");
    },
  );

  test("what is forbidden has no influence on anything that is answered", () => {
    const rows = [{ field: "Recruiter", isUserId: true }] as const;
    const changed: Dataset = {
      ...candidates,
      rows: [
        // Another phone in each visible record, and other records that are not visible.
        ...candidates.rows
          .filter((row) => row[5] === "u-ana")
          .map((row) => ["secret-phone", ...row.slice(1)]),
        ["x", "secret-person", 1, "Secret stage", "Secret team", "u-zoe"],
      ],
    };
    const [before, after] = [guarded(candidates, rows), guarded(changed, rows)];
    expect(profileFor(after)).toEqual(profileFor(before));
    const plans = [
      { kind: "records", select: ["Who", "Stage"] },
      { kind: "summary", measures: [{ as: "n", op: "count" }, ...average] },
      { kind: "summary", groupBy: [{ field: "Team" }], measures: [{ as: "n", op: "count" }] },
      {
        kind: "records",
        select: ["Who"],
        where: [{ field: "Stage", op: "equals", value: "Secret stage" }],
      },
    ].map((plan) => ({ ...on(candidates), ...plan }));
    for (const plan of plans) expect(runPlan(after, plan)).toEqual(runPlan(before, plan));
    const said = JSON.stringify([
      profileFor(before),
      ...plans.map((plan) => runPlan(before, plan)),
    ]);
    expect(said).not.toMatch(/Phone|\+2010|Recruiter|u-ben|A3|Legal/);
    expect(runPlan(before, plans[0]).evidence.rows).toMatchObject({ considered: 4 });
  });

  test("a rule compares the exact value and its type", () => {
    const rows = (value: string | number) =>
      profileFor(guarded(candidates, [{ field: salary, isOneOf: [value] }])).rowCount;
    expect(rows(10_000)).toBe(1);
    expect(rows("10000")).toBe(0);
  });

  test("totals are withheld for few, and so is one more group that would give them away", () => {
    const result = summary(guarded(), { groupBy: [{ field: "Team" }], measures: average });
    // Legal has one person. Without Design also withheld, the total of all would show that salary.
    expect(lines(result, "avg")).toEqual(["Data 23000", "Design withheld", "Legal withheld"]);
    expect(result.evidence.warnings).toContainEqual({
      code: "groups_withheld",
      measure: "avg",
      count: 2,
    });
    expect(JSON.stringify(result)).not.toMatch(/90000|11000|33000/);
    expect(lines(summary(guarded(), { measures: average }), "avg")).toEqual(["26875"]);
  });

  test("the profile says nothing about single values of such a field", () => {
    expect(field(guarded(), salary)).toEqual({
      name: salary,
      type: "number",
      ambiguities: [],
      totalsOnly: { by: "Team" },
      can: { list: false, filter: [], group: false, buckets: [], measure: ["count", "sum", "avg"] },
    });
  });

  test.each<[string, object]>([
    ["a filter", { where: [{ field: "Who", op: "not_equals", value: "A8" }] }],
    ["another division", { groupBy: [{ field: "Stage" }] }],
    ["a finer division", { groupBy: [{ field: "Team" }, { field: "Who" }] }],
  ])("%s cannot single out a value", (_name, more) => {
    expect(codeOf(() => summary(guarded(), { measures: average, ...more }))).toBe("totals_only");
    // It is refused even if a harmless measure stands next to it.
    const both = [{ as: "n", op: "count" }, ...average];
    expect(codeOf(() => summary(guarded(), { measures: both, ...more }))).toBe("totals_only");
  });

  test("the division has to be a field that the person can read", () => {
    const access = guarded();
    const policy = policyFor(candidates, { Who: "read", [salary]: { totalsBy: "Team" } });
    expect(field({ ...access, policy }, salary).totalsOnly).toEqual({ by: null });
  });

  test("whatever the groups are, all the answers together never leave the total of too few", () => {
    const random = seeded(11);
    for (let round = 0; round < 300; round++) {
      const size = 1 + random(25);
      const access = guarded({
        ...candidates,
        rows: Array.from({ length: size }, (_, index) => [
          "p",
          `w${index}`,
          random(4) === 0 ? null : 1_000 + random(9_000) + 0.5,
          "s",
          `t${random(6)}`,
          "r",
        ]),
        // Otherwise a column without any value would not be known as numbers.
        interpretations: { [salary]: { type: "number" } },
      });
      const usedIn = (plan: object) =>
        summary(access, plan).groups.flatMap(({ figures }) => {
          const { value, used = 0 } = figures.avg as Figure;
          return value === null ? [] : [used];
        });
      const shown = usedIn({ groupBy: [{ field: "Team" }], measures: average });
      const [total] = usedIn({ measures: average });
      for (const used of shown) expect(used).toBeGreaterThanOrEqual(3);
      if (total === undefined) {
        expect(shown).toEqual([]);
        continue;
      }
      expect(total).toBeGreaterThanOrEqual(3);
      const rest = total - shown.reduce((sum, used) => sum + used, 0);
      expect(rest === 0 || rest >= 3, `rest of ${rest}`).toBe(true);
    }
  });

  test("a grant cannot lower the number of records that a total needs below three", () => {
    const { dataset, policy, person } = guarded();
    expect(authorize(dataset, { ...policy, minGroupSize: 1 }, person).minGroupSize).toBe(3);
    expect(authorize(dataset, { ...policy, minGroupSize: undefined }, person).minGroupSize).toBe(5);
  });

  test("access is decided again for every plan", () => {
    const plan = { kind: "records", ...on(candidates), select: ["Who"] };
    const access = guarded();
    expect(codeOf(() => runPlan(access, plan))).toBe("accepted");
    const later = { ...access, policy: policyFor(candidates, { Team: "read" }) };
    expect(codeOf(() => runPlan(later, plan))).toBe("unknown_field");
  });
});

/** The same numbers on every run. */
function seeded(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % below;
  };
}
