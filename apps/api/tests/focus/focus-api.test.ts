import { randomUUID } from "node:crypto";
import type { DatasetQueryResponse, FocusResponse } from "@myside/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentModel } from "../../src/modules/agent/workflow.js";
import { engineAnalysis } from "../../src/modules/dataset-api/engine-analysis.js";
import { startServer, type Client, type TestServer } from "../server.js";

/* Through the real routes: what is remembered, for whom, and that nothing is before they have said yes. */

const ROWS = [
  ["2026-11-02", "Blue", "Mona", "EGP 200", "EGP 60"],
  ["2026-11-12", "Green", "Karim", "EGP 200", "EGP 20"],
  ["2026-11-30", "Red", "Karim", "EGP 100", "EGP 10"],
  ["2026-12-01", "Blue", "Mona", "EGP 120", "EGP 36"],
  ["2026-12-15", "Green", "Mona", "EGP 260", "EGP 26"],
  ["2026-12-31", "Red", "Karim", "EGP 100", "EGP 10"],
];
const COLUMNS = ["Day", "Room", "Coach", "Income", "Profit"];
const SAID =
  "I care about profit more than income. My monthly profit target is 100 EGP. I prefer short answers and charts.";

let server: TestServer;
let owner: Client;
let other: Client;
let datasetId: string;
/** What the model does next, and what it was told. */
let script: { tool: string; input: object }[];
let tasks: string[];
const model: AgentModel = ({ task }) => {
  tasks.push(JSON.stringify(task));
  const next = script.shift();
  if (!next) throw new Error("The model was asked, and should not have been");
  return Promise.resolve({ calls: [next] });
};

type Body<Kind> = Extract<DatasetQueryResponse, { kind: Kind }>;
async function start(hasModel = true) {
  server = await startServer({ analysis: engineAnalysis(hasModel ? model : undefined) });
  owner = await server.signIn("owner");
  other = await server.signIn("baker");
  const response = await fetch(`${server.url}/api/datasets/imports`, {
    method: "POST",
    headers: { cookie: owner.cookie, "content-type": "text/csv" },
    body: [COLUMNS, ...ROWS].map((row) => row.join(",")).join("\n"),
  });
  const read = (await response.json()) as {
    importId: string;
    columns: { index: number; name: string }[];
  };
  const { body } = await owner.post(`/api/datasets/imports/${read.importId}/confirm`, {
    ...{ actionId: randomUUID(), title: "Sessions", replaces: null, shared: true },
    columns: read.columns.map(({ index, name }) => ({
      ...{ index, name, reading: "auto", fieldClass: "internal" },
    })),
  });
  ({ id: datasetId } = body as { id: string });
}
const say = async <Kind extends DatasetQueryResponse["kind"]>(
  person: Client,
  text: string,
  kind: Kind,
  conversationId?: string,
): Promise<Body<Kind>> => {
  const { status, body } = await person.post("/api/datasets/query", {
    ...{ datasetId, text },
    ...(conversationId && { conversationId }),
  });
  const answer = body as DatasetQueryResponse;
  expect([text, status, answer.kind]).toEqual([text, 200, kind]);
  return answer as Body<Kind>;
};
const focusOf = async (person: Client) =>
  (await person.get(`/api/datasets/${datasetId}/focus`)).body as FocusResponse;
const kindsOf = ({ items }: FocusResponse) => items.map(({ content }) => content.kind).toSorted();
const confirm = (
  person: Client,
  { conversationId, proposal }: Body<"focus_proposal">,
  items?: string[],
) =>
  person.post(`/api/datasets/${datasetId}/focus/confirm`, {
    ...{ conversationId, proposalId: proposal.proposalId },
    items: items ?? proposal.items.map(({ id }) => id),
  });
const remember = async (person: Client, text = SAID) => {
  const proposed = await say(person, text, "focus_proposal");
  const { status, body } = await confirm(person, proposed);
  expect(status).toBe(200);
  return body as FocusResponse;
};
const rows = () => server.db.prepare("SELECT count(*) AS count FROM focus_items").get()?.count;
const codeOf = ({ status, body }: { status: number; body: unknown }) => [
  status,
  (body as { error: { code: string } }).error.code,
];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-04T09:00:00Z") });
  [script, tasks] = [[], []];
  await start();
});
afterEach(async () => {
  await server.stop();
  vi.useRealTimers();
});

describe("telling MySide what matters", () => {
  it("changes nothing before the person has confirmed it, and then their page", async () => {
    expect(await focusOf(owner)).toMatchObject({ items: [], briefing: null });
    const proposed = await say(owner, SAID, "focus_proposal");
    expect(
      proposed.proposal.items.map(({ text }) => text.en.replace(/[\u2066-\u2069]/g, "")),
    ).toEqual([
      "Profit matters more to you than Income",
      "You prefer short answers",
      "You prefer charts",
      "Your monthly Profit target: 100 EGP",
    ]);
    expect(rows()).toBe(0);
    expect(await focusOf(owner)).toMatchObject({ items: [], briefing: null });

    const { body } = await confirm(owner, proposed);
    const focus = body as FocusResponse;
    expect(kindsOf(focus)).toEqual(["answers", "goal", "look", "metrics"]);
    // 36 + 26 + 10
    expect(focus.briefing?.goals[0]).toMatchObject({ actual: { value: "72" }, status: "open" });
    // Whether December is all there is asked, and only the answer makes the result final.
    expect(focus.coverage.asks).toMatchObject({ to: "2026-12-31", records: 3 });
    const closed = await owner.put(`/api/datasets/${datasetId}/focus/coverage`, {
      ...{ version: focus.version, through: "2026-12-31", isComplete: true },
    });
    expect((closed.body as FocusResponse).briefing?.goals[0]?.status).toBe("missed");
    expect(tasks).toEqual([]);
  });

  it("keeps only what the person has left in", async () => {
    const proposed = await say(owner, SAID, "focus_proposal");
    const goal = proposed.proposal.items.filter(({ content }) => content.kind === "goal");
    const { body } = await confirm(
      owner,
      proposed,
      goal.map(({ id }) => id),
    );
    expect(kindsOf(body as FocusResponse)).toEqual(["goal"]);
  });

  it("can also be confirmed or refused in words", async () => {
    const first = await say(owner, SAID, "focus_proposal");
    await say(owner, "No, thanks", "focus", first.conversationId);
    expect(rows()).toBe(0);
    const second = await say(owner, SAID, "focus_proposal");
    const saved = await say(owner, "Yes please", "focus", second.conversationId);
    expect(saved.about).toBe("saved");
    expect(rows()).toBe(4);
  });

  it("is there in a new conversation, and after signing in again", async () => {
    await remember(owner);
    await owner.delete("/api/session");
    const again = await server.signIn("owner");
    expect(kindsOf(await focusOf(again))).toEqual(["answers", "goal", "look", "metrics"]);
    const told = await say(again, "How am I doing against my target?", "focus");
    expect(told.lines[0]?.en.replace(/[\u2066-\u2069]/g, "")).toMatch(
      /^Your monthly Profit target: 72 EGP of 100 EGP in December 2026, 72%\. 28 EGP still to go\./,
    );
    expect(told.next.length).toBeGreaterThan(0);
    const attention = await say(again, "What should I pay attention to?", "focus");
    expect(attention.lines.length).toBeGreaterThan(1);
  });

  it("takes the place of what was said before, and says so", async () => {
    await remember(owner);
    const proposed = await say(owner, "Change my monthly target to 80", "focus_proposal");
    expect(proposed.proposal.items[0]?.replaces?.en).toContain("100 EGP");
    await confirm(owner, proposed);
    const { items, briefing } = await focusOf(owner);
    expect(items).toHaveLength(4);
    expect(briefing?.goals).toMatchObject([{ target: { value: "80" } }]);
  });

  it("can be forgotten, which also waits for a yes", async () => {
    await remember(owner);
    const proposed = await say(owner, "Forget my previous goal.", "focus_proposal");
    expect(proposed.proposal).toMatchObject({
      action: "forget",
      items: [{ content: { kind: "goal" } }],
    });
    expect(rows()).toBe(4);
    await confirm(owner, proposed);
    expect(kindsOf(await focusOf(owner))).toEqual(["answers", "look", "metrics"]);
  });
});

describe("a proposal", () => {
  it("counts once, and only for the person and the data that it was made for", async () => {
    const proposed = await say(owner, SAID, "focus_proposal");
    // Somebody else with access to the same data.
    expect(codeOf(await confirm(other, proposed))).toEqual([404, "NOT_FOUND"]);
    const elsewhere = await owner.post("/api/datasets/example-campaigns/focus/confirm", {
      ...{ conversationId: proposed.conversationId, proposalId: proposed.proposal.proposalId },
      items: proposed.proposal.items.map(({ id }) => id),
    });
    expect(codeOf(elsewhere)).toEqual([409, "STALE_VERSION"]);
    expect(codeOf(await confirm(owner, proposed, [randomUUID()]))).toEqual([409, "STALE_VERSION"]);
    expect(rows()).toBe(0);
    expect((await confirm(owner, proposed)).status).toBe(200);
    expect(codeOf(await confirm(owner, proposed))).toEqual([409, "STALE_VERSION"]);
    expect(rows()).toBe(4);
  });

  it("is given up when somebody asks something else", async () => {
    const proposed = await say(owner, SAID, "focus_proposal");
    script = [
      { tool: "plan_query", input: { kind: "summary", measures: [{ as: "n", op: "count" }] } },
    ];
    await say(owner, "How many sessions were there?", "answer", proposed.conversationId);
    expect(codeOf(await confirm(owner, proposed))).toEqual([409, "STALE_VERSION"]);
    expect(rows()).toBe(0);
  });

  it("takes nothing that the request brings itself", async () => {
    const proposed = await say(owner, SAID, "focus_proposal");
    const { status } = await owner.post(`/api/datasets/${datasetId}/focus/confirm`, {
      ...{ conversationId: proposed.conversationId, proposalId: proposed.proposal.proposalId },
      items: proposed.proposal.items.map(({ id }) => id),
      content: { kind: "look", prefer: "tables" },
    });
    expect(status).toBe(400);
  });
});

describe("two people with the same data", () => {
  it("have their own memory, page and answers, and never each other's", async () => {
    await remember(owner);
    await remember(other, "I track income by coach. I prefer tables.");
    const [one, two] = [await focusOf(owner), await focusOf(other)];
    expect(kindsOf(two)).toEqual(["breakdown", "look", "metrics"]);
    expect([one.look, two.look]).toEqual(["charts", "tables"]);
    expect(one.briefing?.headline.en).not.toBe(two.briefing?.headline.en);
    expect(two.briefing?.goals).toEqual([]);
    expect(JSON.stringify([two.items, two.briefing])).not.toMatch(/target|short answers|100 EGP/);

    const list = (await other.get("/api/focus")).body as { items: { id: string }[] };
    expect(list.items).toHaveLength(3);
    for (const { id, version, content } of one.items) {
      expect((await other.delete(`/api/focus/${id}`)).status).toBe(404);
      expect((await other.patch(`/api/focus/${id}`, { version, content })).status).toBe(404);
    }
    expect((await focusOf(owner)).items).toEqual(one.items);
  });

  it("run only their own questions", async () => {
    const { briefing } = await remember(owner);
    const suggestionId = briefing?.actions[0]?.id ?? "";
    const mine = await owner.post("/api/datasets/query", { datasetId, suggestionId });
    expect(mine.body).toMatchObject({ kind: "answer", operation: "comparison" });
    const theirs = await other.post("/api/datasets/query", { datasetId, suggestionId });
    expect(codeOf(theirs)).toEqual([409, "STALE_VERSION"]);
  });

  it("lose it with their access to the data, and it goes with the data", async () => {
    await remember(other, "I track income by coach.");
    server.db.exec(
      `UPDATE datasets SET policy = replace(policy, '"role":"baker"', '"role":"nobody"') WHERE id = '${datasetId}'`,
    );
    expect((await other.get(`/api/datasets/${datasetId}/focus`)).status).toBe(404);
    expect((await other.get("/api/focus")).body).toEqual({ items: [] });
    await remember(owner);
    expect((await owner.delete(`/api/datasets/${datasetId}`)).status).toBe(204);
    const left = server.db.prepare("SELECT DISTINCT dataset_id AS id FROM focus_items").all();
    // How somebody likes their answers is about no data.
    expect(left.map(({ id }) => id)).toEqual([null]);
  });

  it("cannot say yes to what they were asked before they lost it", async () => {
    const proposed = await say(other, "I track income by coach.", "focus_proposal");
    server.db.exec(
      `UPDATE datasets SET policy = replace(policy, '"role":"baker"', '"role":"nobody"') WHERE id = '${datasetId}'`,
    );
    const { conversationId } = proposed;
    const typed = await other.post("/api/datasets/query", {
      datasetId,
      conversationId,
      text: "yes",
    });
    expect(typed.status).toBe(404);
    expect((await confirm(other, proposed)).status).toBe(404);
    expect(rows()).toBe(0);
  });

  it("need to be signed in", async () => {
    for (const path of ["/api/focus", `/api/datasets/${datasetId}/focus`]) {
      expect((await fetch(server.url + path)).status).toBe(401);
    }
  });
});

describe("changing it by hand", () => {
  it("keeps what can be used, and nothing that has changed since", async () => {
    const { items } = await remember(owner);
    const goal = items.find(({ content }) => content.kind === "goal");
    if (goal?.content.kind !== "goal") throw new Error("no goal");
    const { id, version, content } = goal;
    const change = (more: object, of = version) =>
      owner.patch(`/api/focus/${id}`, { version: of, content: { ...content, ...more } });
    expect((await change({ target: "60" })).status).toBe(204);
    expect((await focusOf(owner)).briefing?.goals).toMatchObject([{ status: "reached" }]);
    expect(codeOf(await change({ target: "70" }))).toEqual([409, "STALE_VERSION"]);
    for (const wrong of [
      { target: "-5" },
      { target: "1e9" },
      { target: "<b>1</b>" },
      { measure: { op: "sum", field: "Gone" } },
      { every: "minute" },
      { kind: "look", prefer: "charts" },
    ]) {
      expect((await change(wrong, 2)).status, JSON.stringify(wrong)).toBe(400);
    }
    expect((await owner.delete(`/api/focus/${id}`)).status).toBe(204);
    expect((await owner.delete(`/api/focus/${id}`)).status).toBe(404);
    expect((await focusOf(owner)).briefing?.goals).toEqual([]);
  });
});

describe("the agent", () => {
  const byRoom = {
    kind: "summary",
    groupBy: [{ field: "Room", said: "room", names: ["room"], orElse: [] }],
    measures: [{ as: "profit", op: "sum", field: "Profit", asked: "whole" }],
    sort: [{ by: "profit", direction: "desc" }],
  };

  it("knows what matters to the person, and takes it where they do not say by what", async () => {
    script = [
      { tool: "plan_query", input: byRoom },
      { tool: "plan_query", input: byRoom },
    ];
    // Nobody has said what is good, so that the person is asked.
    await say(owner, "Which room is the best?", "question");
    await remember(owner);
    [script, tasks] = [[{ tool: "plan_query", input: byRoom }], []];
    const answer = await say(owner, "Which room is the best?", "answer");
    expect(answer.result).toMatchObject({
      groups: [{ by: ["Blue"] }, { by: ["Green"] }, { by: ["Red"] }],
    });
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toContain('"person":{"matters":["Profit","Income"]}');
    // The amount of a target is not needed to choose a plan, and stays here.
    expect(tasks[0]).not.toMatch(/target|"100"/);
    // Short, and a chart first.
    expect(answer.told.map(({ kind }) => kind)).toEqual(["answer"]);
    expect(answer.displays[0]).toBe("bar");
  });

  it("answers others in full", async () => {
    script = [{ tool: "plan_query", input: byRoom }];
    const answer = await say(other, "Profit by room, highest first", "answer");
    expect(answer.told.length).toBeGreaterThan(1);
    expect(tasks[0]).not.toContain('"person":{');
  });

  it("shows an answer first from now on, if the person wants that", async () => {
    script = [{ tool: "plan_query", input: byRoom }];
    const answer = await say(owner, "Profit by room, highest first", "answer");
    const proposed = await say(
      owner,
      "Make this my default view.",
      "focus_proposal",
      answer.conversationId,
    );
    expect(proposed.proposal.items).toMatchObject([{ content: { title: "Total Profit by Room" } }]);
    // The plan never leaves the server.
    expect(JSON.stringify(proposed)).not.toContain("groupBy");
    const { body } = await confirm(owner, proposed);
    const { briefing } = body as FocusResponse;
    expect(briefing?.pictures[0]).toMatchObject({
      isFirstView: true,
      title: { en: "Total Profit by Room" },
    });
    expect(JSON.stringify(body)).not.toContain('"plan"');
  });

  const LEFT_COUNTS = "what's left at the end counts for me";
  it.each([
    [
      "in other words",
      "Honestly, what's left at the end counts for me",
      [{ said: LEFT_COUNTS, is: "matters", field: "Profit" }],
      ["metrics"],
    ],
    [
      "in Arabic",
      "أنا بهتم بالربح وهدفي 100 جنيه كل شهر",
      [
        { said: "أنا بهتم بالربح", is: "matters", field: "Profit" },
        {
          said: "وهدفي 100 جنيه كل شهر",
          is: "target",
          field: "Profit",
          amount: "100",
          every: "month",
        },
      ],
      ["goal", "metrics"],
    ],
    // An amount that the person has not said is never theirs.
    [
      "with an amount out of nowhere",
      "أنا بهتم بالربح",
      [
        { said: "أنا بهتم بالربح", is: "matters", field: "Profit" },
        { said: "أنا بهتم بالربح", is: "target", field: "Profit", amount: "5000" },
      ],
      ["metrics"],
    ],
    [
      "with a column that does not exist",
      "أنا بهتم بالربح والسعادة",
      [
        { said: "أنا بهتم بالربح", is: "matters", field: "Profit" },
        { said: "والسعادة", is: "matters", field: "Happiness" },
        { said: "والسعادة", is: "divide_by", field: "Mood" },
      ],
      ["metrics"],
    ],
  ])(
    "can understand what the code does not, %s, and only proposes it",
    async (_, text, parts, kinds) => {
      // Asked again for what it has left out, it says the same.
      script = [
        { tool: "remember", input: { parts } },
        { tool: "remember", input: { parts } },
      ];
      const proposed = await say(owner, text, "focus_proposal");
      expect(proposed.proposal.items.map(({ content }) => content.kind).toSorted()).toEqual(kinds);
      expect(rows()).toBe(0);
    },
  );

  describe("with a long text", () => {
    const LONG =
      "I run the studio. What's left at the end counts for me. Nothing says it like a picture, and please be brief.";
    const part = (said: string, is: string, more = {}) => ({ said, is, ...more });
    const matters = part(LEFT_COUNTS, "matters", { field: "Profit" });
    const who = part("I run the studio", "nothing");
    const charts = part("Nothing says it like a picture", "charts");
    const short = part("please be brief", "short_answers");
    const telling = (...parts: object[]) => ({ tool: "remember", input: { parts } });

    it("takes one request if nothing is missing", async () => {
      script = [telling(who, matters, charts, short)];
      const { proposal } = await say(owner, LONG, "focus_proposal");
      expect(proposal.items.map(({ content }) => content.kind)).toEqual([
        ...["metrics", "look", "answers"],
      ]);
      expect(proposal.leftOut).toBeUndefined();
      expect(tasks).toHaveLength(1);
    });

    it("asks once more for what is missing, and keeps what was understood", async () => {
      script = [telling(who, matters), telling(charts, short)];
      const { proposal } = await say(owner, LONG, "focus_proposal");
      expect(proposal.items.map(({ content }) => content.kind)).toEqual([
        ...["metrics", "look", "answers"],
      ]);
      expect(proposal.leftOut).toBeUndefined();
      expect(tasks).toHaveLength(2);
    });

    it("tells the person what is still missing, and asks no third time", async () => {
      script = [telling(who, matters), telling(short)];
      const { proposal, conversationId } = await say(owner, LONG, "focus_proposal");
      expect(proposal.items.map(({ content }) => content.kind)).toEqual(["metrics", "answers"]);
      expect(proposal.leftOut).toEqual(["Nothing says it like a picture"]);
      expect(tasks).toHaveLength(2);
      // Only what is on the card is kept.
      const { body } = await confirm(owner, { kind: "focus_proposal", conversationId, proposal });
      expect(kindsOf(body as FocusResponse)).toEqual(["answers", "metrics"]);
    });

    it("keeps what was understood if the second answer is of no use", async () => {
      script = [telling(who, matters), telling(part("nobody said this", "charts"))];
      const { proposal } = await say(owner, LONG, "focus_proposal");
      expect(proposal.items.map(({ content }) => content.kind)).toEqual(["metrics"]);
      expect(proposal.leftOut).toEqual(["Nothing says it like a picture", "be brief"]);
    });
  });

  it("does not lose what somebody says about themselves beside a question", async () => {
    const both = "I care about profit. Which room brought in the most, by the way?";
    const plan = { tool: "plan_query", input: byRoom };
    // The model went for the question, and looks again.
    script = [
      plan,
      {
        tool: "remember",
        input: {
          parts: [
            { said: "I care about profit", is: "matters", field: "Profit" },
            { said: "Which room brought in the most, by the way?", is: "question" },
          ],
        },
      },
    ];
    const { proposal } = await say(owner, both, "focus_proposal");
    expect(proposal.items.map(({ content }) => content.kind)).toEqual(["metrics"]);
    expect(proposal.leftOut).toEqual(["Which room brought in the most, by the way?"]);

    // If it stays with the question, the answer says what was not remembered.
    script = [plan, plan];
    const answer = await say(owner, both, "answer");
    const notes = answer.told.filter(({ kind }) => kind === "note").map(({ text }) => text.en);
    expect(notes.join()).toMatch(/You also told me about yourself: “.I care about profit.”/);
    expect(rows()).toBe(0);
  });

  it("offers to forget nothing that nobody wants to lose", async () => {
    await remember(owner);
    const text = "Nice and clear pictures, ranked, would help me";
    const wrong = { said: text, is: "forget", forget: "look" };
    script = [
      { tool: "remember", input: { parts: [wrong] } },
      { tool: "remember", input: { parts: [{ said: text, is: "charts" }] } },
    ];
    // They prefer charts already, so nothing is asked and nothing is lost.
    const answer = await say(owner, text, "focus");
    expect(answer.about).toBe("nothing");
    expect(kindsOf(await focusOf(owner))).toEqual(["answers", "goal", "look", "metrics"]);
  });
});

describe("without a model", () => {
  beforeEach(async () => {
    await server.stop();
    await start(false);
  });

  it("everything about the person works, and a question about the data says what is missing", async () => {
    await remember(owner);
    await say(owner, "How am I doing against my target?", "focus");
    const question = await owner.post("/api/datasets/query", { datasetId, text: "Profit by room" });
    expect(codeOf(question)).toEqual([503, "PROVIDER_UNAVAILABLE"]);
  });
});
