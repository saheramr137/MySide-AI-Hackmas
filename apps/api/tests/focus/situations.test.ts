import { randomUUID } from "node:crypto";
import type { DatasetQueryResponse, FocusContent, FocusResponse } from "@myside/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pineconeMemory } from "../../src/integrations/pinecone/memory-index.js";
import type { AgentModel } from "../../src/modules/agent/workflow.js";
import { engineAnalysis } from "../../src/modules/dataset-api/engine-analysis.js";
import { examine } from "../../src/modules/datasets/engine.js";
import { mayBeCopied, situationSaid } from "../../src/modules/focus/situations.js";
import { readStatement } from "../../src/modules/focus/statement.js";
import { publicWordsIn } from "../../src/modules/memory/public-words.js";
import { copyWorker } from "../../src/modules/memory/search-copy.js";
import { searchText } from "../../src/modules/memory/recall.js";
import { startFakePinecone, type FakePinecone } from "../fake-pinecone.js";
import recorded from "../fixtures/situations.json" with { type: "json" };
import { startServer, type Client, type TestServer } from "../server.js";
import { studio } from "./tables.js";

/*
 * What holds only in a situation: told once, found again in other words, and used for now. The index is a stand-in that gives the scores which the real
 * one gave for the same made-up sentences.
 */

const { profile } = examine(studio);
const none = { contents: [], hasAnswer: false };
type Situation = Extract<FocusContent, { kind: "situation" }>;
const read = (text: string) => readStatement(text, profile, none, true);
const only = (text: string): Omit<Situation, "kind"> | null => {
  const statement = read(text);
  const [first, ...others] = statement?.kind === "remember" ? statement.contents : [];
  return first?.kind === "situation" && others.length === 0
    ? { when: first.when, then: first.then }
    : null;
};

describe("telling about a situation", () => {
  it.each<[string, string, Situation["then"]]>([
    [
      "When I present to the management board, use charts and short answers.",
      "when I present to the management board",
      { prefer: "charts", length: "short" },
    ],
    [
      "Open the timeline when I plan next year's budget",
      "when I plan next year's budget",
      { view: "timeline" },
    ],
    [
      "Before I go on holiday, show me the records and detailed answers",
      "before I go on holiday",
      { view: "records", length: "full" },
    ],
    ["If I'm in a hurry, keep it short", "if I'm in a hurry", { length: "short" }],
    [
      "I prefer tables by room when I talk to my coaches",
      "when I talk to my coaches",
      { prefer: "tables", by: "Room" },
    ],
    [
      "لما أكون في اجتماع، استخدم جداول وإجابات قصيرة",
      "لما أكون في اجتماع",
      { prefer: "tables", length: "short" },
    ],
  ])("%s", (text, when, then) => expect(only(text)).toEqual({ when, then }));

  it.each([
    // About the data, a period or a limit.
    "When the profit is over 100, use charts",
    "Show me a chart when income falls below 200",
    "Before December, show tables",
    // Not all of it is understood, or nothing is wished.
    "When I present to the board, use charts and call my boss",
    "When I present to the board, compare it with last month",
    "When did income rise?",
    "Always show charts by room and I track profit for by planet and I like tables and short answers.",
    "Show me a table for the best coach",
    "When I am in a hurry, use charts instead of tables?",
    "I prefer short answers and charts",
  ])("is not read from: %s", (text) => {
    const contents = ((statement) => (statement?.kind === "remember" ? statement.contents : []))(
      read(text),
    );
    expect(contents.filter(({ kind }) => kind === "situation")).toEqual([]);
  });

  it("keeps several of them apart, and what else was said beside them", () => {
    const statement = read(
      "I care about profit more than income. When I am in a hurry, use short answers. Before a holiday, open the records.",
    );
    expect(statement).toMatchObject({
      kind: "remember",
      contents: [
        { kind: "metrics" },
        { kind: "situation", when: "when I am in a hurry" },
        { kind: "situation", when: "before a holiday" },
      ],
    });
  });
});

describe("speaking of one", () => {
  it.each<[string, string, boolean]>([
    ["I'm meeting the directors in an hour", "I'm meeting the directors in an hour", true],
    [
      "Hi, I have to show slides to the executives",
      "I have to show slides to the executives",
      true,
    ],
    ["I have a board meeting, how did profit change?", "I have a board meeting", false],
    ["Prepare the numbers for the board", "for the board", false],
    ["عندي اجتماع مع الإدارة بكرة", "عندي اجتماع مع الإدارة بكرة", true],
  ])("%s", (text, words, isAll) => expect(situationSaid(text, profile)).toEqual({ words, isAll }));

  it.each([
    "Which room had the highest profit in December?",
    "How did profit change by coach?",
    "Show me the records with the lowest income",
    "Compare this month with last month",
    "What should I pay attention to?",
    "How many visitors came at the weekend?",
    "My monthly profit target is 100 EGP",
  ])("is not: %s", (text) => expect(situationSaid(text, profile)).toBeNull());
});

describe("what may leave the server", () => {
  it("are phrases of a public list, whatever was said around them", () => {
    const said =
      "I'm meeting Salma Adel of Fictional Ltd in Giza at 14:30 about the 250,000 EGP deal with the board";
    expect(searchText(said, ["when I am in a hurry"])).toBe(
      "presenting to the management board, in a meeting",
    );
    expect(searchText("My knee hurts and I owe Omar 300", ["when I am in a hurry"])).toBe("");
  });

  it("are never the words of a condition that says something of the table, or a number", () => {
    expect(mayBeCopied("when I talk to the board", profile)).toBe(true);
    for (const when of [
      "when I look at Blue",
      "when I check the income",
      "when I meet Mona",
      "when I call the 3 biggest clients",
      "when I write to a@b.test",
    ])
      expect(mayBeCopied(when, profile)).toBe(false);
  });

  it("has no name, number or day in its list", () => {
    for (const one of ["Monday", "Cairo", "Ahmed", "2026", "sick", "pregnant", "salary", "ill"])
      expect(publicWordsIn(one)).toEqual([]);
  });
});

/* Through the routes */

const ROWS = [
  ["2026-11-02", "Blue", "Mona", "EGP 200", "EGP 60"],
  ["2026-11-12", "Green", "Karim", "EGP 200", "EGP 20"],
  ["2026-11-30", "Red", "Karim", "EGP 100", "EGP 10"],
  ["2026-12-01", "Blue", "Mona", "EGP 120", "EGP 36"],
  ["2026-12-15", "Green", "Mona", "EGP 260", "EGP 26"],
  ["2026-12-31", "Red", "Karim", "EGP 100", "EGP 10"],
];
/** What each of the recorded conditions wishes, the oldest first. All seven want something else. */
const WISHES = [
  "open the comparison and use short answers",
  "open the records",
  "use short answers",
  "use tables and detailed answers",
  "use charts and detailed answers",
  "use charts and short answers",
  "use tables",
];
type Body<Kind> = Extract<DatasetQueryResponse, { kind: Kind }>;
let pinecone: FakePinecone;
let server: TestServer;
let owner: Client;
let other: Client;
let datasetId: string;
let work: () => Promise<void>;
let isConnected: boolean;
let script: { tool: string; input: object }[];
const model: AgentModel = () => {
  const next = script.shift();
  if (!next) throw new Error("The model was asked, and should not have been");
  return Promise.resolve({ calls: [next] });
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-04T09:00:00Z") });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  pinecone = await startFakePinecone();
  pinecone.state.scoreOf = (query, text) => {
    const found = recorded.searches.find((one) => one.text === query);
    const score = found?.scores[recorded.conditions.indexOf(text)];
    if (score === undefined) throw new Error(`Not recorded: ${query}`);
    return score;
  };
  const copy = pineconeMemory({ baseUrl: pinecone.url, apiKey: "pcsk_made_up_key_of_a_test" });
  isConnected = true;
  script = [];
  server = await startServer({
    analysis: engineAnalysis(model),
    memoryIndex: () => (isConnected ? copy.search : undefined),
  });
  work = () => copyWorker(server.db, copy).run();
  owner = await server.signIn("owner");
  other = await server.signIn("baker");
  datasetId = await bring(owner);
});
afterEach(async () => {
  await server.stop();
  await pinecone.stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function bring(person: Client): Promise<string> {
  const response = await fetch(`${server.url}/api/datasets/imports`, {
    method: "POST",
    headers: { cookie: person.cookie, "content-type": "text/csv" },
    body: [["Day", "Room", "Coach", "Income", "Profit"], ...ROWS]
      .map((row) => row.join(","))
      .join("\n"),
  });
  const { importId, columns } = (await response.json()) as {
    importId: string;
    columns: { index: number; name: string }[];
  };
  const { body } = await person.post(`/api/datasets/imports/${importId}/confirm`, {
    ...{ actionId: randomUUID(), title: "Sessions", replaces: null, shared: true },
    columns: columns.map(({ index, name }) => ({
      ...{ index, name, reading: "auto", fieldClass: "internal" },
    })),
  });
  return (body as { id: string }).id;
}
const say = async <Kind extends DatasetQueryResponse["kind"]>(
  person: Client,
  text: string,
  kind: Kind,
  more: object = {},
): Promise<Body<Kind>> => {
  const { status, body } = await person.post("/api/datasets/query", { datasetId, text, ...more });
  const answer = body as DatasetQueryResponse;
  expect([text, status, answer.kind]).toEqual([text, 200, kind]);
  return answer as Body<Kind>;
};
const remember = async (person: Client, text: string) => {
  const { conversationId, proposal } = await say(person, text, "focus_proposal");
  const { body } = await person.post(`/api/datasets/${datasetId}/focus/confirm`, {
    ...{ conversationId, proposalId: proposal.proposalId },
    items: proposal.items.map(({ id }) => id),
  });
  return body as FocusResponse;
};
const pageOf = async (person: Client, now?: string) =>
  (await person.get(`/api/datasets/${datasetId}/focus${now ? `?now=${now}` : ""}`))
    .body as FocusResponse;
/** Seven situations, one after the other, and what matters to them. */
async function tellAll(person: Client): Promise<FocusResponse> {
  let page = await remember(person, "I care about profit. I prefer tables.");
  for (const [index, when] of recorded.conditions.entries()) {
    vi.setSystemTime(Date.now() + 60_000);
    page = await remember(person, `${when.replace(/^w/, "W")}, ${WISHES[index]}.`);
  }
  return page;
}
const allow = (person: Client, isAllowed = true) => person.put("/api/memory/copy", { isAllowed });
const plain = (text = "") => text.replace(/[\u2066-\u2069]/g, "");
const DIRECTORS = "I'm meeting the directors in an hour";

describe("finding one in other words", () => {
  it("finds the oldest of seven with the index, and shows the usual page without it", async () => {
    const usual = await tellAll(owner);
    expect(usual.items.filter(({ content }) => content.kind === "situation")).toHaveLength(7);
    await allow(owner);
    await work();

    const found = await say(owner, DIRECTORS, "focus");
    const { intent, about, lines } = found;
    expect([about, intent?.view, intent?.whatIf]).toEqual(["situation", "compare", null]);
    expect(plain(lines[0]?.en)).toBe(
      "For “when I present to the management board” you told me: Compare and short answers. That is how your page looks now.",
    );
    // The page of this situation is another one, and the usual one is as it was.
    const now = await pageOf(owner, intent?.situation);
    expect([now.layout.view, now.situation?.when]).toEqual([
      "compare",
      "when I present to the management board",
    ]);
    expect(plain(now.layout.because?.en)).toBe(
      "Because you told me: “when I present to the management board”",
    );
    expect(await pageOf(owner)).toEqual(usual);

    // The same words without the index: nothing that was told says them, so the model is asked, and the page stays.
    isConnected = false;
    script = [
      { tool: "ask_question", input: { question: "What do you want to see?", choices: [] } },
    ];
    const without = await say(owner, DIRECTORS, "question");
    expect(without).not.toHaveProperty("intent");
  });

  it.each([
    ["I'm off next week", "before I go on holiday"],
    ["Running late today", "when I am in a hurry"],
    ["We have a new hire joining today", "when a new colleague starts"],
    ["عندي اجتماع مع مجلس الإدارة بكرة", "when I present to the management board"],
  ])("understands “%s”", async (text, when) => {
    await tellAll(owner);
    await allow(owner);
    await work();
    const { intent } = await say(owner, text, "focus");
    expect((await pageOf(owner, intent?.situation)).situation?.when).toBe(when);
  });

  it("takes none that only comes near, and sends nothing of a question about data", async () => {
    await tellAll(owner);
    await allow(owner);
    await work();
    script = [
      { tool: "ask_question", input: { question: "What do you want to see?", choices: [] } },
    ];
    await say(owner, "I'm negotiating a contract", "question");
    const before = pinecone.sent.length;
    script = [
      {
        tool: "ask_question",
        input: { question: "Which period do you mean?", choices: [] },
      },
    ];
    await say(owner, "Which room had the highest profit for Mona in December?", "question");
    expect(pinecone.sent).toHaveLength(before);
  });

  it("says the same words without any index", async () => {
    isConnected = false;
    await tellAll(owner);
    const { intent } = await say(owner, "I'm presenting to the management board", "focus");
    expect(intent).toMatchObject({ view: "compare" });
    expect(pinecone.sent).toHaveLength(0);
  });

  it("asks which one, if two come close", async () => {
    await tellAll(owner);
    await allow(owner);
    await work();
    const real = pinecone.state.scoreOf;
    pinecone.state.scoreOf = (query, text) =>
      text === "when something goes wrong" ? 0.875 : (real?.(query, text) ?? 0);
    const { choices } = await say(owner, DIRECTORS, "question");
    expect(choices).toEqual([
      "when I present to the management board",
      "when something goes wrong",
    ]);
    // A choice says it in the same words, which need no index.
    isConnected = false;
    const { intent } = await say(owner, choices[1] ?? "", "focus");
    expect((await pageOf(owner, intent?.situation)).look).toBe("tables");
  });
});

describe("beside a question", () => {
  const query = {
    tool: "plan_query",
    input: {
      kind: "summary",
      measures: [{ as: "m1", op: "sum", field: "Profit" }],
      groupBy: [{ field: "Room" }],
      limit: 10,
    },
  };
  it("changes how the answer is said and shown, and never a number", async () => {
    await tellAll(owner);
    await allow(owner);
    await work();
    const question = "How much profit did each room make?";
    script = [query];
    const usual = await say(owner, question, "answer");
    script = [query];
    const now = await say(owner, `I'm meeting the directors. ${question}`, "answer");
    expect(now.result).toEqual(usual.result);
    expect(plain(now.situation?.text.en)).toBe(
      "Because you told me: “when I present to the management board”",
    );
    expect(usual).not.toHaveProperty("situation");
    expect(now.told.length).toBeLessThan(usual.told.length);
  });

  it("follows the situation that the page is in", async () => {
    const { items } = await tellAll(owner);
    const travelling = items.find(
      ({ content }) => content.kind === "situation" && content.when === "while I am travelling",
    );
    script = [query];
    const question = "How much profit did each room make?";
    const answer = await say(owner, question, "answer", { situation: travelling?.id });
    expect([answer.displays[0], answer.situation?.id]).toEqual(["bar", travelling?.id]);
  });
});

describe("the copy", () => {
  it("has only the words of situations that may leave, under a hash, and nothing of what they wish", async () => {
    await allow(owner);
    await tellAll(owner);
    await remember(owner, "When I look at Blue, use charts.");
    await work();
    expect(pinecone.entries().map(({ chunk_text }) => chunk_text)).toEqual(recorded.conditions);
    expect(new Set(pinecone.entries().map(({ scope }) => scope))).toEqual(new Set(["data"]));
    const everything = pinecone.sent.map(({ path, body }) => path + body).join("\n");
    expect(everything).not.toMatch(/Blue|Mona|Profit|user-|short|charts|tables|Sessions|100/);
  });

  it("follows a correction and a forgotten one, and an old answer does not count", async () => {
    await tellAll(owner);
    await allow(owner);
    await work();
    const board = (await pageOf(owner)).items.find(
      ({ content }) =>
        content.kind === "situation" && content.when === "when I present to the management board",
    );
    const content = {
      ...{ kind: "situation", when: "when I am in a hurry to leave" },
      then: { prefer: "charts" },
    };
    expect(
      (await owner.patch(`/api/focus/${board?.id}`, { version: board?.version, content })).status,
    ).toBe(204);
    // Before the copy has heard of it, its answer is about what was there before.
    script = [
      { tool: "ask_question", input: { question: "What do you want to see?", choices: [] } },
    ];
    await say(owner, DIRECTORS, "question");
    await work();
    expect(pinecone.entries().find(({ _id }) => _id === board?.id)).toMatchObject({
      ...{ version: 2, chunk_text: "when I am in a hurry to leave" },
    });
    expect((await owner.delete(`/api/focus/${board?.id}`)).status).toBe(204);
    await work();
    expect(pinecone.entries().some(({ _id }) => _id === board?.id)).toBe(false);
  });

  it("is deleted when the person takes the consent back, and with the dataset", async () => {
    await tellAll(owner);
    await allow(owner);
    await work();
    expect(pinecone.entries()).toHaveLength(7);
    expect((await allow(owner, false)).body).toMatchObject({ isAllowed: false, removing: 7 });
    const before = pinecone.sent.length;
    script = [
      { tool: "ask_question", input: { question: "What do you want to see?", choices: [] } },
    ];
    await say(owner, DIRECTORS, "question");
    expect(pinecone.sent).toHaveLength(before);
    await work();
    expect(pinecone.entries()).toEqual([]);

    await allow(owner);
    await work();
    expect(pinecone.entries()).toHaveLength(7);
    expect((await owner.delete(`/api/datasets/${datasetId}`)).status).toBe(204);
    await work();
    expect(pinecone.entries()).toEqual([]);
  });

  it("is searched for one person only, in a place that only they have", async () => {
    await tellAll(owner);
    await allow(owner);
    await allow(other);
    await remember(other, "When I am in a hurry, use charts.");
    await work();
    expect(pinecone.namespaces()).toHaveLength(2);
    script = [
      { tool: "ask_question", input: { question: "What do you want to see?", choices: [] } },
    ];
    await say(other, DIRECTORS, "question");
    // A link with the situation of somebody else shows the usual page.
    const foreign = (await pageOf(owner)).items.find(
      ({ content }) => content.kind === "situation",
    )?.id;
    expect((await pageOf(other, foreign)).situation).toBeNull();
  });

  it("is no reason to fail: without an answer the page stays as usual", async () => {
    await tellAll(owner);
    await allow(owner);
    await work();
    pinecone.state.answer = { status: 500, body: "the directors" };
    script = [
      { tool: "ask_question", input: { question: "What do you want to see?", choices: [] } },
    ];
    await say(owner, DIRECTORS, "question");
  });
});
