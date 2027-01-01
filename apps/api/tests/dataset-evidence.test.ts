import { randomUUID } from "node:crypto";
import type {
  ConfirmImportRequest,
  DatasetQueryRequest,
  DatasetQueryResponse,
  DatasetSummary,
  DiscoveryResponse,
  ImportPreview,
  SavedViewSummary,
} from "@myside/contracts";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { AgentModel } from "../src/modules/agent/workflow.js";
import { engineAnalysis } from "../src/modules/dataset-api/engine-analysis.js";
import { fakeIdentity, realPerson } from "./fake-identity.js";
import { startServer, type Client, type TestServer } from "./server.js";

/*
 * The same as in `datasets/evidence.test.ts`, on the whole way: files are brought in, questions are asked over HTTP, and the server
 * keeps the conversation. The model is a script that proposes what nobody said.
 */

type Call = { tool: string; input: object };
let script: Call[];
let seen: string[];
/** Makes the calls of the script and then repeats the last one. */
const model: AgentModel = (request) => {
  seen.push(JSON.stringify(request));
  const call = script.length > 1 ? script.shift() : script[0];
  return Promise.resolve({ calls: call ? [call] : [] });
};

let server: TestServer;
let owner: Client;
beforeEach(async () => {
  [script, seen] = [[], []];
  const identity = fakeIdentity(realPerson);
  server = await startServer({ identity, tenantId: "org", analysis: engineAnalysis(model) });
  owner = server.addPerson(identity, "somebody", "personal");
});
afterEach(() => server.stop());

type Reading = ConfirmImportRequest["columns"][number]["reading"];
async function bring(file: string, readings: Record<string, Reading | object> = {}) {
  const response = await fetch(`${server.url}/api/datasets/imports`, {
    method: "POST",
    headers: { cookie: owner.cookie, "content-type": "text/csv" },
    body: file,
  });
  const read = (await response.json()) as ImportPreview;
  if (read.status !== "ready") throw new Error("refused");
  const { status, body } = await owner.post(`/api/datasets/imports/${read.importId}/confirm`, {
    ...{ actionId: randomUUID(), title: "Mine", replaces: null, shared: false },
    columns: read.columns.map(({ index, name }) => {
      const reading = readings[name] ?? "auto";
      return {
        ...{ index, name, fieldClass: "personal" },
        ...(typeof reading === "string" ? { reading } : reading),
      };
    }),
  });
  expect(status).toBe(200);
  return (body as DatasetSummary).id;
}

async function send(request: DatasetQueryRequest) {
  const { status, body } = await owner.post("/api/datasets/query", request);
  expect(status, JSON.stringify(body)).toBe(200);
  return body as DatasetQueryResponse;
}
const ask = (datasetId: string, text: string, calls: Call[], conversationId?: string) => {
  script = [...calls];
  return send({ datasetId, text, ...(conversationId && { conversationId }) });
};
const figureOf = (answer: DatasetQueryResponse) => {
  if (answer.kind !== "answer" || answer.result.kind !== "summary") return answer.kind;
  const total = answer.result.groups[0]?.figures.total;
  return total && "value" in total ? total.value : "no figure";
};
const questionOf = (answer: DatasetQueryResponse) => {
  if (answer.kind !== "question") throw new Error(answer.kind);
  return { ...answer, question: answer.question.replace(/[\u2068\u2069]/g, "") };
};

const total = (field: string, more: object = {}): Call => ({
  tool: "plan_query",
  input: { kind: "summary", measures: [{ as: "total", op: "sum", field }], ...more },
});

describe("a number that nobody said", () => {
  // 40 + 50 + 70 + 95 = 255, and 165 of them above 50.
  const REPAIRS = "Bench,Minutes\nNorth-7431,40\nNorth-7431,50\nSouth-7432,70\nSouth-7432,95\n";
  const above = (value: number) =>
    total("Minutes", { where: [{ field: "Minutes", op: "more_than", value }] });

  test.each([
    ["English", "Total minutes", "And only what is above 50?"],
    ["Egyptian Arabic", "إجمالي الدقايق كام؟", "واللي فوق ٥٠ بس؟"],
    ["Arabizi", "egmaly el da2aye2 kam?", "w elly aktar men 50 bas?"],
  ])("is asked about, in %s, and used only when the person says so", async (_, text, follow) => {
    const id = await bring(REPAIRS, { Minutes: "quantity" });
    const asked = questionOf(await ask(id, text, [above(50)]));
    expect(seen).toHaveLength(2);
    expect(asked.question).toContain("Minutes");
    expect(asked.question).toContain("50");
    const [yes = "", no = ""] = asked.choices;

    // The buttons send their own text as the next request.
    const agreed = await ask(id, yes, [above(50)], asked.conversationId);
    expect(figureOf(agreed)).toBe("165");
    const other = questionOf(await ask(id, text, [above(50)]));
    const refused = await ask(id, no, [total("Minutes")], other.conversationId);
    expect(figureOf(refused)).toBe("255");

    // An answer without it, a condition that is said, and a follow-up that keeps it.
    expect(figureOf(await ask(id, text, [above(50), total("Minutes")]))).toBe("255");
    const said = await ask(id, follow, [above(50)], refused.conversationId);
    expect(figureOf(said)).toBe("165");
    const kept = await ask(id, "And by bench?", [above(50)], said.conversationId);
    expect(figureOf(kept)).toBe("165");
    const dropped = await ask(id, "Everything again", [total("Minutes")], kept.conversationId);
    expect(figureOf(dropped)).toBe("255");
    const back = await ask(id, "By bench?", [above(50)], dropped.conversationId);
    expect(figureOf(back)).toBe("question");
    // Nothing that is written in the table reached the model.
    expect(seen.join()).not.toMatch(/743[12]/);
  });

  test("a kept view brings its condition along", async () => {
    const id = await bring(REPAIRS, { Minutes: "quantity" });
    const first = await ask(id, "Total minutes above 50", [above(50)]);
    if (first.kind !== "answer") throw new Error(first.kind);
    const { status, body } = await owner.post("/api/saved-views", {
      ...{ actionId: randomUUID(), title: "Long ones", display: "auto" },
      ...{ answerId: first.answerId, conversationId: first.conversationId },
    });
    expect(status).toBe(200);
    const viewId = (body as SavedViewSummary).id;
    const opened = await send({ datasetId: id, viewId });
    expect(figureOf(opened)).toBe("165");
    const next = await ask(id, "والجنوب بس؟", [above(50)], opened.conversationId);
    expect(figureOf(next)).toBe("165");
    const reopened = await send({ datasetId: id, viewId });
    const invented = await ask(id, "And the rest?", [above(60)], reopened.conversationId);
    expect(figureOf(invented)).toBe("question");
  });
});

describe("a column that can be read in two ways", () => {
  const FEES = "Clinic,Charge,Deposit\nA,$50.50,$5\nB,$150.25,$7\n";
  const charge = (option: string, words: string, field = "Charge") =>
    total(field, { readAs: [{ field, option, words }] });
  const asks: Call = {
    tool: "ask_question",
    input: { question: "What currency is Charge?", choices: ["CAD", "USD"] },
  };

  test("an answer settles the column that was asked about, once", async () => {
    const id = await bring(FEES);
    const asked = questionOf(await ask(id, "Total Charge", [asks]));
    const other = await ask(id, "CAD", [charge("CAD", "CAD", "Deposit")], asked.conversationId);
    // The question that comes back is about the other column, and its answer is for that one.
    expect(questionOf(other).question).toContain("Deposit");
    const deposit = await ask(id, "USD", [charge("USD", "USD", "Deposit")], other.conversationId);
    expect(deposit).toMatchObject({ kind: "answer", limitations: expect.any(Array) as unknown });
    expect(figureOf(deposit)).toBe("12");

    const again = questionOf(await ask(id, "Total Charge", [asks]));
    const answered = await ask(id, "CAD", [charge("CAD", "CAD")], again.conversationId);
    expect(figureOf(answered)).toBe("200.75");
    const reused = await ask(
      id,
      "What is the total Charge now?",
      [charge("CAD", "CAD")],
      answered.conversationId,
    );
    expect(questionOf(reused).question).toContain("Charge");
    const settled = await ask(id, "USD", [charge("USD", "USD")], reused.conversationId);
    expect(figureOf(settled)).toBe("200.75");
    const corrected = await ask(id, "No, CAD", [charge("CAD", "CAD")], settled.conversationId);
    expect(corrected).toMatchObject({
      result: { groups: [{ figures: { total: { value: "200.75", unit: "CAD" } } }] },
    });
  });

  test("an answer that comes after a suggestion belongs to no question any more", async () => {
    const rows = Array.from({ length: 12 }, (_, index) => `${index % 2 ? "A" : "B"},$${index}.50`);
    const id = await bring(["Clinic,Charge", ...rows].join("\n"));
    const asked = questionOf(await ask(id, "Total Charge", [asks]));
    const { questions } = (await owner.get(`/api/datasets/${id}/discovery`))
      .body as DiscoveryResponse;
    const suggestionId = questions[0]?.id ?? "";
    const { conversationId } = asked;
    expect((await send({ datasetId: id, suggestionId, conversationId })).kind).toBe("answer");
    const late = await ask(id, "CAD", [charge("CAD", "CAD")], conversationId);
    expect(questionOf(late).question).toContain("Charge");
    // 0.50 to 11.50, twelve of them.
    expect(figureOf(await ask(id, "CAD", [charge("CAD", "CAD")], conversationId))).toBe("72");
  });

  test("what was confirmed when the table was brought in is used, and is not asked again", async () => {
    const id = await bring(FEES, {
      Charge: { reading: "money", currency: "CAD", decimal: "point" },
    });
    const answer = await ask(id, "Total Charge", [total("Charge")]);
    expect(answer).toMatchObject({
      result: { groups: [{ figures: { total: { value: "200.75", unit: "CAD" } } }] },
      limitations: ["only_records_you_may_see"],
    });
    const next = await ask(id, "And now?", [total("Charge")], answer.conversationId);
    expect(figureOf(next)).toBe("200.75");
  });

  test.each([
    ["English", "Total divers in March", "March"],
    ["Egyptian Arabic", "إجمالي الغواصين في مارس كام؟", "مارس"],
    ["Arabizi", "egmaly el ghawaseen fe mares kam?", "mares"],
  ])("both ways to read a date can be picked, in %s", async (_, text, words) => {
    const id = await bring("Logged,Divers\n03/04/2026,60\n04/03/2026,25\n05/06/2026,10\n", {
      Divers: "quantity",
    });
    const march = (option: string, words: string) =>
      total("Divers", {
        where: [{ field: "Logged", op: "between", from: "2026-03-01", to: "2026-03-31" }],
        readAs: [{ field: "Logged", option, words }],
      });
    const asked = questionOf(await ask(id, text, [march("day_first", words)]));
    expect(asked.question).toContain("Logged");
    // An example that is written the same for every table, not a day from this one.
    expect(asked.question).not.toMatch(/04\/03\/2026|05\/06\/2026/);
    const [day = "", month = ""] = asked.choices;
    const { conversationId } = asked;
    const first = await ask(id, day, [march("day_first", day)], conversationId);
    expect(figureOf(first), day).toBe("25");
    const second = questionOf(await ask(id, text, [march("month_first", words)]));
    const last = await ask(id, month, [march("month_first", month)], second.conversationId);
    expect(figureOf(last), month).toBe("60");
    // It was for one answer. What comes next has to be said again.
    const next = await ask(id, "Again?", [march("month_first", month)], last.conversationId);
    expect(figureOf(next)).toBe("question");
  });
});

test("a hidden value in a question is for the person, and never goes to the model with what follows", async () => {
  const rows = ["Halima Fathy,40", "Halima Fathy,50", "Orsolya Nagy,70", "Orsolya Nagy,0"];
  const id = await bring(
    ["Client,Minutes", ...rows, ...rows.map((row) => row + "0"), ""].join("\n"),
  );
  const where = (value: string) => ({ where: [{ field: "Client", op: "equals", value }] });
  const first = await ask(id, "Minutes of halima", [total("Minutes", where("halima fathy"))]);
  // 40 + 50 + 400 + 500 = 990, and 70 + 0 + 700 + 0 = 770 more.
  expect(figureOf(first)).toBe("990");

  const choices = ["known-value-1", "Everyone"];
  const asked = questionOf(
    await ask(
      id,
      "And now?",
      [{ tool: "ask_question", input: { question: "Only for known-value-1?", choices } }],
      first.conversationId,
    ),
  );
  expect(asked).toEqual({
    ...{ conversationId: first.conversationId, kind: "question", language: "en" },
    ...{ question: "Only for Halima Fathy?", choices: ["Halima Fathy", "Everyone"] },
  });

  const picked = await ask(
    id,
    "Halima Fathy",
    [total("Minutes", where("known-value-1"))],
    first.conversationId,
  );
  expect(figureOf(picked)).toBe("990");
  const all = await ask(id, "And everyone?", [total("Minutes")], first.conversationId);
  expect(figureOf(all)).toBe("1760");
  const again = await ask(id, "Once more", [total("Minutes")], first.conversationId);
  expect(figureOf(again)).toBe("1760");
  expect(seen).toHaveLength(5);
  expect(seen.join()).toContain("Only for known-value-1?");
  expect(seen.join()).not.toContain("Halima Fathy");
});
