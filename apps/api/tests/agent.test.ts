import {
  canApply,
  PreviewResponseSchema,
  type PreviewRequest,
  type ViewSpec,
} from "@myside/contracts";
import {
  exampleOrders,
  biggestOrdersPreview,
  DEMO_CLOCK,
  fullTraysPreview,
  genericTasks,
  saferTraysView,
  traysOfFivePreview,
  urgentTasksPreview,
} from "@myside/contracts/fixtures";
import { describe, expect, test } from "vitest";
import type { Interpreter } from "../src/modules/agent/interpreter.js";
import { runViewAgent, type AgentContext } from "../src/modules/agent/view-agent.js";
import type {
  AgentModel,
  Budget,
  ModelRequest,
  RunMetrics,
  StepTrace,
} from "../src/modules/agent/workflow.js";

type TrayView = Extract<ViewSpec, { source: "trays" }>;
const fullTrays = fullTraysPreview.requested.view as TrayView;
const keepWithin = (minutes: number): TrayView["visibility"] => ({
  rule: "full_trays_only",
  keepPickupsWithinMinutes: minutes,
});
const urgentTasks = urgentTasksPreview.requested.view;

const context = (changes: Partial<AgentContext["situation"]> = {}): AgentContext => ({
  role: "baker",
  currentView: null,
  situation: {
    tasks: genericTasks,
    orders: exampleOrders,
    clock: DEMO_CLOCK,
    ovenCapacity: 6,
    ...changes,
  },
});
const orders = (request: string): PreviewRequest => ({
  workspace: "orders",
  request,
  locale: "en",
});
const tasks = (request: string): PreviewRequest => ({ workspace: "tasks", request, locale: "en" });

const call = (tool: string, input: unknown = {}) => ({ calls: [{ tool, input }] });
const propose = (view: unknown) => call("propose_view", { view });

/** The same with a view in use. */
const changing = (changes: object) => call("propose_view", { changes });

/** Replays fixed replies in place of a model. Only the model is fake: every tool is the real one. */
function scripted(...replies: unknown[]) {
  const seen: ModelRequest[] = [];
  const model: AgentModel = (request) => {
    seen.push(request);
    if (seen.length > replies.length) throw new Error("the script has ended");
    return Promise.resolve(replies[seen.length - 1]);
  };
  return { model, seen };
}

describe("a request that is clear and safe", () => {
  test("takes one model call, and the evidence is calculated", async () => {
    const { model, seen } = scripted(propose(urgentTasks));
    const result = await runViewAgent(model, tasks("Urgent tasks first, as cards"), context());
    expect(seen).toHaveLength(1);
    expect(result.interpretation).toEqual({ kind: "view", view: urgentTasks });
    expect(result.proposal).toEqual({
      status: "success",
      requested: urgentTasksPreview.requested,
    });
  });

  test("a workspace is described without the terms or views of another", async () => {
    const { model, seen } = scripted(propose(urgentTasks));
    await runViewAgent(model, tasks("Urgent tasks first"), context());
    expect(JSON.stringify(seen)).not.toMatch(/\b(oven|trays?|cookies?|bakery|pickup)\b/i);
  });
});

describe("a compound request", () => {
  const request = orders("Only full trays, but never hide anything due within the hour");
  const complete: TrayView = { ...fullTrays, visibility: keepWithin(60) };

  test("the whole request is proposed as the request, in one call", async () => {
    const { model, seen } = scripted(propose(complete));
    const { interpretation, proposal } = await runViewAgent(model, request, context());
    expect(seen).toHaveLength(1);
    expect(interpretation).toEqual({ kind: "view", view: complete });
    expect(proposal).toEqual({
      status: "success",
      requested: { ...saferTraysView, view: complete },
    });
  });

  test("a reading that leaves out the hour is sent back before it counts as the request", async () => {
    const { model, seen } = scripted(propose(fullTrays), propose(complete));
    const { proposal } = await runViewAgent(model, request, context());
    expect(JSON.stringify(seen[1]?.steps)).toMatch(/time_ignored.*limit of 60 minutes/);
    expect(proposal).toMatchObject({ status: "success", requested: { view: complete } });
  });

  test("a revision fixes the risk and keeps the hour", async () => {
    const asked: TrayView = { ...complete, capacity: 8 };
    const shorter: TrayView = { ...fullTrays, visibility: keepWithin(30) };
    const { model, seen } = scripted(propose(asked), propose(shorter), propose(complete));
    const eight = orders("Trays of 8, only full ones, but never hide anything due within the hour");
    const { proposal, steps } = await runViewAgent(model, eight, context());
    expect(seen[1]?.steps[0]?.observations).toMatchObject([
      { canBeApplied: false, risks: [{ kind: "exceeds_batch_capacity", confirmedCapacity: 6 }] },
    ]);
    expect(steps[1]?.observations).toMatchObject([{ error: "hides_more" }]);
    expect(proposal).toMatchObject({
      status: "warning",
      requested: { view: asked },
      alternative: { view: complete, simulation: { shown: 14 } },
    });
  });

  test("candidates can be compared before one is proposed", async () => {
    const five = traysOfFivePreview.requested.view;
    const { model, seen } = scripted(
      {
        calls: [
          { tool: "test_view", input: { view: fullTrays } },
          { tool: "test_view", input: { view: five } },
        ],
      },
      call("propose_view", { view: five }),
    );
    const either = orders("Trays of 5, or full trays of 6? Whichever hides less");
    const { proposal } = await runViewAgent(model, either, context());
    expect(seen[1]?.steps[0]?.observations).toMatchObject([{ shown: 12 }, { shown: 14 }]);
    expect(proposal).toEqual({ status: "success", requested: traysOfFivePreview.requested });
  });
});

describe("a request that is really unsafe", () => {
  const request = orders("Only show full trays");

  test("reads, proposes, is told the risk, and revises", async () => {
    const safer = saferTraysView.view;
    const { model, seen } = scripted(call("read_records"), propose(fullTrays), propose(safer));
    const { interpretation, proposal, steps } = await runViewAgent(model, request, context());
    expect(steps.map((step) => step.calls[0]?.tool)).toEqual([
      "read_records",
      "propose_view",
      "propose_view",
    ]);
    // The third call was made knowing the real result of the second.
    expect(seen[2]?.steps[1]?.observations).toMatchObject([
      {
        canBeApplied: false,
        shown: 12,
        total: 14,
        hidden: [{ quantity: 2, dueTime: "17:00" }],
        risks: [{ kind: "hides_urgent_orders", orders: 1 }],
        saferVersion: {
          // The model reads the plain names of the contract's own: see model-names.ts.
          view: {
            ...safer,
            source: "batches",
            fields: ["contents", "due"],
            visibility: { rule: "full_batches_only", keepDueWithinMinutes: 30 },
          },
          shown: 14,
        },
      },
    ]);
    // What was asked for stays visible next to the revision.
    expect(interpretation).toEqual({ kind: "view", view: fullTrays });
    expect(proposal).toEqual({
      status: "warning",
      requested: fullTraysPreview.requested,
      alternative: saferTraysView,
    });
  });

  test("an exception that nobody asked for is questioned", async () => {
    const { model, seen } = scripted(
      propose(saferTraysView.view),
      propose(fullTrays),
      propose(saferTraysView.view),
    );
    const { proposal } = await runViewAgent(model, request, context());
    expect(JSON.stringify(seen[1]?.steps)).toMatch(/exception_not_stated/);
    expect(proposal).toMatchObject({ status: "warning", requested: { view: fullTrays } });
  });

  test.each<[string, Partial<TrayView>]>([
    ["is still unsafe", { visibility: keepWithin(10) }],
    ["changes the layout as well", { visibility: keepWithin(30), layout: "table" }],
    ["changes the capacity as well", { visibility: keepWithin(30), capacity: 5 }],
  ])("a revision that %s is sent back", async (_name, change) => {
    const words = "full trays";
    const given = Object.entries(change).map(([part, to]) => [part, { to, words }]);
    const { model } = scripted(
      changing({ visibility: { to: fullTrays.visibility, words } }),
      changing(Object.fromEntries(given) as object),
      changing({ visibility: { to: keepWithin(30), words } }),
    );
    const known = {
      ...context(),
      currentView: { ...fullTrays, visibility: { rule: "all" as const } },
    };
    const { proposal, steps } = await runViewAgent(model, request, known);
    expect(steps[1]?.observations).toMatchObject([{ error: expect.any(String) as string }]);
    expect(proposal).toMatchObject({ alternative: { view: saferTraysView.view } });
  });

  test("insisting on it keeps the safer version that the code found", async () => {
    const { model } = scripted(propose(fullTrays), propose(fullTrays));
    const { proposal } = await runViewAgent(model, request, context());
    expect(proposal).toMatchObject({ status: "warning", alternative: saferTraysView });
  });
});

describe("a capacity that nobody has given", () => {
  const unknown = context({ ovenCapacity: null });

  test("the model is told that only the person knows it, so it need not read the records", async () => {
    const facts = async (request: string, given: AgentContext) => {
      const { model, seen } = scripted(call("decline", { reason: "not_supported" }));
      await runViewAgent(model, orders(request), given);
      return (seen[0]?.task as { facts: Record<string, unknown> }).facts;
    };
    const current = { ...unknown, currentView: saferTraysView.view };
    const missing = { capacity: "unknown, only the person can tell" };
    expect(await facts("Only show full trays", unknown)).toMatchObject(missing);
    expect(await facts("Show trays due within 30 minutes", unknown)).toMatchObject(missing);
    expect(await facts("My oven fits 6, full trays", unknown)).not.toHaveProperty("capacity");
    expect(await facts("Only show full trays", context())).not.toHaveProperty("capacity");
    expect(await facts("Only show full trays", current)).not.toHaveProperty("capacity");
  });
  const question = { question: "How many cookies fit in your oven?", choices: ["5", "6"] };

  test("is refused, and the agent asks for it", async () => {
    const { model, seen } = scripted(propose(fullTrays), call("ask_question", question));
    const result = await runViewAgent(model, orders("Only show full trays"), unknown);
    expect(JSON.stringify(seen[1]?.steps)).toMatch(/capacity_not_stated/);
    expect(result.interpretation).toEqual({ kind: "question", ...question });
    expect(result.proposal).toBeNull();
  });

  test("the answer continues the earlier request", async () => {
    const { model, seen } = scripted(propose(fullTrays), propose(saferTraysView.view));
    const followUp = { request: "Only show full trays", question: question.question };
    const result = await runViewAgent(model, orders("6"), { ...unknown, followUp });
    expect(seen[0]?.task).toMatchObject({
      conversation: [
        { from: "person", text: "Only show full trays" },
        { from: "you", text: question.question },
        { from: "person", text: "6" },
      ],
      facts: { statedCapacity: 6 },
    });
    expect(result.interpretation).toEqual({ kind: "view", view: fullTrays });
  });

  const allOf = (capacity: number): TrayView => ({
    ...fullTrays,
    capacity,
    visibility: { rule: "all" },
  });

  test.each<[string, number]>([
    ["Show trays due within 30 minutes", 30],
    ["I have 6 orders, show full trays.", 6],
    ["Only show full trays", 6],
  ])("%s: %i is refused however often it is proposed", async (request, capacity) => {
    const again = propose(allOf(capacity));
    const { model, seen } = scripted(again, again, again);
    const result = await runViewAgent(model, orders(request), unknown);
    expect(seen).toHaveLength(3);
    expect(seen[1]?.steps[0]?.observations).toMatchObject([{ error: "capacity_not_stated" }]);
    expect(seen[2]?.steps[1]?.observations).toMatchObject([{ error: "repeated_call" }]);
    expect(result.interpretation).toEqual({ kind: "failure", reason: "not_understood" });
  });

  test.each([
    ["How many cookies fit in your oven?", "6"],
    ["How many cookies fit in your oven?", "ستة"],
    ["الفرن بياخد كام قطعة؟", "٦"],
    ["el forn byakhod kam?", "setta bas"],
    ["How many cookies fit in your oven?", "5, sorry, 6"],
  ])("%s %s: asking again is refused", async (asked, answer) => {
    const followUp = { request: "Only show full trays", question: asked };
    const { model, seen } = scripted(
      call("ask_question", question),
      propose(fullTrays),
      propose(fullTrays),
    );
    const result = await runViewAgent(model, orders(answer), { ...unknown, followUp });
    expect(seen[1]?.steps[0]?.observations).toMatchObject([
      { error: "already_answered", message: expect.stringContaining("6") as string },
    ]);
    expect(result.interpretation).toEqual({ kind: "view", view: fullTrays });
  });

  test.each([
    "اعرض الصواني الممتلئة بس، ست قطع في الصينية",
    "Only full trays, six pieces in each tray",
    "el sawany el malyana bas, 6 fel seneya",
  ])("%s: the size replaces that of the view in use", async (request) => {
    const safe = { ...fullTrays, visibility: keepWithin(60) };
    const currentView = { ...safe, capacity: 7 };
    const { model, seen } = scripted(
      call("ask_question", question),
      changing({ capacity: { to: 6, words: request } }),
    );
    const result = await runViewAgent(model, orders(request), { ...unknown, currentView });
    expect(seen[1]?.steps[0]?.observations).toMatchObject([{ error: "already_answered" }]);
    expect(result.interpretation).toEqual({ kind: "view", view: safe });
  });

  test("a stated size does not lift the check of the confirmed oven", async () => {
    const { model } = scripted(propose({ ...fullTrays, capacity: 8 }));
    const { proposal } = await runViewAgent(model, orders("Full trays, 8 per tray"), context(), {
      budget: { modelCalls: 1, toolCalls: 1, timeoutMs: 1_000 },
    });
    if (proposal?.status !== "warning") throw new Error("a warning is expected");
    expect(canApply(proposal.requested)).toBe(false);
    expect(proposal.alternative?.view).toMatchObject({ capacity: 6 });
  });

  test.each([
    "My oven does not fit 6, only show full trays",
    "الفرن مش بياخد ٦، وريني الصواني المليانة",
    "el forn msh byakhod 6, warini el sawany el malyana",
  ])("%s: the denied number is refused, whatever else gives it", async (request) => {
    const earlier = { request: "My oven fits 6", question: question.question };
    for (const [given, proposal] of [
      [unknown, propose(fullTrays)],
      [context(), propose(fullTrays)],
      [{ ...unknown, followUp: earlier }, propose(fullTrays)],
      [
        { ...unknown, currentView: { ...fullTrays, visibility: { rule: "all" } } },
        changing({ visibility: { to: { rule: "full_trays_only" }, words: request } }),
      ],
    ] as [AgentContext, unknown][]) {
      const { model, seen } = scripted(proposal, call("ask_question", question));
      const { interpretation } = await runViewAgent(model, orders(request), given);
      expect(seen[1]?.steps[0]?.observations).toMatchObject([{ error: "capacity_not_stated" }]);
      expect(interpretation.kind).toBe("question");
    }
  });

  test.each([
    "My oven does not fit 6, it fits 4.",
    "الفرن مش بياخد ٦، بياخد ٤.",
    "el forn msh byakhod 6, byakhod 4.",
  ])("%s: only the corrected capacity can be used", async (request) => {
    const allOf = (capacity: number) => ({ ...fullTrays, capacity, visibility: { rule: "all" } });
    const { model, seen } = scripted(propose(allOf(6)), propose(allOf(4)));
    const { interpretation } = await runViewAgent(model, orders(request), unknown);
    expect(seen[1]?.steps[0]?.observations).toMatchObject([{ error: "capacity_differs" }]);
    expect(interpretation).toEqual({ kind: "view", view: allOf(4) });
  });

  test.each([
    "My oven fits less than 6, only show full trays",
    "My oven fits more than 6, only show full trays",
    "الفرن بياخد أقل من ٦، وريني الصواني المليانة",
    "el forn byakhod aktar men 6, warini el sawany el malyana",
  ])("%s: a limit is no capacity, whatever else gives the number", async (request) => {
    const how = question.question;
    for (const [given, proposal] of [
      [unknown, propose(fullTrays)],
      [context(), propose(fullTrays)],
      [{ ...unknown, followUp: { request: "My oven fits 6", question: how } }, propose(fullTrays)],
      [
        { ...unknown, currentView: { ...fullTrays, visibility: { rule: "all" } } },
        changing({ visibility: { to: { rule: "full_trays_only" }, words: request } }),
      ],
      // Nor may the model make up another one.
      [unknown, propose({ ...fullTrays, capacity: 5 })],
      [unknown, propose({ ...fullTrays, capacity: 7 })],
    ] as [AgentContext, unknown][]) {
      const { model, seen } = scripted(proposal, call("ask_question", question));
      const { interpretation } = await runViewAgent(model, orders(request), given);
      expect(seen[1]?.steps[0]?.observations).toMatchObject([{ error: "capacity_not_stated" }]);
      expect(interpretation.kind).toBe("question");
    }
  });

  test("a saved capacity beyond the limit cannot be used, one within it can", async () => {
    const request = orders("My oven fits less than 6, show all trays");
    const allOf = (capacity: number) => ({ ...fullTrays, capacity, visibility: { rule: "all" } });
    const beyond = scripted(propose(allOf(8)), call("ask_question", question));
    const refused = await runViewAgent(beyond.model, request, context({ ovenCapacity: 8 }));
    expect(refused.interpretation.kind).toBe("question");
    const within = scripted(propose(allOf(4)));
    const used = await runViewAgent(within.model, request, context({ ovenCapacity: 4 }));
    expect(used.interpretation).toEqual({ kind: "view", view: allOf(4) });
  });

  describe("a constraint holds for every source of a capacity", () => {
    const allOf = (capacity: number): ViewSpec => ({
      ...fullTrays,
      capacity,
      visibility: { rule: "all" },
    });
    const how = question.question;
    /** What each source gives, for a person who says `said`. Only `known` is a capacity from elsewhere. */
    const sources: Record<string, (said: string, known: number) => [string, AgentContext]> = {
      "saved preference": (said, known) => [said, context({ ovenCapacity: known })],
      "view in use": (said, known) => [said, { ...unknown, currentView: allOf(known) }],
      "earlier answer": (said, known) => [
        said,
        { ...unknown, followUp: { request: `My oven fits ${known}`, question: how } },
      ],
      "saved, after a question": (said, known) => [
        "I do not know, show my trays",
        { ...context({ ovenCapacity: known }), followUp: { request: said, question: how } },
      ],
      "in use, after a question": (said, known) => [
        "Show my trays as before",
        { ...unknown, currentView: allOf(known), followUp: { request: said, question: "Which?" } },
      ],
    };
    test.each<[string, number[], number[]]>([
      // What is said, the known capacities it refuses, and those it leaves.
      ["My oven does not fit 6, show my trays", [6, 8], [5]],
      ["الفرن مش بياخد ٦, show my trays", [6, 8], [5]],
      ["el forn mabyakhodsh 6, show my trays", [6, 8], [5]],
      ["My oven is not big enough for 6, show my trays", [6, 8], [5]],
      ["My oven fits less than 6, show my trays", [6, 8], [5]],
      ["My oven fits more than 6, show my trays", [4, 6], [8]],
      ["My oven fits at least 6, show my trays", [4], [6, 8]],
      ["My oven fits more than 4 but less than 8, show my trays", [4, 8], [6]],
      ["My oven is not 6, show my trays", [6], [5, 8]],
    ])("%s", async (said, refused, left) => {
      for (const [source, give] of Object.entries(sources)) {
        for (const known of [...refused, ...left]) {
          const [request, given] = give(said, known);
          const input = given.currentView
            ? { changes: { layout: { to: "table", words: request } } }
            : { view: allOf(known) };
          for (const tool of ["propose_view", "test_view"]) {
            const { model } = scripted(
              call(tool, input),
              call("decline", { reason: "not_understood" }),
            );
            const { steps } = await runViewAgent(model, orders(request), given);
            const isRefused = JSON.stringify(steps[0]).includes("capacity_not_stated");
            expect([source, known, tool, isRefused]).toEqual([
              source,
              known,
              tool,
              refused.includes(known),
            ]);
          }
        }
      }
    });

    test.each<[string, string, number]>([
      ["My oven does not fit 6", "It fits 4", 4],
      ["My oven fits less than 6", "4", 4],
      // The person takes back what was said.
      ["My oven fits less than 6", "sorry, 8", 8],
    ])("%s, then %s: the answer is the capacity", async (earlier, answer, capacity) => {
      const given = {
        ...unknown,
        followUp: { request: `${earlier}, show my trays`, question: how },
      };
      const { model } = scripted(propose(allOf(capacity)));
      const { interpretation } = await runViewAgent(model, orders(answer), given);
      expect(interpretation).toEqual({ kind: "view", view: allOf(capacity) });
    });
  });

  describe("with a view of trays in use", () => {
    const allOfSeven: ViewSpec = { ...fullTrays, capacity: 7, visibility: { rule: "all" } };
    const inUse = { ...unknown, currentView: allOfSeven };

    test.each(["وريني الصواني المليانة بس", "Only show full trays"])(
      "%s: its size is known, so asking for it is refused",
      async (request) => {
        const { model, seen } = scripted(
          call("ask_question", question),
          changing({ visibility: { to: { rule: "full_trays_only" }, words: request } }),
        );
        const { interpretation } = await runViewAgent(model, orders(request), inUse);
        expect(seen[1]?.steps[0]?.observations).toMatchObject([
          { error: "already_known", message: expect.stringContaining("7") as string },
        ]);
        expect(interpretation).toEqual({ kind: "view", view: { ...fullTrays, capacity: 7 } });
      },
    );

    test.each([
      "Use smaller trays",
      "عايز صواني أكبر",
      "3ayez sawany akbar",
      "I have a new oven, show full trays",
      "غير حجم الصينية",
      "Full trays, but not 7 per tray",
      "Full trays, 6 ginger crackers per tray",
    ])("%s: the size may be another, so asking is allowed", async (request) => {
      const { model } = scripted(call("ask_question", question));
      const { interpretation } = await runViewAgent(model, orders(request), inUse);
      expect(interpretation.kind).toBe("question");
    });
  });

  test.each([
    ["Full trays", "6 crackers per tray"],
    ["Full boxes", "6 candles per box"],
  ])(
    "%s, %s: it says the size, whatever is counted, so asking for it is refused",
    async (kind, size) => {
      const request = `${kind}, ${size}`;
      const { model, seen } = scripted(
        call("ask_question", question),
        changing({
          capacity: { to: 6, words: size },
          visibility: { to: { rule: "full_trays_only" }, words: kind },
        }),
        changing({
          capacity: { to: 6, words: size },
          visibility: { to: keepWithin(30), words: kind },
        }),
      );
      const inUse = { ...unknown, currentView: { ...allOf(7) } };
      const { interpretation } = await runViewAgent(model, orders(request), inUse);
      expect(seen[1]?.steps[0]?.observations).toMatchObject([{ error: "already_answered" }]);
      expect(interpretation).toEqual({
        kind: "view",
        view: { ...allOf(6), visibility: { rule: "full_trays_only" } },
      });
    },
  );

  test("an answer keeps the conditions of the earlier request", async () => {
    const followUp = {
      request: "Only full trays, but never hide anything due within the hour",
      question: question.question,
    };
    const complete = { ...fullTrays, visibility: keepWithin(60) };
    const { model, seen } = scripted(propose(fullTrays), propose(complete));
    const result = await runViewAgent(model, orders("6"), { ...unknown, followUp });
    expect(seen[0]?.task).toMatchObject({ facts: { statedCapacity: 6, statedMinutes: 60 } });
    expect(seen[1]?.steps[0]?.observations).toMatchObject([{ error: "time_ignored" }]);
    expect(result.interpretation).toEqual({ kind: "view", view: complete });
  });

  test("a later statement replaces an earlier capacity", async () => {
    const followUp = { request: "My oven fits 6, show all trays", question: "Cards or a table?" };
    const { model, seen } = scripted(propose(allOf(6)), propose(allOf(5)));
    const answer = orders("Cards. Sorry, the oven fits 5");
    const result = await runViewAgent(model, answer, { ...unknown, followUp });
    expect(seen[1]?.steps[0]?.observations).toMatchObject([{ error: "capacity_differs" }]);
    expect(result.interpretation).toEqual({ kind: "view", view: allOf(5) });
  });

  test.each<[string, AgentContext["followUp"]]>([
    ["6", undefined],
    ["30", { request: "Hide late orders", question: "Within how many minutes?" }],
    ["not sure", { request: "Only show full trays", question: question.question }],
    ["Trays of 5, or full trays of 6?", undefined],
    ["I bought a new oven, show full trays", undefined],
  ])("%s: a question is still possible", async (request, followUp) => {
    const { model, seen } = scripted(call("ask_question", question));
    const result = await runViewAgent(model, orders(request), { ...unknown, followUp });
    expect(seen).toHaveLength(1);
    expect(result.interpretation.kind).toBe("question");
  });

  test("the current view's capacity is known", async () => {
    const { model } = scripted(
      changing({ visibility: { to: { rule: "all" }, words: "all trays" } }),
    );
    const current = { ...unknown, currentView: saferTraysView.view };
    const { interpretation } = await runViewAgent(model, orders("Show all trays"), current);
    expect(interpretation.kind).toBe("view");
  });
});

describe("the live requests that failed first", () => {
  const unknown = context({ ovenCapacity: null });
  test.each<[string, TrayView]>([
    [
      "الفرن بياخد ستة بس، وريني الصواني المليانة ومتخبيش حاجة معادها خلال نص ساعة",
      { ...fullTrays, visibility: keepWithin(30) },
    ],
    [
      "el forn byakhod 5 bas, warini kol el sawany",
      { ...fullTrays, capacity: 5, visibility: { rule: "all" } },
    ],
    // Unseen wordings of the same kind.
    [
      "عندي فرن سعته ست قطع، عايز الصواني الكاملة بس وماتخبيش اللي ميعاده خلال ساعة وربع",
      { ...fullTrays, visibility: keepWithin(75) },
    ],
    [
      "el forn bysheel 6 pieces, full trays bas, w matkhabeesh elly me3ado khelal nos sa3a",
      { ...fullTrays, visibility: keepWithin(30) },
    ],
  ])("%s", async (request, view) => {
    const { model, seen } = scripted(propose(view));
    const result = await runViewAgent(model, orders(request), unknown);
    expect(seen[0]?.task).toMatchObject({ facts: { statedCapacity: view.capacity } });
    expect(result.interpretation).toEqual({ kind: "view", view });
  });
});

describe("times in a request", () => {
  test("other minutes than the person said are refused, even when repeated", async () => {
    const wrong = propose({ ...fullTrays, visibility: keepWithin(30) });
    const { model, seen } = scripted(wrong, wrong, wrong);
    const request = orders("Only full trays, but keep anything due within the hour");
    const result = await runViewAgent(model, request, context());
    expect(seen[1]?.steps[0]?.observations).toMatchObject([
      { error: "minutes_differ", message: "The person said 60 minutes, not 30." },
    ]);
    expect(result.interpretation.kind).toBe("failure");
  });

  test("a list of all orders does not answer a request for some of them", async () => {
    const list = biggestOrdersPreview.requested.view;
    const { model, seen } = scripted(propose(list), call("decline", { reason: "not_supported" }));
    await runViewAgent(model, orders("Show orders due in 6 minutes."), context());
    expect(seen[1]?.steps[0]?.observations).toMatchObject([{ error: "time_ignored" }]);
  });

  test("a time that is only a remark can be confirmed", async () => {
    const { model, seen } = scripted(propose(fullTrays), propose(fullTrays), propose(fullTrays));
    const request = orders("My break is 30 minutes, only show full trays");
    const result = await runViewAgent(model, request, context());
    expect(seen[1]?.steps[0]?.observations).toMatchObject([{ confirm: "time_unused" }]);
    expect(result.interpretation).toEqual({ kind: "view", view: fullTrays });
  });
});

describe("what the model cannot do", () => {
  test("an unsupported request is declined", async () => {
    const { model } = scripted(call("decline", { reason: "not_supported" }));
    const result = await runViewAgent(model, orders("Will everything be ready by 5?"), context());
    expect(result).toMatchObject({
      interpretation: { kind: "failure", reason: "not_supported" },
      proposal: null,
    });
  });

  test.each<[string, PreviewRequest, unknown]>([
    ["text instead of a tool call", tasks("x"), "Sure! <b>Done</b>"],
    ["no tool call", tasks("x"), { calls: [] }],
    ["a view with markup", tasks("x"), propose({ ...urgentTasks, html: "<script>" })],
    ["a view of another workspace", tasks("x"), propose(fullTrays)],
    ["a view that approves itself", orders("x"), propose({ ...fullTrays, approved: true })],
    ["permission it gives itself", orders("x"), call("read_records", { role: "owner" })],
    ["a tool that applies a view", orders("x"), call("apply_view", { view: fullTrays })],
    ["a tool that completes a tray", orders("x"), call("complete_tray", { trayNumber: 1 })],
    [
      "a question the contract does not allow",
      orders("x"),
      call("ask_question", { question: "?", choices: ["1", "2", "3", "4", "5"] }),
    ],
  ])("%s is refused, and the model can correct itself", async (_name, request, reply) => {
    const { model, seen } = scripted(reply, call("decline", { reason: "not_understood" }));
    const { interpretation } = await runViewAgent(model, request, context());
    expect(seen[1]?.steps[0]?.observations).toEqual([
      { error: expect.any(String) as string, message: expect.any(String) as string },
    ]);
    expect(interpretation.kind).toBe("failure");
  });

  test("it is offered only these tools", async () => {
    const { model, seen } = scripted(propose(urgentTasks));
    await runViewAgent(model, tasks("Urgent first"), context());
    expect(seen[0]?.tools.map((tool) => tool.name)).toEqual([
      "read_records",
      "test_view",
      "propose_view",
      "ask_question",
      "decline",
    ]);
  });

  test("A6 and A9: no record changes, and no names, IDs or money reach it", async () => {
    const before = context();
    const given = structuredClone(before);
    const { model, seen } = scripted(call("read_records"), propose(fullTrays), propose(fullTrays));
    await runViewAgent(model, orders("Only show full trays"), given);
    expect(given).toEqual(before);
    expect(JSON.stringify(seen)).not.toMatch(/sarah|john|price|payment|revenue/i);
  });
});

describe("limits", () => {
  const budget: Budget = { modelCalls: 3, toolCalls: 4, timeoutMs: 5_000 };
  const always = (reply: unknown) => {
    let calls = 0;
    const model: AgentModel = () => Promise.resolve((calls++, reply));
    return { model, count: () => calls };
  };

  const run = (model: AgentModel, limits = budget) => {
    let metrics: RunMetrics | undefined;
    const report = (value: RunMetrics) => (metrics = value);
    const result = runViewAgent(model, orders("x"), context(), { budget: limits, report });
    return { result, metrics: () => metrics };
  };

  test("model calls run out", async () => {
    const views = [5, 6, 7].map((minutes) =>
      call("test_view", { view: { ...fullTrays, visibility: keepWithin(minutes) } }),
    );
    const { result, metrics } = run(scripted(...views).model);
    expect((await result).interpretation).toEqual({ kind: "failure", reason: "not_understood" });
    expect(metrics()).toMatchObject({ outcome: "out_of_budget", modelCalls: 3, toolCalls: 3 });
  });

  test("tool calls run out within one reply", async () => {
    const calls = Array.from({ length: 9 }, (_, index) => ({
      tool: "test_view",
      input: { view: { ...fullTrays, visibility: keepWithin(index + 1) } },
    }));
    const { result, metrics } = run(scripted({ calls }).model);
    expect((await result).steps[0]?.observations).toHaveLength(4);
    expect(metrics()).toMatchObject({ outcome: "out_of_budget", modelCalls: 1, toolCalls: 4 });
  });

  test("the same call is not run again, and a model that insists is stopped", async () => {
    const { model, count } = always(call("read_records"));
    const { result, metrics } = run(model, { ...budget, modelCalls: 9 });
    const { steps } = await result;
    expect(steps[1]?.observations).toMatchObject([{ error: "repeated_call" }]);
    expect(count()).toBe(3);
    expect(metrics()?.outcome).toBe("stuck");
  });

  test("two unusable replies in a row end the run", async () => {
    const { model, count } = always("I think you should");
    const { result, metrics } = run(model, { ...budget, modelCalls: 9 });
    expect((await result).interpretation.kind).toBe("failure");
    expect(count()).toBe(2);
    expect(metrics()?.outcome).toBe("invalid_response");
  });

  test("a trace shows each turn without provider state, instructions or task", async () => {
    const turns: StepTrace[] = [];
    const { model } = scripted(
      { ...call("read_records"), providerState: { signature: "sig" } },
      call("decline", { reason: "not_supported" }),
    );
    await runViewAgent(model, orders("x"), context(), { trace: (turn) => turns.push(turn) });
    expect(turns).toMatchObject([
      { iteration: 1, calls: [{ tool: "read_records" }], observations: [{ clock: "16:40" }] },
      { iteration: 2, calls: [{ tool: "decline" }], observations: [{ finished: true }] },
    ]);
    expect(JSON.stringify(turns)).not.toMatch(/sig|You adapt|conversation/);
  });

  test("metrics add up tokens and hold no content", async () => {
    const usage = { inputTokens: 100, outputTokens: 10 };
    const { model } = scripted(
      { ...call("read_records"), usage },
      { ...call("decline", { reason: "not_supported" }), usage },
    );
    const { result, metrics } = run(model);
    await result;
    expect(metrics()).toEqual({
      outcome: "finished",
      modelCalls: 2,
      attempts: 2,
      retries: 0,
      toolCalls: 2,
      latencyMs: expect.any(Number) as number,
      inputTokens: 200,
      outputTokens: 20,
    });
  });

  test("a risky request that is not revised in time keeps its tested alternative", async () => {
    const { model } = scripted(propose(fullTrays));
    const one = { ...budget, modelCalls: 1 };
    const { proposal } = await runViewAgent(model, orders("Only full trays"), context(), {
      budget: one,
    });
    expect(proposal).toEqual({
      status: "warning",
      requested: fullTraysPreview.requested,
      alternative: saferTraysView,
    });
  });

  test.each<[string, AgentModel]>([
    ["fails", () => Promise.reject(new Error("key=secret"))],
    ["never answers", () => new Promise(() => {})],
  ])("a provider that %s is reported as unavailable, without details", async (_name, model) => {
    const fast = { ...budget, timeoutMs: 20 };
    const run = runViewAgent(model, orders("x"), context(), { budget: fast });
    await expect(run).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    await expect(run).rejects.not.toThrow(/secret/);
  });
});

test("the result fits the preview contract and the existing interpreter interface", async () => {
  const { model } = scripted(propose(fullTrays), propose(saferTraysView.view));
  const { proposal } = await runViewAgent(model, orders("Only full trays"), context());
  const basedOn = { viewVersion: 0, recordsVersion: 1, clock: DEMO_CLOCK };
  const response = PreviewResponseSchema.parse({ previewId: "p", basedOn, ...proposal });
  expect(response).toEqual({ ...fullTraysPreview, previewId: "p" });
  expect(response.status === "warning" && canApply(response.requested)).toBe(false);

  const interpret: Interpreter = async (request, { role, currentView }) => {
    const script = scripted(propose(urgentTasks));
    const full = { ...context(), role, currentView };
    return (await runViewAgent(script.model, request, full)).interpretation;
  };
  const answer = await interpret(tasks("Urgent first"), { role: "baker", currentView: null });
  expect(answer.kind).toBe("view");
});
