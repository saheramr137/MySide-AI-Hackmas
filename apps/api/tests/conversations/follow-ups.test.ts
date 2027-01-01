import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { engineAnalysis } from "../../src/modules/dataset-api/engine-analysis.js";
import { startServer, type Client } from "../server.js";
import { answerIn, plan, startTalk, textOf, type Answer } from "./talk.js";

/* The next questions that the server offers with an answer. They need no model, and the browser only ever has their IDs. */

const table = {
  title: "Sessions",
  columns: ["Day", "Room", "Coach", "Income (EGP)"],
  rows: [
    ["2026-01-10", "Blue", "Mona", "100.00"],
    ["2026-01-20", "Green", "Karim", "50.00"],
    ["2026-02-05", "Blue", "Mona", "200.00"],
    ["2026-02-15", "Green", "Karim", "250.00"],
    ["2026-03-01", "Green", "Mona", "300.00"],
    ["2026-03-02", "Blue", "Karim", "90.00"],
  ],
};
const byRoom = plan({
  kind: "summary",
  where: [{ field: "Day", op: "equals", value: "2026-02" }],
  groupBy: [{ field: "Room" }],
  measures: [
    { as: "income", op: "sum", field: "Income (EGP)" },
    { as: "sessions", op: "count" },
  ],
  sort: [{ by: "income", direction: "desc" }],
});

let talk: Awaited<ReturnType<typeof startTalk>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-10T09:00:00Z") });
  talk = await startTalk(table);
});
afterAll(async () => {
  await talk.close();
  vi.useRealTimers();
});
const ask = async () => {
  talk.startAnew();
  vi.setSystemTime(Date.now() + 60_000);
  return answerIn(await talk.ask("Income and sessions by room in February 2026", byRoom));
};
const offered = (answer: Answer, words: RegExp) => {
  const found = answer.followUps.find(({ text }) => words.test(text.en));
  if (!found) throw new Error(JSON.stringify(answer.followUps));
  return found;
};

it("fit the answer, and are answered without a model", async () => {
  const answer = await ask();
  expect(answer.followUps.length).toBeGreaterThan(1);
  expect(new Set(answer.followUps.map(({ id }) => id)).size).toBe(answer.followUps.length);
  const asked = talk.tasks.length;

  const next = offered(answer, /^Compare with January 2026$/);
  expect(next.text.ar).toContain("يناير 2026");
  const compared = answerIn(await talk.next(answer, next.id));
  expect(compared.conversationId).toBe(answer.conversationId);
  expect(compared.periods).toEqual({
    current: { from: "2026-02-01", to: "2026-02-28" },
    previous: { from: "2026-01-01", to: "2026-01-31" },
  });
  // Two lines are there, so it says which one made the difference and what both come to.
  expect(textOf(compared)).toContain(
    "Green contributed most to the change in total Income: up 200 EGP (400%). That is 66.7% of the whole rise. In all it rose by 300 EGP (200%), from 150 EGP in January 2026 to 450 EGP in February 2026.",
  );
  expect(talk.tasks).toHaveLength(asked);
});

it.each([
  // The table has records of February, and none of them is Mona's in the Green room.
  ["Income of Mona in the Green room in March 2026", "2026-03", { Room: "Green" }, /February/],
  // In January she was only in one room.
  ["Income of Mona in January 2026", "2026-01", {}, /by \u2068Room/],
])("are left out if they would say nothing: %s", async (text, month, more, useless) => {
  talk.startAnew();
  vi.setSystemTime(Date.now() + 60_000);
  const wanted = Object.entries({ Day: month, Coach: "Mona", ...more });
  const single = plan({
    kind: "summary",
    where: wanted.map(([field, value]) => ({ field, op: "equals", value })),
    measures: [{ as: "income", op: "sum", field: "Income (EGP)" }],
  });
  const { followUps } = answerIn(await talk.ask(text, single));
  expect(followUps.map((one) => one.text.en).join("\n")).not.toMatch(useless);
  expect(followUps.length).toBeGreaterThan(0);
});

it("are limited like overviews, because each reads the table again", async () => {
  // Two conversations, because one keeps its last 20 answers.
  const answers = [await ask(), await ask()];
  vi.setSystemTime(Date.now() + 60_000);
  const statuses: number[] = [];
  for (let count = 0; count < 32; count++) {
    const answer = answers[count % 2];
    if (!answer) throw new Error("no answer");
    const { conversationId, answerId } = answer;
    const followUpId = offered(answer, /^Compare with January/).id;
    const request = { conversationId, answerId, followUpId };
    statuses.push((await talk.person.post("/api/datasets/query", request)).status);
  }
  expect(statuses.filter((status) => status === 200)).toHaveLength(30);
  expect(statuses.slice(-2)).toEqual([429, 429]);
  vi.setSystemTime(Date.now() + 60_000);
});

it("can turn the ranking to another result", async () => {
  const answer = await ask();
  const turned = answerIn(await talk.next(answer, offered(answer, /^Rank by/).id));
  expect(answer.sortedBy).toMatchObject({ by: "measure", name: "income", direction: "desc" });
  expect(turned.sortedBy).toMatchObject({ by: "measure", name: "sessions", direction: "desc" });
  expect(turned.result.kind === "summary" && turned.result.groups.length).toBe(2);
});

it("are where the next question in the person's own words goes on from", async () => {
  const answer = await ask();
  await talk.next(answer, offered(answer, /^Compare with January/).id);
  await talk.ask(
    "only the blue room",
    plan({ kind: "summary", measures: [{ as: "n", op: "count" }] }),
  );
  const task = talk.tasks.at(-1) as {
    previousPlan?: { compare?: unknown };
    conversation: { text: string }[];
  };
  expect(task.previousPlan?.compare).toBeTruthy();
  // The model reads what was asked, and nothing of what was answered.
  const read = JSON.stringify(task);
  expect(read).not.toMatch(/\b(?:450|150|250|200)\b/);
  expect(read).not.toMatch(/Blue|Green|Mona|Karim/);
});

it("belong to one answer of one person", async () => {
  const answer = await ask();
  const { conversationId, answerId, followUps } = answer;
  const followUpId = followUps[0]?.id ?? "";
  const post = (person: Client, body: object) => person.post("/api/datasets/query", body);
  const stranger = talk.server.addPerson(talk.identity, "stranger", "personal");
  const refused = await post(stranger, { conversationId, answerId, followUpId });
  const unknown = await post(talk.person, {
    ...{ conversationId: randomUUID(), answerId, followUpId },
  });
  expect(refused.status).toBe(404);
  expect(refused.body).toEqual(unknown.body);
  for (const body of [
    { conversationId, answerId, followUpId: "none" },
    { conversationId, answerId: "none", followUpId },
  ]) {
    expect([404, 409]).toContain((await post(talk.person, body)).status);
  }
  // The browser cannot send a plan of its own.
  for (const extra of [{ plan: {} }, { text: "all" }, { datasetId: talk.datasetId }]) {
    const { status } = await post(talk.person, { conversationId, answerId, followUpId, ...extra });
    expect(status).toBe(400);
  }
});

it("work while there is no model", async () => {
  const answer = await ask();
  const server = await startServer({
    ...{ db: talk.server.db, identity: talk.identity, tenantId: "made-up" },
    analysis: engineAnalysis(),
  });
  const { conversationId, answerId } = answer;
  const next = offered(answer, /^Compare with January/);
  const { status, body } = await server
    .withCookie(talk.person.cookie)
    .post("/api/datasets/query", { conversationId, answerId, followUpId: next.id });
  await server.stop();
  expect(status).toBe(200);
  expect(body).toMatchObject({ kind: "answer", conversationId });
});

// The last one, because it takes the table away.
it("are decided again when somebody uses them", async () => {
  const answer = await ask();
  const [first] = answer.followUps;
  const gone = await talk.person.delete(`/api/datasets/${talk.datasetId}`);
  expect(gone.status).toBeLessThan(300);
  const { status } = await talk.person.post("/api/datasets/query", {
    ...{ conversationId: answer.conversationId, answerId: answer.answerId, followUpId: first?.id },
  });
  expect([404, 409]).toContain(status);
});
