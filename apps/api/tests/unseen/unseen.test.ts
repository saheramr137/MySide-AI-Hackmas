import { randomUUID } from "node:crypto";
import type {
  DatasetFigure,
  DatasetListResponse,
  DatasetQueryResponse,
  DatasetSummary,
  DiscoveryResponse,
} from "@myside/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { AgentModel } from "../../src/modules/agent/workflow.js";
import { engineAnalysis } from "../../src/modules/dataset-api/engine-analysis.js";
import { fakeIdentity, realPerson } from "../fake-identity.js";
import { startServer, type Client, type TestServer } from "../server.js";
import { bringTable, mistakesIn, settledColumns, tables, type Question } from "./questions.js";

/*
 * What the engine and the way there make of tables that nobody has prepared them for, brought in by somebody with a personal
 * account. The model is a script that proposes what a good one would, and sometimes what a bad one would. So this shows nothing
 * about how well a model understands people: for that, ask the same questions with `npm run agent:unseen`.
 */

let replies: { tool: string; input: object }[];
const model: AgentModel = () => {
  const reply = replies.shift();
  if (!reply) throw new Error("The script has ended");
  return Promise.resolve({ calls: [reply] });
};
const identity = fakeIdentity();
let server: TestServer;
/** Everybody brings one table, and nobody sees another's. */
let person: Client;

beforeAll(async () => {
  server = await startServer({ identity, tenantId: "org", analysis: engineAnalysis(model) });
});
afterAll(() => server.stop());
beforeEach(() => {
  replies = [];
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});

const look = async (id: string) =>
  (await person.get(`/api/datasets/${id}/discovery`)).body as DiscoveryResponse;

async function check(datasetId: string, question: Question, conversationId?: string) {
  const { name, text, plan, refused } = question;
  // Told what is wrong with its plan, a good model asks. One that is only asked whether it is sure says it again.
  replies = [
    { tool: "plan_query", input: plan },
    refused
      ? { tool: "ask_question", input: { question: refused, choices: [] } }
      : { tool: "plan_query", input: plan },
  ];
  const { status, body } = await person.post("/api/datasets/query", {
    ...{ datasetId, text },
    ...(conversationId && { conversationId }),
  });
  expect(status, `${name}: ${JSON.stringify(body)}`).toBe(200);
  const answer = body as DatasetQueryResponse;
  expect(mistakesIn(answer, question), name).toEqual([]);
  if (refused) expect(answer, name).toMatchObject({ kind: "question", question: refused });
  return answer;
}

describe.each(tables)("%s", (key, table) => {
  let dataset: DatasetSummary;
  beforeAll(async () => {
    person = server.addPerson(identity, `${realPerson.id}_${key}`, "personal");
    dataset = await bringTable(server, person, key, table.title);
    const { body } = await person.get("/api/datasets");
    const mine = (body as DatasetListResponse).datasets.filter(({ source }) => source === "import");
    expect(mine.map(({ title }) => title)).toEqual([table.title]);
  });

  test("is read without help, and asks only what nobody can tell from the values", async () => {
    const { toConfirm, dataset: found } = await look(dataset.id);
    expect(found).toMatchObject({ mine: true, shared: false, version: 1 });
    const open = Object.fromEntries(
      toConfirm.map(({ field, open: kinds }) => [field, kinds.map(({ kind }) => kind)]),
    );
    const plain = [...Object.keys(table.amounts), ...(table.codes ?? [])];
    expect(open).toEqual({
      ...Object.fromEntries(plain.map((name) => [name, ["number_use"]])),
      ...table.open,
    });
    // What keeps a column from being used comes first.
    const kinds = toConfirm.map((one) => one.open[0]?.kind === "number_use");
    expect(kinds).toEqual(kinds.toSorted((a, b) => Number(a) - Number(b)));
  });

  test("offers no total of numbers that could be names", async () => {
    const { overview, questions } = await look(dataset.id);
    const texts = [...(overview ?? []), ...questions.map(({ text }) => ({ question: text }))]
      .map(({ question }) => question.en)
      .filter((text) => /total|average/i.test(text));
    for (const name of [...Object.keys(table.amounts), ...(table.codes ?? [])]) {
      expect(texts.filter((text) => text.includes(name))).toEqual([]);
    }
  });

  test("answers as somebody who calculates by hand", async () => {
    const conversations = new Map<string, string>();
    for (const question of table.questions) {
      const before = question.follows && conversations.get(question.follows);
      const answer = await check(dataset.id, question, before);
      conversations.set(question.name, answer.conversationId);
    }
  });

  test("offers totals once somebody has said what the numbers are, and they are right", async () => {
    const { status } = await person.post(`/api/datasets/${dataset.id}/readings`, {
      ...{ actionId: randomUUID(), version: 1, columns: settledColumns(table) },
    });
    expect(status).toBe(200);
    const { toConfirm, overview, questions } = await look(dataset.id);
    expect(toConfirm).toEqual([]);
    for (const [name, wanted] of Object.entries(table.amounts)) {
      const total = overview?.find(({ title }) => title.en === `Total “\u2068${name}\u2069”`);
      if (total?.answer.result.kind !== "summary") throw new Error(`no total of ${name}`);
      const [figure] = Object.values(total.answer.result.groups[0]?.figures ?? {});
      expect(Number((figure as DatasetFigure).value), name).toBeCloseTo(Number(wanted), 6);
    }
    const offered = [
      ...questions.map(({ text }) => text.en),
      ...(overview ?? []).map((o) => o.title.en),
    ];
    for (const code of table.codes ?? []) {
      expect(offered.filter((text) => /total|average/i.test(text) && text.includes(code))).toEqual(
        [],
      );
    }
    for (const question of table.settled ?? []) await check(dataset.id, question);
  });
});

test("the comparison finds a wrong figure, a missing group, a wrong order and one sum of several currencies", () => {
  const figure = (value: string | null, more: object = {}) => ({ total: { value, ...more } });
  const answer = (...groups: { by: string[]; figures: object }[]) =>
    ({ kind: "answer", result: { kind: "summary", groups } }) as unknown as DatasetQueryResponse;
  const question = {
    name: "",
    text: "",
    plan: {},
    groups: [
      [["a"], "2"],
      [["b"], "3"],
    ],
  } as Question;
  const [a, b] = [
    { by: ["a"], figures: figure("2") },
    { by: ["b"], figures: figure("3") },
  ];
  expect(mistakesIn(answer(a, b), question)).toEqual([]);
  expect(mistakesIn(answer(a, { ...b, figures: figure("4") }), question)).toHaveLength(1);
  expect(mistakesIn(answer(a), question)).toHaveLength(1);
  const ranked = { ...question, plan: { sort: [] } };
  expect(mistakesIn(answer(b, a), ranked)).toEqual([]);
  expect(mistakesIn(answer(b), ranked)).toEqual([]);
  expect(mistakesIn(answer(a, b), ranked)).toEqual(["not in order"]);
  expect(mistakesIn(answer(a), ranked)).toHaveLength(1);
  const mixed = { name: "", text: "", plan: {}, currencies: { EGP: "1", USD: "2" } };
  const byCurrency = [
    { currency: "EGP", value: "1" },
    { currency: "USD", value: "2" },
  ];
  expect(mistakesIn(answer({ by: [], figures: figure(null, { byCurrency }) }), mixed)).toEqual([]);
  expect(mistakesIn(answer({ by: [], figures: figure("3") }), mixed)).not.toEqual([]);
  expect(mistakesIn(answer(a), { ...question, refused: "Which?" })).toHaveLength(1);
});
