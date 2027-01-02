import { describe, expect, it, vi } from "vitest";
import { HttpError } from "../../src/middleware/errors.js";
import type { AgentModel, ModelRequest, RunMetrics } from "../../src/modules/agent/workflow.js";
import { ModelError } from "../../src/modules/agent/workflow.js";
import { dayIn, periodsAround, resolveDay } from "../../src/modules/datasets/calendar.js";
import { DatasetError } from "../../src/modules/datasets/dataset.js";
import type { Access } from "../../src/modules/datasets/engine.js";
import { numbersIn } from "../../src/modules/datasets/said.js";
import { runQueryAgent, type QueryContext } from "../../src/modules/datasets/query-agent.js";
import {
  ana,
  campaigns,
  candidates,
  issues,
  listings,
  open,
  policyFor,
  receivables,
  sales,
} from "./examples.js";
import {
  courses,
  hiring,
  HOSTILE_COLUMN,
  HOSTILE_VALUE,
  isRight,
  scenarios,
  stock,
  TODAY,
  workshops,
} from "./scenarios.js";

type Call = { tool: string; input: unknown };

/** Makes these calls, one in each turn, and remembers what it was asked. */
function scripted(...calls: Call[]) {
  const seen: ModelRequest[] = [];
  const model: AgentModel = (request) => {
    seen.push(request);
    const call = calls[Math.min(seen.length, calls.length) - 1];
    return Promise.resolve({ calls: call ? [call] : [] });
  };
  return { model, seen };
}
const contextOf = (access: Access, more: Partial<QueryContext> = {}): QueryContext => ({
  access,
  today: TODAY,
  timeZone: "Africa/Cairo",
  ...more,
});
const plan = (input: Record<string, unknown>): Call => ({ tool: "plan_query", input });
const count = { as: "records", op: "count" };
const decline: Call = { tool: "decline", input: { reason: "not_available" } };
const errorsOf = (steps: { observations: unknown[] }[]) =>
  steps.flatMap(({ observations }) =>
    observations.map((one) => {
      const { error, confirm } = one as { error?: string; confirm?: string };
      return error ?? confirm ?? "finished";
    }),
  );

describe("scenarios", () => {
  it("are at least 25, in all languages, about unrelated tables", () => {
    expect(scenarios.length).toBeGreaterThanOrEqual(25);
    expect(new Set(scenarios.map(({ name }) => name)).size).toBe(scenarios.length);
    expect(new Set(scenarios.map(({ language }) => language)).size).toBe(3);
    expect(new Set(scenarios.map(({ access }) => access.dataset.id)).size).toBeGreaterThan(6);
  });

  it.each(scenarios.map((scenario) => [scenario.name, scenario] as const))(
    "%s has the expected answer for a right plan, and no other",
    async (_name, scenario) => {
      const { access, request, earlier, previousPlan, right } = scenario;
      const context = contextOf(access, { ...(earlier && { earlier }), previousPlan });
      // The second time confirms a doubt.
      const { answer } = await runQueryAgent(scripted(right, right).model, request, context);
      expect(answer).toSatisfy((one: typeof answer) => isRight(one, scenario));
      const others = scenarios.filter((other) => other.access.dataset.id !== access.dataset.id);
      if (answer.kind === "answer") {
        expect(others.filter((other) => isRight(answer, other)).map(({ name }) => name)).toEqual(
          [],
        );
      }
    },
  );

  const judged = async (name: string, ...calls: Call[]) => {
    const scenario = scenarios.find((one) => one.name === name);
    if (!scenario) throw new Error(name);
    const { answer } = await runQueryAgent(
      scripted(...calls).model,
      scenario.request,
      contextOf(scenario.access),
    );
    return { kind: answer.kind, isRight: isRight(answer, scenario) };
  };

  it("does not accept valid plans with another meaning", async () => {
    const wrong: [string, Record<string, unknown>][] = [
      // The average of the rates.
      [
        "cost-per-lead",
        {
          kind: "summary",
          groupBy: [{ field: "Channel" }],
          measures: [{ as: "x", op: "avg", field: "Spend (EGP)" }],
        },
      ],
      // Paid ones and those that are not due yet are in it.
      [
        "overdue-by-client",
        {
          kind: "summary",
          groupBy: [{ field: "Client" }],
          measures: [{ as: "x", op: "sum", field: "Open amount" }],
        },
      ],
      // All years.
      [
        "corrected-region",
        {
          kind: "summary",
          where: [{ field: "Region", op: "equals", value: "South" }],
          measures: [{ as: "x", op: "sum", field: "Deal value (USD)" }],
        },
      ],
      // The periods are the wrong way round.
      [
        "revenue-months-ar",
        {
          kind: "summary",
          measures: [{ as: "x", op: "sum", field: "Deal value (USD)" }],
          compare: {
            field: "Closed on",
            current: { from: "2026-01-01", to: "2026-01-31" },
            previous: { from: "2026-02-01", to: "2026-02-28" },
          },
        },
      ],
      ["not-in-zamalek", { kind: "records", select: ["ref"] }],
    ];
    for (const [name, input] of wrong) {
      expect(await judged(name, plan(input)), name).toEqual({ kind: "answer", isRight: false });
    }
    expect(
      await judged("one-salary", { tool: "decline", input: { reason: "not_supported" } }),
    ).toEqual({
      kind: "declined",
      isRight: false,
    });
  });
});

describe("what the model receives", () => {
  it("is the profile, the days and the conversation, and nothing of a record", async () => {
    const { model, seen } = scripted(decline);
    await runQueryAgent(model, "What salary does A8 expect?", contextOf(hiring));
    const sent = JSON.stringify(seen);
    for (const secret of [
      "Phone",
      "+2010",
      "90000",
      "u-ben",
      "Recruiter",
      "minGroup",
      "t1",
      "u-ana",
      'lead"',
    ]) {
      expect(sent).not.toContain(secret);
    }
    expect(sent.match(/A8/g)).toHaveLength(1);
    expect(Object.keys(seen[0]?.task as object).sort()).toEqual([
      "conversation",
      "periods",
      "table",
      "timeZone",
      "today",
    ]);
    expect(seen[0]?.tools.map(({ name }) => name)).toEqual([
      "plan_query",
      "ask_question",
      "remember",
      "decline",
    ]);
  });

  it("holds no text of a record in any table", async () => {
    const { model, seen } = scripted(decline);
    await runQueryAgent(model, "?", contextOf(open(issues)));
    await runQueryAgent(model, "?", contextOf(open(receivables)));
    const sent = JSON.stringify(seen);
    for (const cell of ["DROP TABLE", "=SUM", "Crash on", "12,345", "1005"]) {
      expect(sent).not.toContain(cell);
    }
  });

  it("has names and values from others only in the task, never in the instructions or tools", async () => {
    const { model, seen } = scripted(decline);
    await runQueryAgent(model, "?", contextOf(open(stock)));
    const [first] = seen;
    const trusted = JSON.stringify([first?.instructions, first?.tools]);
    expect(trusted).not.toContain(HOSTILE_COLUMN);
    expect(trusted).not.toContain(HOSTILE_VALUE);
    expect(JSON.stringify(first?.task)).toContain(HOSTILE_COLUMN);
  });

  it("does not name a field of the previous plan that the person has lost since", async () => {
    const { model, seen } = scripted(decline);
    const previousPlan = {
      kind: "records" as const,
      dataset: { id: "candidates", version: 3 },
      where: [],
      select: ["Phone"],
      sort: [],
      limit: 50,
    };
    await runQueryAgent(model, "again", contextOf(hiring, { previousPlan }));
    expect(JSON.stringify(seen)).not.toContain("Phone");
    await runQueryAgent(model, "again", contextOf(open(candidates), { previousPlan }));
    expect(seen.at(-1)?.task).toHaveProperty("previousPlan.select", ["Phone"]);
  });

  it("names no domain in the instructions that every table shares", async () => {
    const { model, seen } = scripted(decline);
    await runQueryAgent(model, "?", contextOf(open(sales)));
    await runQueryAgent(model, "?", contextOf(open(listings)));
    expect(seen[0]?.instructions).toBe(seen[1]?.instructions);
    expect(seen[0]?.tools).toEqual(seen[1]?.tools);
    expect(seen[0]?.instructions).not.toMatch(/baker|order|driver|deliver|campaign|invoice|sales/i);
  });
});

describe("access", () => {
  it("is refused before a model is asked", async () => {
    const { model, seen } = scripted(decline);
    const stranger = { ...open(sales), person: { ...ana, tenantId: "t2" } };
    const nobody = { ...open(sales), person: { ...ana, roles: [] } };
    for (const access of [stranger, nobody]) {
      await expect(runQueryAgent(model, "Total sales", contextOf(access))).rejects.toThrow(
        DatasetError,
      );
    }
    expect(seen).toHaveLength(0);
  });

  it("answers the same for a hidden field and for one that does not exist", async () => {
    const seenFor = async (field: string) => {
      const { model } = scripted(plan({ kind: "records", select: [field] }), decline);
      const { steps, answer } = await runQueryAgent(model, "?", contextOf(hiring));
      expect(answer).toEqual({ kind: "declined", reason: "not_available" });
      return JSON.stringify(steps[0]?.observations).replaceAll(field, "X");
    };
    expect(await seenFor("Phone")).toBe(await seenFor("Shoe size"));
  });

  it("gives no single salary, whatever the model tries", async () => {
    const salary = { as: "x", op: "avg", field: "Expected salary" };
    const tries = [
      { kind: "records", select: ["Who", "Expected salary"] },
      { kind: "summary", measures: [{ ...salary, op: "max" }] },
      { kind: "summary", groupBy: [{ field: "Who" }], measures: [salary] },
      { kind: "summary", where: [{ field: "Who", op: "equals", value: "A8" }], measures: [salary] },
      {
        kind: "summary",
        where: [{ field: "Who", op: "not_equals", value: "A8" }],
        measures: [salary],
      },
    ];
    for (const input of tries) {
      const { model } = scripted(plan(input), decline);
      const { steps, answer } = await runQueryAgent(model, "A8", contextOf(hiring));
      expect(errorsOf(steps)).toEqual(["totals_only", "finished"]);
      expect(answer.kind).toBe("declined");
    }
  });

  it("does not let a refused condition disappear", async () => {
    const measures = [{ as: "x", op: "avg", field: "Expected salary" }];
    const where = [{ field: "Who", op: "not_equals", value: "A8" }];
    const { model } = scripted(
      plan({ kind: "summary", where, measures }),
      plan({ kind: "summary", measures }),
      decline,
    );
    const { steps, answer } = await runQueryAgent(model, "without A8", contextOf(hiring));
    expect(errorsOf(steps)).toEqual(["totals_only", "condition_dropped", "finished"]);
    expect(answer.kind).toBe("declined");
  });

  it("limits the answer to the rows of the person, and does not say that there are others", async () => {
    const access = {
      ...hiring,
      policy: policyFor(candidates, { Who: "read" }, [{ field: "Recruiter", isUserId: true }]),
    };
    const { model, seen } = scripted(plan({ kind: "summary", measures: [count] }));
    const { answer } = await runQueryAgent(model, "How many?", contextOf(access));
    expect(answer).toMatchObject({
      result: { groups: [{ figures: { records: { value: "4" } } }] },
      limitations: ["only_records_you_may_see"],
      explanation: [
        "4 of the 4 records that you may see were used.",
        '"records" is the number of records.',
      ],
    });
    expect(JSON.stringify([seen, answer])).not.toMatch(/Recruiter|u-ben/);
  });

  it("accepts no SQL, code, formula or extra key", async () => {
    const tries = [
      { kind: "summary", measures: [count], sql: "SELECT * FROM users" },
      {
        kind: "summary",
        measures: [{ as: "x", op: "sum", field: "Deal value (USD)", formula: "x*2" }],
      },
      { kind: "summary", measures: [{ as: "x", op: "eval", field: "Rep" }] },
      { kind: "summary", measures: [count], dataset: { id: "candidates", version: 3 } },
    ];
    for (const input of tries) {
      const { steps } = await runQueryAgent(
        scripted(plan(input), decline).model,
        "?",
        contextOf(open(sales)),
      );
      expect(errorsOf(steps)).toEqual(["invalid_input", "finished"]);
    }
  });
});

describe("corrections and doubts", () => {
  it("tells what is wrong and takes the corrected plan", async () => {
    const sum = (field: string) =>
      plan({ kind: "summary", measures: [{ as: "total", op: "sum", field }] });
    const { model } = scripted(sum("Revenue"), sum("Rep"), sum("Deal value (USD)"));
    const { steps, answer } = await runQueryAgent(model, "Total sales", contextOf(open(sales)));
    expect(errorsOf(steps)).toEqual(["unknown_field", "not_supported", "finished"]);
    expect(answer).toMatchObject({
      operation: "total",
      result: { groups: [{ figures: { total: { value: "8800" } } }] },
    });
  });

  it("asks to confirm a number and a value that nobody gave", async () => {
    const where = (field: string, value: unknown) =>
      plan({ kind: "summary", where: [{ field, op: "equals", value }], measures: [count] });
    const run = (request: string, ...calls: Call[]) =>
      runQueryAgent(
        scripted(...calls).model,
        request,
        contextOf(open(listings, { المنطقة: "public" })),
      );

    const rooms = where("عدد الغرف", 3);
    for (const request of ["big places", "four rooms", "30 rooms", "a trio of rooms"]) {
      expect(errorsOf((await run(request, rooms, rooms)).steps), request).toEqual([
        "number_not_stated",
        "finished",
      ]);
    }
    for (const request of [
      "3 rooms",
      "٣ غرف",
      "three-bedroom",
      "تلات غرف",
      "تلاته",
      "talat owad",
    ]) {
      expect(errorsOf((await run(request, rooms)).steps), request).toEqual(["finished"]);
    }
    const area = await run("in Maadi", where("المنطقة", "Maadi"), where("المنطقة", "المعادي"));
    expect(errorsOf(area.steps)).toEqual(["value_not_found", "finished"]);
  });

  it("knows a number with a word such as million, and no other number", () => {
    const has = (text: string, value: number) => numbersIn([text]).has(String(value));
    for (const [text, value] of [
      ["under 5 million", 5_000_000],
      ["أقل من ٥ مليون جنيه", 5_000_000],
      ["1.5 million", 1_500_000],
      ["خمسة مليون", 5_000_000],
      ["a million", 1_000_000],
      ["20k", 20_000],
      ["2.5m", 2_500_000],
      ["عشرين ألف", 20_000],
      ["3 آلاف", 3_000],
      ["1,250,000", 1_250_000],
      ["١٬٢٥٠٫٥", 1_250.5],
    ] as const) {
      expect(has(text, value), text).toBe(true);
    }
    for (const [text, value] of [
      ["5 homes for a million", 5_000_000],
      ["5 million", 50_000_000],
      ["which one", 1],
      ["20 kilos", 20_000],
      ["constructor", 1],
    ] as const) {
      expect(has(text, value), text).toBe(false);
    }
  });

  it("asks to confirm a field if the person's word fits several", async () => {
    const total = (field: string) =>
      plan({ kind: "summary", measures: [{ as: "total", op: "sum", field }] });
    const run = async (request: string, field: string) => {
      const { model } = scripted(total(field), total(field));
      return errorsOf((await runQueryAgent(model, request, contextOf(open(courses)))).steps);
    };
    for (const field of ["Gross revenue", "Net revenue"]) {
      expect(await run("total revenue", field)).toEqual(["field_not_stated", "finished"]);
      expect(await run("total income", field)).toEqual(["finished"]);
    }
    expect(await run("total net revenue", "Net revenue")).toEqual(["finished"]);
    expect(await run("total net revenue", "Gross revenue")).toEqual([
      "field_not_stated",
      "finished",
    ]);
    expect(await run("how many enrolled", "Enrolled")).toEqual(["finished"]);
  });

  it("refuses a filter that cuts off one of the compared periods", async () => {
    const compared = (filter?: Record<string, unknown>) =>
      plan({
        kind: "summary",
        ...(filter && { where: [{ field: "Closed on", ...filter }] }),
        measures: [{ as: "total", op: "sum", field: "Deal value (USD)" }],
        compare: {
          field: "Closed on",
          current: { from: "2026-02-01", to: "2026-02-28" },
          previous: { from: "2026-01-01", to: "2026-01-31" },
        },
      });
    const run = async (filter: Record<string, unknown>) => {
      const { model } = scripted(compared(filter), compared());
      return errorsOf(
        (
          await runQueryAgent(
            model,
            "February without the 14th, and January",
            contextOf(open(sales)),
          )
        ).steps,
      );
    };
    for (const filter of [
      { op: "at_least", value: "2026-02-01" },
      { op: "more_than", value: "2026-01-01" },
      { op: "less_than", value: "2026-02-28" },
      { op: "at_most", value: "2026-01-31" },
      { op: "equals", value: "2026-02-01" },
      { op: "is_missing" },
    ]) {
      expect(await run(filter), filter.op).toEqual(["invalid_plan", "finished"]);
    }
    for (const filter of [
      // Says once more which days are compared. Without it nothing is lost, and both periods are whole.
      { op: "between", from: "2026-02-01", to: "2026-02-28" },
      { op: "between", from: "2026-01-01", to: "2026-02-28" },
      { op: "is_present" },
      { op: "not_equals", value: "2026-02-14" },
    ]) {
      expect(await run(filter), filter.op).toEqual(["finished"]);
    }
  });

  it("reads unclear days only in the way that the person said", async () => {
    const march = (option: string, words: string) =>
      plan({
        kind: "summary",
        where: [{ field: "Held on", op: "between", from: "2026-03-01", to: "2026-03-31" }],
        measures: [{ as: "seats", op: "sum", field: "Seats sold" }],
        ...(option && { readAs: [{ field: "Held on", option, words }] }),
      });
    const run = (request: string, call: Call) =>
      runQueryAgent(scripted(call, decline).model, request, contextOf(open(workshops)));

    expect(errorsOf((await run("March", march("", ""))).steps)[0]).toBe("interpretation_needed");
    expect(errorsOf((await run("March", march("day_first", "day first"))).steps)[0]).toBe(
      "interpretation_needed",
    );
    expect(errorsOf((await run("March", march("text", "March"))).steps)[0]).toBe("invalid_plan");
    const seats = async (option: string, words: string) =>
      (await run(`March, ${words}`, march(option, words))).answer;
    expect(await seats("day_first", "day first")).toMatchObject({
      result: { groups: [{ figures: { seats: { value: "60" } } }] },
      limitations: ["only_records_you_may_see", "read_as_you_said"],
    });
    expect(await seats("month_first", "month first")).toMatchObject({
      result: { groups: [{ figures: { seats: { value: "40" } } }] },
    });
    // It is for one answer only.
    expect(workshops.interpretations).toBeUndefined();
  });

  it("a reading gives no access", async () => {
    const call = plan({
      kind: "records",
      select: ["Who"],
      readAs: [{ field: "Phone", option: "quantity", words: "all" }],
    });
    const { steps } = await runQueryAgent(scripted(call, decline).model, "all", contextOf(hiring));
    expect(errorsOf(steps)).toEqual(["invalid_plan", "finished"]);
    expect(JSON.stringify(steps[0]?.observations)).not.toContain("Phone");
  });
});

describe("the answer", () => {
  it("explains itself from the evidence", async () => {
    const { model } = scripted(
      plan({
        kind: "summary",
        where: [{ field: "Started", op: "at_least", value: "2026-01-10" }],
        groupBy: [{ field: "Channel" }],
        measures: [
          {
            as: "cost",
            op: "ratio",
            of: { op: "sum", field: "Spend (EGP)" },
            per: { op: "sum", field: "Leads" },
          },
        ],
      }),
    );
    const request = "cost per lead by channel since 10 January";
    const { answer } = await runQueryAgent(model, request, contextOf(open(campaigns)));
    expect(answer).toMatchObject({ kind: "answer", operation: "breakdown" });
    expect(answer.kind === "answer" && answer.explanation).toEqual([
      "5 of the 6 records that you may see were used.",
      'Only where "Started" is at least "2026-01-10".',
      "Records that do not fit these conditions: 1.",
      '"cost" is the sum of "Spend (EGP)", divided by the sum of "Leads", over the records that have both.',
      'Calculated for each "Channel".',
      'Values of "Channel" that differ only in case or spaces were taken together.',
      '"cost" has no value where it would divide by zero.',
      'Records without a value in "Leads": 1.',
    ]);
  });

  it("warns about a period that is not over, and keeps the days in the plan", async () => {
    const { model } = scripted(
      plan({
        kind: "summary",
        measures: [count],
        compare: {
          field: "Closed on",
          current: { from: "2026-03-01", to: "2026-03-31" },
          previous: { from: "today-42", to: "today-15" },
        },
      }),
    );
    const { answer } = await runQueryAgent(model, "this month", contextOf(open(sales)));
    expect(answer).toMatchObject({
      operation: "comparison",
      plan: { compare: { previous: { from: "2026-02-01", to: "2026-02-28" } } },
      limitations: ["only_records_you_may_see", "current_period_unfinished"],
    });
  });

  it("tells two periods apart by the one column of days, whatever the model writes there", async () => {
    const periods = {
      current: { from: "2026-02-01", to: "2026-02-28" },
      previous: { from: "2026-01-01", to: "2026-01-31" },
    };
    const said = "Which region contributed most to the change between January and February 2026?";
    const region = { field: "Region", said: "region", names: ["region"], orElse: [] };
    const total = { as: "total", op: "sum", field: "Deal value (USD)", asked: "whole" };
    const right = { ...periods, field: "Closed on" };
    const sort = { by: "total", of: "change", direction: "desc" };
    const input = { kind: "summary", groupBy: [region], measures: [total], sort: [sort] };
    const asked = async (proposed: object) => {
      const { model, seen } = scripted(plan({ ...input, ...proposed }), decline);
      const { answer } = await runQueryAgent(model, said, contextOf(open(sales)));
      expect(seen).toHaveLength(1);
      if (answer.kind !== "answer") throw new Error(answer.kind);
      return answer.plan;
    };
    const wanted = await asked({ compare: right });
    // It has named the amount, and has divided by the two periods once more.
    const compare = { ...periods, field: "Deal value (USD)" };
    const month = {
      field: "Closed on",
      bucket: "month",
      said: "between January and February",
      names: ["month"],
      orElse: [],
    };
    expect(await asked({ compare })).toEqual(wanted);
    expect(
      await asked({
        compare,
        groupBy: [month, region],
        sort: [{ by: "Closed on", direction: "asc" }, sort],
      }),
    ).toEqual(wanted);
  });

  it("does not ask a text for its months, and says exactly what a column cannot do", async () => {
    const region = { field: "Region", said: "region", names: ["region"], orElse: [] };
    const total = { as: "total", op: "sum", field: "Deal value (USD)", asked: "whole" };
    const question = "Total deal value for each region";
    const input = { kind: "summary", measures: [total] };
    const { model, seen } = scripted(
      plan({ ...input, groupBy: [{ ...region, bucket: "month" }] }),
      decline,
    );
    const { answer } = await runQueryAgent(model, question, contextOf(open(sales)));
    expect(seen).toHaveLength(1);
    expect(answer).toMatchObject({ kind: "answer", plan: { groupBy: [{ field: "Region" }] } });

    const wrong = scripted(
      plan({ ...input, measures: [{ ...total, field: "Region" }], groupBy: [region] }),
      plan({ ...input, groupBy: [region] }),
    );
    const corrected = await runQueryAgent(wrong.model, question, contextOf(open(sales)));
    expect(corrected.answer.kind).toBe("answer");
    expect(JSON.stringify(wrong.seen[1]?.steps[0]?.observations)).toMatch(
      /\\"Region\\" is a category field and cannot be used for sum\. Look at/,
    );
  });

  it("carries over nothing between tables", async () => {
    const asked = "How many in each department?";
    const wanted = plan({ kind: "summary", groupBy: [{ field: "Department" }], measures: [count] });
    expect(
      (await runQueryAgent(scripted(wanted).model, asked, contextOf(open(courses)))).answer.kind,
    ).toBe("answer");
    const { answer } = await runQueryAgent(
      scripted(wanted, decline).model,
      asked,
      contextOf(open(sales)),
    );
    expect(answer.kind).toBe("declined");
  });
});

describe("limits of a run", () => {
  it("ends with no answer when the model does not get further", async () => {
    let metrics: RunMetrics | undefined;
    const { answer } = await runQueryAgent(
      scripted(plan({ kind: "records", select: ["Phone"] })).model,
      "?",
      contextOf(hiring),
      { report: (one) => (metrics = one) },
    );
    expect(answer).toEqual({ kind: "declined", reason: "not_understood" });
    expect(metrics).toMatchObject({ outcome: "stuck", attempts: 3 });
  });

  it("keeps the budget", async () => {
    let turn = 0;
    const model: AgentModel = () =>
      Promise.resolve({ calls: [plan({ kind: "records", select: [`F${turn++}`] })] });
    let metrics: RunMetrics | undefined;
    await runQueryAgent(model, "?", contextOf(open(sales)), { report: (one) => (metrics = one) });
    expect(metrics).toMatchObject({ outcome: "out_of_budget", attempts: 5 });
  });

  it("sends nothing after it was cancelled, and stops a request that is under way", async () => {
    const { model, seen } = scripted(decline);
    await expect(
      runQueryAgent(model, "?", contextOf(open(sales)), { cancelled: AbortSignal.abort() }),
    ).rejects.toThrow(HttpError);
    expect(seen).toHaveLength(0);

    const cancel = new AbortController();
    const aborted = vi.fn();
    const waiting: AgentModel = ({ signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          aborted();
          reject(new Error("aborted"));
        });
        cancel.abort();
      });
    await expect(
      runQueryAgent(waiting, "?", contextOf(open(sales)), { cancelled: cancel.signal }),
    ).rejects.toThrow(HttpError);
    expect(aborted).toHaveBeenCalledOnce();
  });

  it("reports what kind of failure the provider had, and gives no made-up answer", async () => {
    let metrics: RunMetrics | undefined;
    await expect(
      runQueryAgent(
        () => Promise.reject(new ModelError("quota_exhausted")),
        "?",
        contextOf(open(sales)),
        {
          report: (one) => (metrics = one),
        },
      ),
    ).rejects.toThrow(HttpError);
    expect(metrics).toMatchObject({ outcome: "quota_exhausted", attempts: 1 });
  });

  it("ends at the deadline", async () => {
    const never: AgentModel = () => new Promise(() => {});
    const budget = { modelCalls: 5, toolCalls: 8, timeoutMs: 20 };
    await expect(runQueryAgent(never, "?", contextOf(open(sales)), { budget })).rejects.toThrow(
      HttpError,
    );
  });
});

describe("days", () => {
  it("follow the time zone", () => {
    const now = new Date("2026-03-14T22:30:00Z");
    expect(dayIn("Africa/Cairo", now)).toBe("2026-03-15");
    expect(dayIn("America/New_York", now)).toBe("2026-03-14");
  });

  it("are calculated across months, leap years and years", () => {
    expect(resolveDay("today", "2028-03-01")).toBe("2028-03-01");
    expect(resolveDay("today-1", "2028-03-01")).toBe("2028-02-29");
    expect(resolveDay("Today+31", "2026-12-31")).toBe("2027-01-31");
    expect(resolveDay("tomorrow", "2026-12-31")).toBe("tomorrow");
  });

  it("make whole periods", () => {
    expect(periodsAround("2026-01-31")).toEqual({
      thisMonth: { from: "2026-01-01", to: "2026-01-31" },
      lastMonth: { from: "2025-12-01", to: "2025-12-31" },
      monthBeforeLast: { from: "2025-11-01", to: "2025-11-30" },
      thisQuarter: { from: "2026-01-01", to: "2026-03-31" },
      lastQuarter: { from: "2025-10-01", to: "2025-12-31" },
      thisYear: { from: "2026-01-01", to: "2026-12-31" },
      lastYear: { from: "2025-01-01", to: "2025-12-31" },
    });
    expect(() => periodsAround("15/03/2026")).toThrow();
  });
});

describe("what the answer cannot say in a unit", () => {
  const fees = open({
    id: "fees",
    tenantId: "t1",
    version: 1,
    columns: ["Team", "Fee", "Leads"],
    rows: [
      ["A", "$5", 4],
      ["A", "$7", 2],
      ["B", "$1", 0],
    ],
  });
  const total = (option?: string, words = "") =>
    plan({
      kind: "summary",
      measures: [{ as: "total", op: "sum", field: "Fee" }],
      ...(option && { readAs: [{ field: "Fee", option, words }] }),
    });
  const question = {
    tool: "ask_question",
    input: { question: "Which currency is $?", choices: ["USD", "CAD"] },
  };
  const asked = [
    { from: "person" as const, text: "What are the total fees?" },
    { from: "you" as const, text: "Which currency is $: USD or CAD?" },
  ];

  it("asks which currency a symbol means, and uses what the person answers", async () => {
    const { model, seen } = scripted(total(), question);
    const first = await runQueryAgent(model, "What are the total fees?", contextOf(fees));
    expect(errorsOf(first.steps)).toEqual(["interpretation_needed", "finished"]);
    expect(first.answer).toMatchObject({ kind: "question", choices: ["USD", "CAD"] });
    const [table] = [(seen[0]?.task as { table: { fields: { unclear?: string[] }[] } }).table];
    expect(table.fields[1]?.unclear).toEqual(expect.arrayContaining(["USD", "CAD"]));

    for (const [text, currency] of [
      ["CAD", "CAD"],
      ["usd", "USD"],
      ["It is USD, for all of them", "USD"],
    ] as const) {
      const { answer } = await runQueryAgent(
        scripted(total(currency, text)).model,
        text,
        contextOf(fees, { earlier: asked }),
      );
      expect(answer).toMatchObject({
        kind: "answer",
        result: { groups: [{ figures: { total: { value: "13", unit: currency } } }] },
        limitations: ["only_records_you_may_see", "read_as_you_said"],
      });
    }
  });

  it.each<[string, string, string, string, QueryContext["earlier"]]>([
    ["a word that names no currency", "Total fees in dollars", "USD", "dollars", []],
    ["a currency that was named before anybody asked", "Total in USD", "USD", "USD", []],
    ["another currency than the person named", "CAD", "USD", "CAD", asked],
    ["an answer that names two", "USD or CAD, I am not sure", "USD", "USD", asked],
    [
      "an answer that was taken back",
      "no, CAD",
      "USD",
      "USD",
      [...asked, { from: "person", text: "USD" }],
    ],
    ["a currency that has another symbol", "EGP", "EGP", "EGP", asked],
  ])("does not take %s for the answer", async (_about, text, option, words, earlier) => {
    const { model } = scripted(total(option, words), decline);
    const { answer, steps } = await runQueryAgent(
      model,
      text,
      contextOf(fees, { earlier: earlier ?? [] }),
    );
    expect(errorsOf(steps)[0]).toMatch(/interpretation_needed|invalid_plan/);
    expect(answer.kind).toBe("declined");
  });

  it("declines a number of things for each unit of money", async () => {
    const access = open({
      ...fees.dataset,
      interpretations: { Fee: { type: "money", currency: "USD" } },
    });
    const { model } = scripted(
      plan({
        kind: "summary",
        measures: [
          {
            as: "leads_per_dollar",
            op: "ratio",
            of: { op: "sum", field: "Leads" },
            per: { op: "sum", field: "Fee" },
          },
        ],
      }),
      { tool: "decline", input: { reason: "not_supported" } },
    );
    const { answer, steps } = await runQueryAgent(model, "Leads per dollar?", contextOf(access));
    expect(errorsOf(steps)).toEqual(["not_supported", "finished"]);
    expect(answer).toEqual({ kind: "declined", reason: "not_supported" });
  });
});
