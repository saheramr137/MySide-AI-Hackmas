import { randomUUID } from "node:crypto";
import type { DatasetQueryResponse, DatasetSummary, ImportPreview } from "@myside/contracts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AgentModel } from "../../src/modules/agent/workflow.js";
import { engineAnalysis } from "../../src/modules/dataset-api/engine-analysis.js";
import { fakeIdentity } from "../fake-identity.js";
import { startServer, type Client, type TestServer } from "../server.js";
import { answerIn, textOf, type Answer } from "./talk.js";
import { csvOf } from "./retail.js";

/*
 * A suggestion was made for an answer from before. Whoever uses it gets what is true now: with the access that they have now, of the
 * table as it is now, with every condition of that answer, and the conversation goes on from there.
 */

const COLUMNS = ["Day", "Room", "Coach", "Income (EGP)", "Pay (EGP)"];
const ROWS = [
  ["2026-01-10", "Blue", "Mona", "100", "41"],
  ["2026-01-20", "Green", "Karim", "50", "42"],
  ["2026-02-05", "Blue", "Mona", "200", "43"],
  ["2026-02-15", "Green", "Mona", "250", "44"],
  ["2026-02-16", "Green", "Karim", "70", "45"],
];
const byRoom = {
  kind: "summary",
  where: [
    { field: "Coach", op: "equals", value: "Mona", said: "Mona" },
    { field: "Day", op: "equals", value: "2026-02" },
  ],
  groupBy: [{ field: "Room" }],
  measures: [
    { as: "income", op: "sum", field: "Income (EGP)" },
    { as: "sessions", op: "count" },
  ],
  sort: [{ by: "income", direction: "desc" }],
};
const QUESTION = "Income and sessions of Mona by room in February 2026";

let server: TestServer;
let owner: Client;
let colleague: Client;
let input: object = byRoom;
let tasks: unknown[];
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-10T09:00:00Z") });
  [input, tasks] = [byRoom, []];
  const model: AgentModel = ({ task }) => {
    tasks.push(structuredClone(task));
    return Promise.resolve({ calls: [{ tool: "plan_query", input }] });
  };
  const identity = fakeIdentity();
  server = await startServer({ identity, tenantId: "made-up", analysis: engineAnalysis(model) });
  owner = server.addPerson(identity, "owner", "owner");
  colleague = server.addPerson(identity, "colleague", "baker");
});
afterEach(async () => {
  await server.stop();
  vi.useRealTimers();
});

/** Nobody can ask as fast as a test. */
const wait = () => vi.setSystemTime(Date.now() + 60_000);
async function bring(rows: readonly string[][], columns = COLUMNS, more: object = {}) {
  const response = await fetch(`${server.url}/api/datasets/imports`, {
    method: "POST",
    headers: { cookie: owner.cookie, "content-type": "text/csv" },
    body: csvOf(columns, rows),
  });
  const read = (await response.json()) as Extract<ImportPreview, { status: "ready" }>;
  const { status, body } = await owner.post(`/api/datasets/imports/${read.importId}/confirm`, {
    ...{ actionId: randomUUID(), title: "Sessions", replaces: null, shared: true },
    columns: read.columns.map(({ index, name }) => ({
      ...{ index, name, reading: "auto" },
      fieldClass: name.startsWith("Pay") ? "personal" : "internal",
    })),
    ...more,
  });
  if (status !== 200) throw new Error(JSON.stringify(body));
  return body as DatasetSummary;
}
const ask = async (person: Client, datasetId: string, more: object = {}, text = QUESTION) => {
  wait();
  const { body } = await person.post("/api/datasets/query", { datasetId, text, ...more });
  return answerIn(body as DatasetQueryResponse);
};
const use = (person: Client, { conversationId, answerId }: Answer, followUpId: string) => {
  wait();
  return person.post("/api/datasets/query", { conversationId, answerId, followUpId });
};
const incomes = ({ result }: Answer) =>
  result.kind === "summary"
    ? result.groups.map(({ by, figures }) => {
        const { income } = figures;
        return [by[0], income && ("current" in income ? income.current : income).value];
      })
    : [];

it("keeps every condition of the answer that it goes on from", async () => {
  const { id } = await bring(ROWS);
  const answer = await ask(owner, id);
  expect(incomes(answer)).toEqual([
    ["Green", "250"],
    ["Blue", "200"],
  ]);
  expect(answer.followUps.length).toBeGreaterThan(2);
  for (const { id: followUpId, text } of answer.followUps) {
    const next = answerIn((await use(owner, answer, followUpId)).body as DatasetQueryResponse);
    const { filters } = next.result.evidence;
    expect({ text: text.en, filters }).toMatchObject({
      filters: expect.arrayContaining([
        expect.objectContaining({ field: "Coach", op: "equals", value: "Mona" }),
      ]) as unknown,
    });
    // The same month, or that month beside the one that the suggestion names.
    const days = next.periods?.current ?? filters.find(({ field }) => field === "Day");
    expect({ text: text.en, days }).toMatchObject({
      days: { from: "2026-02-01", to: "2026-02-28" },
    });
  }
  // None of them needed the model.
  expect(tasks).toHaveLength(1);
});

it("never answers from the table as it was before", async () => {
  const { id } = await bring(ROWS);
  const before = await ask(owner, id);
  const suggestion = before.followUps[0]?.id ?? "";
  const changed = ROWS.map(([day = "", room = "", coach = "", income = "", pay = ""]) => [
    ...[day, room, coach, String(Number(income) * 3), pay],
  ]);
  await bring(changed, COLUMNS, { replaces: { datasetId: id, version: 1 } });

  const refused = await use(owner, before, suggestion);
  expect(refused.status).toBe(409);
  expect(refused.body).toMatchObject({ error: { code: "STALE_VERSION" } });
  expect(JSON.stringify(refused.body)).not.toMatch(/\d{2}/);

  // In the same conversation, the next answer and what follows from it are about the new one.
  const { conversationId } = before;
  const now = await ask(owner, id, { conversationId });
  expect(now.result.evidence.dataset.version).toBe(2);
  expect(incomes(now)).toEqual([
    ["Green", "750"],
    ["Blue", "600"],
  ]);
  for (const { id: followUpId } of now.followUps) {
    const next = answerIn((await use(owner, now, followUpId)).body as DatasetQueryResponse);
    expect(next.result.evidence.dataset.version).toBe(2);
    expect(textOf(next)).not.toMatch(/\b(?:250|200) EGP/);
  }
});

it("has nothing of a column that the person may not see, and ends with their access", async () => {
  const { id } = await bring(ROWS);
  const own = await ask(owner, id);
  const theirs = await ask(colleague, id);
  // "Pay" is only for the owner. For the other person it does not exist, also not as a suggestion.
  const all: unknown[] = [theirs];
  for (const { id: followUpId } of theirs.followUps)
    all.push((await use(colleague, theirs, followUpId)).body);
  expect(JSON.stringify(all)).not.toMatch(/Pay|\b4[1-5]\b/);

  const suggestion = theirs.followUps[0]?.id ?? "";
  // The answer of somebody else is not there, whoever asks.
  expect((await use(colleague, own, own.followUps[0]?.id ?? "")).status).toBe(404);
  await bring(ROWS, COLUMNS, { shared: false, replaces: { datasetId: id, version: 1 } });
  const refused = await use(colleague, theirs, suggestion);
  expect(refused.status).toBe(404);
  expect(JSON.stringify(refused.body)).not.toMatch(/Mona|EGP|Room/);
});

it("goes on from the answer that was used, also if there is a newer one", async () => {
  const { id } = await bring(ROWS);
  const first = await ask(owner, id);
  const { conversationId } = first;
  input = { kind: "summary", measures: [{ as: "n", op: "count" }] };
  await ask(owner, id, { conversationId }, "How many sessions are there at all?");
  const compare = first.followUps.find(({ text }) => /^Compare with January 2026$/.test(text.en));
  const compared = answerIn(
    (await use(owner, first, compare?.id ?? "")).body as DatasetQueryResponse,
  );
  expect(incomes(compared)).toEqual([
    ["Green", "250"],
    ["Blue", "200"],
  ]);
  await ask(owner, id, { conversationId }, "and how many of them?");
  const { previousPlan } = tasks.at(-1) as {
    previousPlan?: { compare?: object; where?: object[] };
  };
  expect(previousPlan?.compare).toMatchObject({ current: { from: "2026-02-01" } });
  expect(previousPlan?.where).toHaveLength(1);
});
