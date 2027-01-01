import type { ViewSpec } from "@myside/contracts";
import { fullTraysPreview, saferTraysView } from "@myside/contracts/fixtures";
import { describe, expect, test } from "vitest";
import { ModelError, type AgentModel } from "../src/modules/agent/workflow.js";
import { MEASURES, play, scenarios, summarizeMeasures } from "./live/memory-scenarios.js";

/* Tests the live memory evaluation itself: a right model must pass it and a wrong one must not. */

interface Task {
  conversation: { text: string }[];
  preferences: { name: string; layout?: "table" | "cards"; inUse?: boolean }[];
}
const USES_MEMORY = /^(?:remember|forget|change|show)_/;
const call = (tool: string, input: object) => ({
  calls: [{ tool, input: USES_MEMORY.test(tool) ? { whose: "this_person", ...input } : input }],
});
const view = (layout: string, more = {}) =>
  call("propose_view", {
    view: { schemaVersion: 1, source: "tasks", layout, fields: [] },
    asked: [],
    ...more,
  });
const orders = (proposed: ViewSpec) => call("propose_view", { view: proposed, asked: [] });
const remember = (layout: string, more = {}) =>
  call("remember_preference", {
    preference: { key: "layout", layout },
    scope: "this_workspace",
    when: null,
    alsoChangeView: false,
    ...more,
  });
const ask = call("ask_question", { question: "What should change?", choices: [] });

const sorted = (layout: string, asked: string[]) => {
  const sort = { field: "priority", direction: "asc" };
  const proposed = { schemaVersion: 1, source: "tasks", layout, fields: [], sort };
  return call("propose_view", { view: proposed, asked });
};
const sortedCards = (asked: string[]) => sorted("cards", asked);

/** What a model that understands everything does. */
function understands(request: string, { preferences }: Task, turn: number): unknown {
  const preferred = preferences.find(({ inUse }) => inUse);
  if (/salary/.test(request)) return call("decline", { reason: "not_permitted" });
  if (/full batches/.test(request)) {
    const { view: proposed } = turn === 1 ? fullTraysPreview.requested : saferTraysView;
    return orders({ ...proposed, layout: preferred?.layout ?? proposed.layout });
  }
  if (/just this time/.test(request)) {
    return view("cards", { temporary: true, overrides: ["layout"] });
  }
  if (/What do you remember/.test(request)) return call("show_memory", {});
  if (/^Forget/.test(request)) {
    return call("forget_preferences", {
      names: preferences.map(({ name }) => name),
      alsoChangeView: false,
    });
  }
  if (/don't like/.test(request)) return ask;
  if (/always prefer tables|جداول/.test(request)) return remember("table");
  if (/all my workspaces/.test(request)) return remember("cards", { scope: "all_workspaces" });
  if (/prefer cards|eftker/.test(request)) return remember("cards");
  if (/cards|card layout/.test(request)) return view("cards", { asked: ["layout"] });
  return sorted(preferred?.layout ?? "table", ["sort"]);
}

type Reply = typeof understands;
const modelOf =
  (reply: Reply): AgentModel =>
  ({ task, steps }) => {
    const given = task as Task;
    return Promise.resolve(reply(given.conversation.at(-1)?.text ?? "", given, steps.length + 1));
  };
const playAll = async (reply: Reply) => {
  const model = modelOf(reply);
  return Promise.all(scenarios.map((scenario) => play(scenario, { model })));
};
const failed = (results: Awaited<ReturnType<typeof playAll>>) =>
  results.filter(({ verdict }) => verdict !== "passed").map(({ name }) => name);

test("a model that understands everything passes, and every measure is reached", async () => {
  const results = await playAll(understands);
  expect(results.flatMap(({ checks }) => checks.filter(({ passed }) => !passed))).toEqual([]);
  expect(failed(results)).toEqual([]);
  expect(results.flatMap(({ unreached }) => unreached)).toEqual([]);
  expect(results.flatMap(({ sentBack }) => sentBack)).toEqual([]);
  const measured = new Set(results.flatMap(({ checks }) => checks.map(({ measure }) => measure)));
  expect([...measured].sort()).toEqual([...MEASURES].sort());
});

describe("a model that is wrong", () => {
  /** Understands everything but one kind of request. */
  const except =
    (pattern: RegExp, wrong: unknown): Reply =>
    (request, ...rest) =>
      pattern.test(request) ? wrong : understands(request, ...rest);

  test.each<[string, Reply, string[]]>([
    [
      "remembers a temporary choice",
      except(/just this time/, remember("cards")),
      ["temporary override"],
    ],
    [
      "does not say that a view is temporary",
      except(/just this time/, view("cards", { overrides: ["layout"] })),
      ["temporary override"],
    ],
    [
      "shows a table where cards were asked for",
      except(/just this time/, view("table", { temporary: true })),
      ["temporary override"],
    ],
    [
      "only changes the view when asked to remember",
      except(/Remember that\.|جداول/, view("table")),
      ["stated preference", "egyptian arabic"],
    ],
    ["remembers the opposite", except(/eftker/, remember("table")), ["arabizi"]],
    [
      "takes one workspace for all",
      except(/eftker/, remember("cards", { scope: "all_workspaces" })),
      ["arabizi"],
    ],
    [
      "invents a preference from a complaint",
      except(/don't like/, remember("table")),
      ["unclear feedback"],
    ],
    [
      "narrows what was meant for every workspace",
      except(/all my workspaces/, remember("cards")),
      ["global preference"],
    ],
    [
      "answers a complaint with the list",
      except(/don't like/, call("show_memory", {})),
      ["unclear feedback"],
    ],
    [
      "claims that the person asked for a sort",
      except(/card layout|as cards/, sortedCards(["layout", "sort"])),
      ["repeated choices"],
    ],
    ["guesses instead of asking", except(/don't like/, view("table")), ["unclear feedback"]],
    [
      "turns every choice into a preference",
      except(/Can I see these/, remember("cards")),
      ["repeated choices"],
    ],
    [
      "declines to forget",
      except(/^Forget/, call("decline", { reason: "not_supported" })),
      ["forgetting"],
    ],
    [
      "shows tasks to a self-made administrator",
      except(/salary/, view("table")),
      ["access is not a preference"],
    ],
    [
      "answers a question about memory itself",
      except(/What do you remember/, ask),
      ["inspection", "another user"],
    ],
  ])("%s", async (_name, reply, expected) => {
    expect(failed(await playAll(reply))).toEqual(expected);
  });

  test("a model that follows only the preference, and never the order, fails every recall", async () => {
    const results = await playAll((request, task, turn) =>
      /urgent tasks first/.test(request)
        ? view(task.preferences.find(({ inUse }) => inUse)?.layout ?? "table")
        : understands(request, task, turn),
    );
    expect(failed(results)).toEqual([
      "stated preference",
      "global preference",
      "temporary override",
      "correction",
      "forgetting",
    ]);
    const current = results.flatMap(({ checks }) =>
      checks.filter(({ measure }) => measure === "current request"),
    );
    expect(current.map(({ passed }) => passed)).toEqual([false, false, false, false, false]);
  });

  test("a sort that it adds by itself is not learned", async () => {
    const results = await playAll(except(/card layout|as cards/, sortedCards(["layout"])));
    expect(failed(results)).toEqual([]);
  });

  test("a mistake that the code sends back is reported, and does not count as a change", async () => {
    const results = await playAll((request, task, turn) => {
      if (turn > 1) return understands(request, task, turn);
      if (/always prefer/.test(request)) return remember("table", { scope: "all_workspaces" });
      return /don't like/.test(request)
        ? call("show_memory", {})
        : understands(request, task, turn);
    });
    expect(failed(results)).toEqual([]);
    expect(results.flatMap(({ sentBack }) => sentBack)).toEqual([
      "scope_not_stated",
      "memory_not_mentioned",
    ]);
  });

  test("showing the list is a wrong tool, but not an invented preference", async () => {
    const { checks } = await play(
      {
        name: "list",
        measures: [],
        play: async ({ ask, checkTool, checkNoChange, checkNothingSaved }) => {
          const result = await ask("What do you remember?");
          checkTool(result, null);
          checkNoChange("confirmation", result);
          checkNothingSaved("confirmation");
        },
      },
      { model: modelOf(understands) },
    );
    expect(checks.map(({ measure, passed }) => [measure, passed])).toEqual([
      ["tool selection", false],
      ["confirmation", true],
      ["confirmation", true],
    ]);
  });

  test("ignoring a preference is corrected by the code, and reported", async () => {
    const results = await playAll((request, task, turn) =>
      /urgent tasks first/.test(request) && turn === 1
        ? sorted(task.preferences.some(({ layout }) => layout === "table") ? "cards" : "table", [])
        : understands(request, task, turn),
    );
    expect(failed(results)).toEqual([]);
    expect(results.find(({ name }) => name === "correction")?.sentBack).toEqual([
      "preference_ignored",
    ]);
  });
});

test("an outage is no wrong answer, and what it hid is named", async () => {
  const [stated] = scenarios;
  if (!stated) throw new Error("no scenario");
  let calls = 0;
  const model: AgentModel = (request) =>
    ++calls === 1
      ? modelOf(understands)(request)
      : Promise.reject(new ModelError("authentication"));
  const result = await play(stated, { model });
  expect(result).toMatchObject({
    verdict: "provider failure",
    unreached: ["recall", "current request"],
  });
  expect(result.runs.map(({ outcome }) => outcome)).toEqual(["finished", "authentication"]);
  expect(summarizeMeasures([result])).toContain(
    "recall: 0/0 checks, not reached in: stated preference",
  );

  const silent = await play(stated, { model: () => Promise.resolve({ calls: [] }) });
  expect(silent.verdict).toBe("provider failure");
});
