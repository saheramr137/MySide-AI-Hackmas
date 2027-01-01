import { randomUUID } from "node:crypto";
import type { DatasetQueryResponse } from "@myside/contracts";
import type { AgentModel } from "../../src/modules/agent/workflow.js";
import { engineAnalysis } from "../../src/modules/dataset-api/engine-analysis.js";
import { fakeIdentity } from "../fake-identity.js";
import { startServer } from "../server.js";
import { csvOf } from "./retail.js";

/*
 * A conversation through the real routes, by somebody who has just registered and imported a file without changing anything. Only the
 * model is replaced: it says what a test gives it, and the test sees everything that it was told.
 */

export interface Call {
  tool: string;
  input: object;
}
export type Answer = Extract<DatasetQueryResponse, { kind: "answer" }>;

export const plan = (input: object): Call => ({ tool: "plan_query", input });

export interface Table {
  title: string;
  columns: readonly string[];
  rows: readonly (readonly string[])[];
  /** How the person has confirmed a column. Any other is taken as it was found. */
  readings?: Readonly<Record<string, string>>;
  /** Columns whose values the model may see. The page offers "personal" for each. */
  shared?: readonly string[];
}

export async function startTalk(table: Table) {
  const script: Call[] = [];
  const tasks: unknown[] = [];
  const scripted: AgentModel = () => {
    const next = script.shift();
    if (!next) throw new Error("The script has ended");
    return Promise.resolve({ calls: [next] });
  };
  let answering = scripted;
  const model: AgentModel = (request) => {
    tasks.push(structuredClone(request.task));
    return answering(request);
  };
  const identity = fakeIdentity();
  const server = await startServer({
    ...{ identity, tenantId: "made-up", analysis: engineAnalysis(model) },
  });
  const person = server.addPerson(identity, "owner", "personal");
  const response = await fetch(`${server.url}/api/datasets/imports`, {
    method: "POST",
    headers: { cookie: person.cookie, "content-type": "text/csv" },
    body: csvOf(table.columns, table.rows),
  });
  const read = (await response.json()) as {
    status: string;
    importId: string;
    columns: { index: number; name: string }[];
  };
  if (read.status !== "ready") throw new Error(JSON.stringify(read));
  const { body } = await person.post(`/api/datasets/imports/${read.importId}/confirm`, {
    actionId: randomUUID(),
    title: table.title,
    replaces: null,
    shared: false,
    columns: read.columns.map(({ index, name }) => ({
      index,
      name,
      reading: table.readings?.[name] ?? "auto",
      fieldClass: table.shared?.includes(name) ? "public" : "personal",
    })),
  });
  const { id: datasetId } = body as { id: string };
  if (!datasetId) throw new Error(JSON.stringify(body));

  let conversationId: string | undefined;
  const send = async (request: object, ...calls: Call[]): Promise<DatasetQueryResponse> => {
    script.splice(0, script.length, ...calls);
    const answered = await person.post("/api/datasets/query", request);
    if (answered.status !== 200) throw new Error(JSON.stringify(answered.body));
    const response = answered.body as DatasetQueryResponse;
    ({ conversationId } = response);
    return response;
  };
  return {
    ...{ server, identity, person, datasetId, tasks },
    /** What the model says for this question, one after the other. */
    ask: (text: string, ...calls: Call[]) =>
      send({ datasetId, text, ...(conversationId && { conversationId }) }, ...calls),
    next: (answer: Answer, followUpId: string) =>
      send({ conversationId: answer.conversationId, answerId: answer.answerId, followUpId }),
    send,
    /** A question that has nothing to do with those before. */
    startAnew: () => {
      conversationId = undefined;
    },
    /** For the real model. */
    answerWith: (other: AgentModel) => {
      answering = other;
    },
    close: () => server.stop(),
  };
}

/** The answer, or an error that says what came in its place. */
export function answerIn(response: DatasetQueryResponse): Answer {
  if (response.kind !== "answer") throw new Error(`no answer: ${JSON.stringify(response)}`);
  return response;
}
/** What it says, without the marks that hold names together. */
export const textOf = ({ told }: Answer, language: "en" | "ar" = "en") =>
  told.map(({ text }) => text[language].replace(/[\u2066-\u2069]/g, "")).join("\n");
