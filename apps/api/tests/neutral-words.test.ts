import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ViewSpecSchema,
  type Preferences,
  type PreviewRequest,
  type ViewSpec,
} from "@myside/contracts";
import {
  biggestOrdersPreview,
  DEMO_CLOCK,
  exampleOrders,
  fullTraysPreview,
  genericTasks,
  saferTraysView,
  traysOfFivePreview,
  urgentTasksPreview,
} from "@myside/contracts/fixtures";
import { describe, expect, test } from "vitest";
import { interpretPhrases } from "../src/modules/agent/phrases.js";
import {
  runViewAgent,
  type AgentContext,
  type PersonalAgentContext,
} from "../src/modules/agent/view-agent.js";
import type { AgentModel, ModelRequest } from "../src/modules/agent/workflow.js";
import type { Memory } from "../src/modules/memory/memory.js";
import { spokenPreview } from "../src/modules/speech/spoken-preview.js";
import { bakeryWordsIn } from "./bakery-words.js";

/*
 * The product belongs to nobody's trade. Whatever a model is told, whatever MySide answers without one, and whatever it says aloud
 * speaks of orders, units, batches, a capacity and deadlines. The model is scripted here, with the names that it is given.
 */

const fullBatches = fullTraysPreview.requested.view;
const safer = saferTraysView.view;

/** As a model writes them: it knows no other names. */
const plain = {
  schemaVersion: 1,
  source: "batches",
  layout: "cards",
  fields: ["contents", "due"],
  sort: null,
  capacity: 6,
};
const only = (keepDueWithinMinutes?: number) => ({
  rule: "full_batches_only",
  ...(keepDueWithinMinutes !== undefined && { keepDueWithinMinutes }),
});
const batchesOf = (more: object) => {
  const { sort, ...view } = { ...plain, visibility: only(), ...more };
  return sort === null ? view : { ...view, sort };
};
const call = (tool: string, input: unknown = {}) => ({ calls: [{ tool, input }] });
const propose = (view: unknown, more = {}) => call("propose_view", { view, ...more });
const changing = (changes: object) => call("propose_view", { changes });
const DECLINE = call("decline", { reason: "not_supported" });

const memory: Memory = {
  ...{ id: "secret-id", version: 1, tenantId: "a", userId: "user-1", workspace: "orders" },
  preference: { key: "sort", source: "orders", sort: { field: "pickup", direction: "asc" } },
  ...{ when: null, origin: "stated", confirmedAt: "2026-12-01T10:00:00Z" },
};
const personal: PersonalAgentContext["personal"] = {
  memories: [
    memory,
    { ...memory, id: "2", preference: { key: "layout", layout: "cards" }, when: "when I plan" },
    {
      ...{ ...memory, id: "3", when: "when it is busy" },
      preference: { key: "sort", source: "trays", sort: { field: "filled", direction: "desc" } },
    },
  ],
  settings: { version: 4, preferences: { ovenCapacity: 6, locale: null } },
};

const context = (more: Partial<AgentContext> = {}, ovenCapacity: number | null = 6) => ({
  ...{ role: "baker" as const, currentView: null },
  situation: { tasks: genericTasks, orders: exampleOrders, clock: DEMO_CLOCK, ovenCapacity },
  ...more,
});

/** Runs the agent and returns everything that the model got to read, for each of its turns. */
async function run(
  request: Partial<PreviewRequest>,
  replies: unknown[],
  about: AgentContext | PersonalAgentContext = context(),
) {
  const seen: ModelRequest[] = [];
  const model: AgentModel = (asked) => {
    seen.push(structuredClone(asked));
    return Promise.resolve(replies[seen.length - 1] ?? DECLINE);
  };
  const asked = { workspace: "orders", request: "", locale: "en", ...request } as const;
  const result = await runViewAgent(model, asked, about as AgentContext);
  return { ...result, seen, read: JSON.stringify(seen) };
}

describe("what a model is told", () => {
  const sorted = { ...safer, sort: { field: "filled", direction: "asc" } };
  const VIEWS: [string, ViewSpec | null][] = [
    ["no view yet", null],
    ["a view of batches in use", ViewSpecSchema.parse(sorted)],
    ["a view of orders in use", biggestOrdersPreview.requested.view],
  ];
  const REQUESTS = [
    ["en", "Show what matters most"],
    ["ar", "اعرض أهم شيء"],
    ["en", "Only show full batches"],
    ["ar", "اعرض الدفعات الممتلئة فقط"],
  ] as const;

  test.each(VIEWS)("is not about a bakery, with %s", async (_name, currentView) => {
    for (const [locale, request] of REQUESTS) {
      for (const role of ["owner", "baker", "personal"] as const) {
        for (const capacity of [null, 6]) {
          const about = context({ role, currentView }, capacity);
          for (const one of [about, { ...about, personal }]) {
            const { read, seen } = await run({ request, locale }, [call("read_records")], one);
            expect(seen).toHaveLength(2);
            expect(bakeryWordsIn(read)).toEqual([]);
            expect(read).not.toMatch(/pickup/i);
          }
        }
      }
    }
  });

  test("is not about a bakery in a workspace of tasks, or after a question", async () => {
    const currentView = urgentTasksPreview.requested.view;
    const tasks = { workspace: "tasks", request: "What should I do first?" } as const;
    for (const about of [context(), context({ currentView })]) {
      for (const one of [about, { ...about, personal }]) {
        const { read } = await run(tasks, [call("read_records")], one);
        expect(bakeryWordsIn(read)).toEqual([]);
        // And nothing of the other workspace.
        expect(read).not.toMatch(/\bbatch|capacity/i);
      }
    }
    const followUp = { request: "Only show full batches", question: "How many fit in one batch?" };
    const { read } = await run({ request: "6" }, [], context({ followUp }, null));
    expect(read).toContain('"statedCapacity":6');
    expect(bakeryWordsIn(read)).toEqual([]);
  });

  test("names no trade at all, and says not to assume one", async () => {
    const { seen } = await run({ request: "Only show full batches" }, []);
    const { instructions } = seen[0] ?? { instructions: "" };
    expect(JSON.stringify(seen[0])).toContain(
      "Never assume a product, a trade or a kind of business",
    );
    expect(instructions).not.toMatch(/bakery|restaurant|kitchen|factory|shop|store|clinic|cook/i);
  });

  /** What leads to each refusal, and to each warning about a view. */
  const REFUSALS: [string, string, unknown, Partial<AgentContext>?, (number | null)?][] = [
    ["capacity_not_stated", "Only show full batches", propose(batchesOf({})), {}, null],
    ["capacity_differs", "Batches of 5", propose(batchesOf({ visibility: { rule: "all" } }))],
    [
      "exception_not_stated",
      "Only show full batches",
      propose(batchesOf({ visibility: only(30) })),
    ],
    [
      "time_ignored",
      "Only full batches, but never hide anything due within the hour",
      propose(batchesOf({})),
    ],
    [
      "minutes_differ",
      "Only full batches, and whatever is due within 60 minutes",
      propose(batchesOf({ visibility: only(30) })),
    ],
    [
      "capacity_unasked",
      "Only show full batches",
      changing({
        capacity: { to: 5, words: "full batches" },
        visibility: { to: only(), words: "Only show full batches" },
      }),
      { currentView: { ...fullBatches, visibility: { rule: "all" } } as ViewSpec },
      5,
    ],
    [
      "already_known",
      "Only show full batches",
      call("ask_question", { question: "How many fit in one batch?", choices: ["5", "6"] }),
      { currentView: { ...fullBatches, visibility: { rule: "all" } } as ViewSpec },
      null,
    ],
    [
      "already_answered",
      "Full batches of 6",
      call("ask_question", { question: "How many fit in one batch?", choices: ["5", "6"] }),
      {},
      null,
    ],
    ["invalid_input", "Only show full batches", propose({ ...batchesOf({}), capacity: 0 })],
    ["invalid_input", "Only show full batches", propose({ ...batchesOf({}), fields: ["oven"] })],
    ["hides_urgent_orders", "Only show full batches", propose(batchesOf({}))],
    ["exceeds_batch_capacity", "Batches of 8", propose(batchesOf({ capacity: 8 }))],
  ];
  test.each(REFUSALS)(
    "after %s, in neutral words",
    async (error, request, reply, about = {}, capacity = 6) => {
      const { seen } = await run({ request }, [reply], context(about, capacity));
      const told = JSON.stringify(seen[1]?.steps[0]?.observations);
      expect(told).toContain(error);
      // The wrong field of one of these calls is the model's own word.
      expect(bakeryWordsIn(told.replaceAll('\\"oven\\"', ""))).toEqual([]);
      expect(told).not.toMatch(/pickup/i);
    },
  );
});

describe("the names that a model uses", () => {
  test("become those of the contract, so its view is the same as ever", async () => {
    const { proposal, interpretation } = await run({ request: "Only show full batches" }, [
      propose(batchesOf({})),
      propose(batchesOf({ visibility: only(30) })),
    ]);
    expect(interpretation).toEqual({ kind: "view", view: fullBatches });
    expect(proposal).toEqual({
      status: "warning",
      requested: fullTraysPreview.requested,
      alternative: saferTraysView,
    });
  });

  test("work for a sorting, a setting and a preference as well", async () => {
    const { interpretation } = await run({ request: "Most remaining first, as cards" }, [
      propose({
        ...{ schemaVersion: 1, source: "orders", layout: "cards", fields: ["due", "completed"] },
        sort: "most_left_first",
      }),
    ]);
    expect(interpretation).toMatchObject({
      view: { fields: ["pickup", "baked"], sort: { field: "baked", direction: "desc" } },
    });

    const mine = { ...context(), personal };
    const own = { whose: "this_person", alsoChangeView: false };
    const setting = await run(
      { request: "From now on my capacity is 5" },
      [call("change_setting", { ...own, settings: { batchCapacity: 5 } })],
      mine,
    );
    expect(setting.memory).toMatchObject({
      settings: { changes: { ovenCapacity: 5 } satisfies Partial<Preferences> },
    });
    const sorting = await run(
      { request: "Always show the latest deadlines first" },
      [
        call("remember_preference", {
          ...{ ...own, scope: "this_workspace", when: null },
          preference: { key: "sort", source: "orders", sort: "latest_due_first" },
        }),
      ],
      mine,
    );
    expect(sorting.memory).toMatchObject({
      changes: [{ preference: { sort: { field: "pickup", direction: "desc" } } }],
    });
  });

  test("what a person says stays as it is, whatever their work is", async () => {
    const own = "Only show full trays: my bakery's oven takes 6 cookies. صواني الفرن";
    const followUp = { request: own, question: "Which trays?" };
    const { seen } = await run({ request: "trays" }, [], context({ followUp }));
    const said = JSON.stringify(seen[0]?.task);
    expect(said).toContain(JSON.stringify(own).slice(1, -1));
    expect(said).toContain('"Which trays?"');
    // Also when all they say is one of the names that are translated everywhere else.
    expect(said).toContain('"text":"trays"');
    // It is still understood: the capacity comes from their own words.
    expect(said).toContain('"statedCapacity":6');
  });
});

describe("an order", () => {
  const ALL: [source: "tasks" | "orders" | "trays", name: string, sort: ViewSpec["sort"]][] = [
    ["tasks", "urgent_first", { field: "priority", direction: "asc" }],
    ["tasks", "urgent_last", { field: "priority", direction: "desc" }],
    ["orders", "earliest_due_first", { field: "pickup", direction: "asc" }],
    ["orders", "latest_due_first", { field: "pickup", direction: "desc" }],
    ["orders", "fewest_left_first", { field: "baked", direction: "asc" }],
    ["orders", "most_left_first", { field: "baked", direction: "desc" }],
    ["trays", "fullest_first", { field: "filled", direction: "asc" }],
    ["trays", "emptiest_first", { field: "filled", direction: "desc" }],
  ];
  const viewOf = (source: string, sort: unknown) =>
    source === "trays"
      ? batchesOf({ visibility: { rule: "all" }, sort })
      : { schemaVersion: 1, source, layout: "table", fields: [], sort };

  test.each(ALL)("of %s has the name %s, and no direction", async (source, name, sort) => {
    const workspace = source === "tasks" ? "tasks" : "orders";
    const { interpretation, seen } = await run({ workspace, request: "Like this" }, [
      propose(viewOf(source, name)),
    ]);
    expect(interpretation).toMatchObject({ kind: "view", view: { source, sort } });
    expect(JSON.stringify(seen[0]?.tools)).toContain(`"${name}"`);

    // A view in use, with the same name for it. A direction would have to be guessed.
    const currentView = (interpretation as { view: ViewSpec }).view;
    for (const one of [context({ currentView }), { ...context({ currentView }), personal }]) {
      const { read, seen: later } = await run({ workspace, request: "And now?" }, [], one);
      expect(JSON.stringify(later[0]?.task)).toContain(`"sort":"${name}"`);
      expect(read).not.toMatch(/"(?:asc|desc|direction)\\?"/);
    }
  });

  test("that does not exist is refused with the names that do", async () => {
    const { seen } = await run({ request: "Show my batches" }, [
      propose(batchesOf({ sort: "fullest" })),
    ]);
    const told = JSON.stringify(seen[1]?.steps[0]?.observations);
    expect(told).toContain("invalid_input");
    expect(told).toContain("fullest_first, emptiest_first");
  });

  const WISH = "Keep full batches first, but always show orders due within the next 30 minutes.";
  const wanted = batchesOf({ visibility: only(30), sort: "fullest_first" });
  test.each([
    ["the emptiest first", "emptiest_first"],
    ["the earliest first", "earliest_due_first"],
    ["none at all", null],
  ])("that the person wants is not taken for %s", async (_, sort) => {
    const { interpretation, steps } = await run({ request: WISH }, [
      propose(batchesOf({ visibility: only(30), sort })),
      propose(wanted),
    ]);
    expect(steps[0]?.observations).toMatchObject([{ error: "order_ignored" }]);
    expect(interpretation).toMatchObject({
      view: { sort: { field: "filled", direction: "asc" } },
    });
  });

  test("that the person wants stays in the safer version", async () => {
    const { proposal, steps } = await run({ request: "Only full batches, the fullest first" }, [
      propose(batchesOf({ sort: "fullest_first" })),
      propose(batchesOf({ visibility: only(30), sort: "earliest_due_first" })),
      propose(wanted),
    ]);
    expect(steps[1]?.observations).toMatchObject([{ error: "request_changed" }]);
    expect(proposal).toMatchObject({
      requested: { view: { sort: { field: "filled", direction: "asc" } } },
      alternative: { view: { sort: { field: "filled", direction: "asc" } } },
    });
  });

  test("of the empty ones first is another wish", async () => {
    const { interpretation, steps } = await run({ request: "Show the emptiest batches first" }, [
      propose(batchesOf({ visibility: { rule: "all" }, sort: "emptiest_first" })),
    ]);
    expect(steps).toHaveLength(1);
    expect(interpretation).toMatchObject({
      view: { sort: { field: "filled", direction: "desc" } },
    });
  });
});

describe("what MySide says without a model", () => {
  const REQUESTS = [
    ["en", "Help me focus"],
    ["ar", "ساعدني على التركيز"],
    ["en", "Bake a cake for me"],
  ] as const;

  test.each(REQUESTS)("in %s, to “%s”", async (locale, request) => {
    const answer = await interpretPhrases(
      { workspace: "orders", request, locale },
      { role: "baker", currentView: null },
    );
    expect(bakeryWordsIn(answer.kind === "view" ? "" : answer)).toEqual([]);
    if (answer.kind !== "question") return;
    // Each choice is a request that it understands.
    for (const choice of answer.choices) {
      const chosen = await interpretPhrases(
        { workspace: "orders", request: choice, locale },
        { role: "baker", currentView: null },
      );
      expect(chosen, choice).toMatchObject({ kind: "view" });
    }
  });

  test("aloud, about every kind of preview", () => {
    const previews = [
      fullTraysPreview,
      biggestOrdersPreview,
      traysOfFivePreview,
      urgentTasksPreview,
    ];
    for (const preview of previews) {
      for (const locale of ["en", "ar-EG"] as const) {
        const said = spokenPreview(preview, locale);
        expect(said.kind).toBe("speech");
        expect(bakeryWordsIn("text" in said ? said.text : "")).toEqual([]);
      }
    }
  });

  test("when something is refused, in the text of any error", () => {
    const src = join(import.meta.dirname, "../src");
    const texts = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".ts"))
      .flatMap((file) =>
        [
          ...readFileSync(join(src, file), "utf8").matchAll(
            /new (?:Http)?Error\(\s*(?:"[A-Z_]+",\s*)?(["`][^"`]+["`])/g,
          ),
        ].map(([, text = ""]) => text),
      );
    expect(texts.length).toBeGreaterThan(60);
    expect(texts.flatMap((text) => bakeryWordsIn(text))).toEqual([]);
  });
});
