import { expect, it } from "vitest";
import type { AgentModel, ModelRequest } from "../../src/modules/agent/workflow.js";
import { runQueryAgent } from "../../src/modules/datasets/query-agent.js";
import { campaigns, open } from "./examples.js";

it.each([
  ["a contact in the request", "private-person@example.invalid", false],
  ["a value from the previous answer", "Spring A", true],
] as const)(
  "keeps %s out of retries when a placeholder is used as a field",
  async (_, value, previous) => {
    const requests: ModelRequest[] = [];
    const model: AgentModel = (request) => {
      requests.push(request);
      return Promise.resolve({
        calls: [
          requests.length === 1
            ? { tool: "plan_query", input: { kind: "records", select: ["known-value-1"] } }
            : { tool: "decline", input: { reason: "not_available" } },
        ],
      });
    };
    const { steps, answer } = await runQueryAgent(model, previous ? "Again" : "Find " + value, {
      access: open(campaigns),
      today: "2026-12-31",
      timeZone: "Africa/Cairo",
      ...(previous && {
        previousPlan: {
          kind: "records" as const,
          dataset: { id: campaigns.id, version: campaigns.version },
          where: [{ field: "Campaign", op: "equals" as const, value }],
          select: ["Channel"],
          sort: [],
          limit: 50,
        },
      }),
    });
    expect(requests).toHaveLength(2);
    expect(answer.kind).toBe("declined");
    expect(JSON.stringify(requests[0]?.task)).toContain("known-value-1");
    expect(JSON.stringify(requests[0])).not.toContain(value);
    expect(steps[0]?.observations).toMatchObject([{ error: "unknown_field" }]);
    expect(JSON.stringify(requests[1])).not.toContain(value);
    expect(JSON.stringify(steps)).not.toContain(value);
  },
);

it("keeps a hidden filter out of a correction about a public category", async () => {
  const requests: string[] = [];
  const model: AgentModel = (request) => {
    requests.push(JSON.stringify(request));
    const call =
      requests.length === 1
        ? {
            tool: "plan_query",
            input: {
              kind: "records",
              select: ["Channel"],
              where: [{ field: "Channel", op: "equals", value: "known-value-1" }],
            },
          }
        : { tool: "decline", input: { reason: "not_available" } };
    return Promise.resolve({ calls: [call] });
  };
  const value = "Spring A";
  const { steps } = await runQueryAgent(model, "Again", {
    access: open(campaigns, { Channel: "public" }),
    today: "2026-12-31",
    timeZone: "Africa/Cairo",
    previousPlan: {
      kind: "records",
      dataset: { id: campaigns.id, version: campaigns.version },
      where: [{ field: "Campaign", op: "equals", value }],
      select: ["Channel"],
      sort: [],
      limit: 50,
    },
  });
  expect(requests[0]).toContain("known-value-1");
  expect(requests[0]).not.toContain(value);
  expect(JSON.stringify(requests)).not.toContain(value);
  expect(JSON.stringify(steps)).not.toContain(value);
});

/** Every place of a plan that holds a text, with the placeholder of a hidden value in it. */
const HIDDEN = "known-value-1";
const PLACES: [string, Record<string, unknown>][] = [
  ["a chosen column", { kind: "records", select: [HIDDEN] }],
  ["a column in a condition", where({ field: HIDDEN, op: "equals", value: "Search" })],
  ["the value of a public column", where({ field: "Channel", op: "equals", value: HIDDEN })],
  ["values of a public column", where({ field: "Channel", op: "in", values: [HIDDEN, "Search"] })],
  ["a part of a text", where({ field: "Channel", op: "contains", value: HIDDEN })],
  ["a number", where({ field: "Leads", op: "more_than", value: HIDDEN })],
  ["a day", where({ field: "Started", op: "between", from: HIDDEN, to: HIDDEN })],
  ["a currency", where({ field: "Leads", op: "more_than", value: 5, currency: HIDDEN })],
  ["a column to add up", total({ as: "total", op: "sum", field: HIDDEN })],
  ["the name of a figure", total({ as: HIDDEN, op: "sum", field: HIDDEN })],
  ["a column to group by", { ...total(), groupBy: [{ field: HIDDEN }] }],
  ["an order", { ...total(), sort: [{ by: HIDDEN, direction: "desc" }] }],
  ["a comparison", { ...total(), compare: { field: HIDDEN, current: days(), previous: days() } }],
  [
    "days to compare",
    { ...total(), compare: { field: "Started", current: days(HIDDEN), previous: days() } },
  ],
  ["how to read a column", { ...total(), readAs: [reading({ field: HIDDEN })] }],
  ["a reading", { ...total(), readAs: [reading({ option: HIDDEN })] }],
  ["words for a reading", { ...total(), readAs: [reading({ words: HIDDEN })] }],
  ["something that no plan has", { ...total(), [HIDDEN]: HIDDEN }],
  ["a kind", { kind: HIDDEN }],
];
function where(condition: object) {
  return { kind: "records", select: ["Channel"], where: [condition] };
}
function total(measure: object = { as: "total", op: "sum", field: "Leads" }) {
  return { kind: "summary", measures: [measure] };
}
function days(from = "2026-01-01") {
  return { from, to: "2026-01-31" };
}
function reading(more: object) {
  return { field: "Leads", option: "quantity", words: "Again", ...more };
}

it.each(PLACES)("tells the model nothing about a hidden value in %s", async (_place, input) => {
  const value = "Spring A";
  for (const [request, hidden, previousPlan] of [
    ["Again", value, planAbout(value)],
    ["Find private-person@example.invalid", "private-person@example.invalid", undefined],
  ] as const) {
    const sent: string[] = [];
    const traces: string[] = [];
    // Twice the same, and then something else, so that every kind of correction is seen.
    const model: AgentModel = (turn) => {
      sent.push(JSON.stringify(turn));
      const isLast = sent.length === 4;
      const last = { tool: "decline", input: { reason: "not_available" } };
      return Promise.resolve({ calls: [isLast ? last : { tool: "plan_query", input }] });
    };
    const { steps } = await runQueryAgent(
      model,
      request,
      {
        access: open(campaigns, { Channel: "public", Leads: "public" }),
        ...{ today: "2026-12-31", timeZone: "Africa/Cairo", previousPlan },
      },
      { trace: (step) => traces.push(JSON.stringify(step)) },
    );
    expect(sent.length).toBeGreaterThan(0);
    expect(JSON.stringify([sent, steps, traces])).not.toContain(hidden);
  }
});

function planAbout(value: string) {
  return {
    kind: "records" as const,
    dataset: { id: campaigns.id, version: campaigns.version },
    where: [{ field: "Campaign", op: "equals" as const, value }],
    select: ["Channel"],
    sort: [],
    limit: 50,
  };
}

it("names a listed column in a correction, because the model already knows it", async () => {
  const model: AgentModel = () =>
    Promise.resolve({
      calls: [
        {
          tool: "plan_query",
          input: where({ field: "Channel", op: "equals", value: "No such channel" }),
        },
      ],
    });
  const { steps } = await runQueryAgent(model, "Records of No such channel", {
    access: open(campaigns, { Channel: "public" }),
    ...{ today: "2026-12-31", timeZone: "Africa/Cairo" },
  });
  expect(steps[0]?.observations).toMatchObject([{ confirm: "value_not_found", field: "Channel" }]);
  expect(JSON.stringify(steps[0]?.observations)).not.toContain("No such channel");
});

it("keeps a hidden value out of later requests after a question that shows it to the person", async () => {
  const value = "Spring A";
  const access = open(campaigns, { Channel: "public" });
  const context = { access, today: "2026-12-31", timeZone: "Africa/Cairo" };
  const asking: AgentModel = () =>
    Promise.resolve({
      calls: [
        {
          tool: "ask_question",
          input: { question: "Only known-value-1?", choices: ["known-value-1", "All of them"] },
        },
      ],
    });
  const { answer } = await runQueryAgent(asking, "And by channel?", {
    ...{ ...context, previousPlan: planAbout(value) },
  });
  // The person may know it, and picks it.
  expect(answer).toMatchObject({ question: "Only Spring A?", choices: [value, "All of them"] });
  if (answer.kind !== "question") return;

  const sent: string[] = [];
  const next: AgentModel = (turn) => {
    sent.push(JSON.stringify(turn));
    return Promise.resolve({
      calls: [
        {
          tool: "plan_query",
          input: where({ field: "Campaign", op: "equals", value: "known-value-1" }),
        },
      ],
    });
  };
  const earlier = [
    { from: "person" as const, text: "And by channel?" },
    { from: "you" as const, text: answer.question, hidden: answer.hidden },
  ];
  // Also when the plan that had it has been replaced since.
  for (const previousPlan of [planAbout(value), undefined]) {
    const { answer: found } = await runQueryAgent(next, value, {
      ...{ ...context, earlier, previousPlan },
    });
    expect(found.kind).toBe("answer");
    expect(found.kind === "answer" && found.plan.where).toMatchObject([{ value }]);
  }
  expect(sent).toHaveLength(2);
  expect(sent.join()).toContain("Only known-value-1?");
  expect(sent.join()).not.toContain(value);
});
