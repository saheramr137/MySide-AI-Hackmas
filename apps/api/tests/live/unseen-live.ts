/*
 * Asks the real model the questions about tables that nobody has prepared MySide for, through the product's own routes: a file is
 * imported, questions are asked in English, Egyptian Arabic and Arabizi, and every answer is compared with what was calculated
 * without the engine. Opt-in, paid from the free quota, and never in CI:
 *   npm run agent:unseen -- rpm=10             all 32 questions, about two requests for each
 *   npm run agent:unseen -- rpm=10 hotel       only this table
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import type { DatasetQueryResponse } from "@myside/contracts";
import { engineAnalysis } from "../../src/modules/dataset-api/engine-analysis.js";
import { fakeIdentity } from "../fake-identity.js";
import { startServer } from "../server.js";
import {
  bringTable,
  mistakesIn,
  settledColumns,
  tables,
  type Question,
} from "../unseen/questions.js";
import { startLive } from "./session.js";

const FOLDER = new URL("../../test-results/", import.meta.url);
const { name: modelName, words, print, pacer } = startLive();
const chosen = tables.filter(([key]) => words.length === 0 || words.includes(key));

interface Outcome {
  table: string;
  question: string;
  asked: string;
  verdict: "right" | "wrong" | "to be read by a person" | "no answer" | "not run";
  why: string[];
  reply?: unknown;
}
const outcomes: Outcome[] = [];

const identity = fakeIdentity();
const analysis = engineAnalysis(pacer.model);
const server = await startServer({ identity, tenantId: "unseen", analysis });
print(`${modelName}, ${chosen.length} tables`);
try {
  for (const [key, table] of chosen) {
    const person = server.addPerson(identity, key, "personal");
    const { id: datasetId } = await bringTable(server, person, key, table.title);
    const conversations = new Map<string, string>();

    const ask = async (question: Question) => {
      const { name, text, follows, refused } = question;
      const about = { table: key, question: name, asked: text };
      if (pacer.isCut()) return outcomes.push({ ...about, verdict: "not run", why: [] });
      await pacer.ready();
      const conversationId = follows && conversations.get(follows);
      const { status, body } = await person.post("/api/datasets/query", {
        ...{ datasetId, text },
        ...(conversationId && { conversationId }),
      });
      if (status !== 200) {
        const { code } = (body as { error: { code: string } }).error;
        outcomes.push({ ...about, verdict: "no answer", why: [code] });
      } else {
        const reply = body as DatasetQueryResponse;
        conversations.set(name, reply.conversationId);
        const why = mistakesIn(reply, question);
        // There can be a good answer to an open question, such as one for each currency. No script can tell.
        const wrong = refused ? "to be read by a person" : "wrong";
        outcomes.push({ ...about, verdict: why.length === 0 ? "right" : wrong, why, reply });
      }
      const { verdict, why } = outcomes.at(-1) as Outcome;
      return print(`${verdict}: ${key}, ${name} ${why.join("; ")}\n  asked: ${text}`);
    };

    for (const question of table.questions) await ask(question);
    if (table.settled) {
      const columns = settledColumns(table);
      const settling = { actionId: randomUUID(), version: 1, columns };
      await person.post(`/api/datasets/${datasetId}/readings`, settling);
      for (const question of table.settled) await ask(question);
    }
  }
} finally {
  await server.stop();
}

const count = (verdict: Outcome["verdict"]) =>
  outcomes.filter((outcome) => outcome.verdict === verdict).length;
const summary = [
  `${count("right")} of ${outcomes.length} questions right`,
  `${count("wrong")} wrong, ${count("to be read by a person")} to be read by a person`,
  `${count("no answer")} without an answer, ${count("not run")} not run`,
  `${pacer.attempts()} requests to ${modelName}`,
];
print(`\n${summary.join("\n")}`);
mkdirSync(FOLDER, { recursive: true });
const file = `unseen-${new Date().toISOString().replaceAll(":", "-")}.json`;
writeFileSync(
  new URL(file, FOLDER),
  JSON.stringify({ model: modelName, summary, outcomes }, null, 2),
);
print(`Report: apps/api/test-results/${file}`);
if (count("right") < outcomes.length) process.exitCode = 1;
