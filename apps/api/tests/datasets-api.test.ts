import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, test, vi } from "vitest";
import { transaction } from "../src/infrastructure/database.js";
import { HttpError } from "../src/middleware/errors.js";
import {
  DatasetListResponseSchema,
  type ConfirmImportRequest,
  type DatasetDetail,
  type DatasetListResponse,
  type DatasetQueryResponse,
  type DatasetSummary,
  type ImportPreview,
} from "@myside/contracts";
import { EXAMPLES } from "../src/modules/dataset-api/examples.js";
import { dayIn } from "../src/modules/dataset-api/query.service.js";
import { addVersion } from "../src/modules/dataset-api/store.js";
import { scriptedAnalysis } from "./scripted-analysis.js";
import { startServer, type Client, type TestServer } from "./server.js";

let server: TestServer;
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await (server as TestServer | undefined)?.stop();
});

async function start(options: Parameters<typeof startServer>[0] = {}) {
  server = await startServer(options);
  return { owner: await server.signIn("owner"), baker: await server.signIn("baker") };
}
const ids = (list: unknown) => (list as DatasetListResponse).datasets.map(({ id }) => id);
const ask = async (client: Client, body: object) => {
  const { status, body: answer } = await client.post("/api/datasets/query", body);
  return { status, answer: answer as DatasetQueryResponse & { error?: { code: string } } };
};
const upload = async (client: Client, file: string, type = "text/csv") => {
  const response = await fetch(`${server.url}/api/datasets/imports`, {
    method: "POST",
    headers: { cookie: client.cookie, "content-type": type },
    body: file,
  });
  return { status: response.status, body: (await response.json()) as ImportPreview };
};
const FILE = "Client,Phone,Amount\nNile,0100,=1+1\nDelta,,0.10\n";
const importing = (more: Partial<ConfirmImportRequest> = {}): ConfirmImportRequest => ({
  actionId: randomUUID(),
  title: "Payments",
  replaces: null,
  shared: false,
  columns: [
    { index: 0, name: "Client", reading: "auto", fieldClass: "internal" },
    { index: 1, name: "Phone", reading: "text", fieldClass: "personal" },
    { index: 2, name: "Amount", reading: "auto", fieldClass: "personal" },
  ],
  ...more,
});
async function importFile(client: Client, more?: Partial<ConfirmImportRequest>) {
  const { body } = await upload(client, FILE);
  if (body.status !== "ready") throw new Error("refused");
  return client.post(`/api/datasets/imports/${body.importId}/confirm`, importing(more));
}

describe("what a person can open", () => {
  test("nobody without a session gets anything", async () => {
    await start();
    expect((await server.anonymous.get("/api/datasets")).status).toBe(401);
    expect((await server.anonymous.post("/api/datasets/query", {})).status).toBe(401);
  });

  test("each role sees the datasets and fields that it has a grant for", async () => {
    const { owner, baker } = await start();
    const mine = DatasetListResponseSchema.parse((await owner.get("/api/datasets")).body);
    expect(mine.datasets).toHaveLength(EXAMPLES.length);
    expect(mine).toMatchObject({ canImport: true, canAsk: false });
    const theirs = (await baker.get("/api/datasets")).body;
    expect(ids(theirs)).not.toContain("example-invoices");
    expect(theirs).toMatchObject({ canImport: false });

    const fields = async (client: Client) => {
      const { body } = await client.get("/api/datasets/example-candidates");
      return (body as DatasetDetail).fields;
    };
    expect((await fields(owner)).find(({ name }) => name === "Expected salary")).toMatchObject({
      totalsOnly: { by: "Team" },
      sharedWithAi: false,
    });
    expect(JSON.stringify(await fields(baker))).not.toMatch(/Phone|salary/);
  });

  test("a forbidden dataset looks exactly like one that does not exist", async () => {
    const { baker } = await start();
    const hidden = await baker.get("/api/datasets/example-invoices");
    const missing = await baker.get("/api/datasets/nothing");
    expect(hidden.status).toBe(404);
    expect(hidden.body).toEqual(missing.body);
  });

  test("another organization in the same database is out of reach", async () => {
    const { owner } = await start();
    const other = { tenantId: "other", source: "import" as const, interpretations: {} };
    const { id } = transaction(server.db, () =>
      addVersion(server.db, {
        ...other,
        title: "Secret",
        columns: ["a"],
        rows: [["b"]],
        policy: { grants: [{ to: { role: "owner" }, fields: { a: "read" }, rows: "all" }] },
      }),
    );
    expect(ids((await owner.get("/api/datasets")).body)).not.toContain(id);
    expect((await owner.get(`/api/datasets/${id}`)).status).toBe(404);
    const replace = await importFile(owner, { replaces: { datasetId: id, version: 1 } });
    expect(replace.status).toBe(404);
  });

  test("two grants for one person give nothing", async () => {
    const { owner } = await start();
    const grant = { to: { role: "owner" }, fields: { Invoice: "read" }, rows: "all" };
    const policy = {
      tenantId: "demo",
      datasetId: "example-invoices",
      grants: [grant, { ...grant, to: { userId: "user-owner" } }],
    };
    server.db
      .prepare("UPDATE datasets SET policy = ? WHERE id = 'example-invoices'")
      .run(JSON.stringify(policy));
    expect(ids((await owner.get("/api/datasets")).body)).not.toContain("example-invoices");
  });
});

describe("importing", () => {
  test("shows what is in the file first, and stores nothing before it is confirmed", async () => {
    const { owner } = await start({ analysis: scriptedAnalysis().analysis });
    const { body } = await upload(owner, FILE);
    expect(body).toMatchObject({
      status: "ready",
      rowCount: 2,
      columns: [
        { name: "Client", samples: ["Nile", "Delta"], missing: 0, formulas: 0, type: "text" },
        { name: "Phone", samples: ["0100"], missing: 1 },
        { name: "Amount", samples: ["=1+1", "0.10"], formulas: 1 },
      ],
    });
    expect(ids((await owner.get("/api/datasets")).body)).toHaveLength(EXAMPLES.length);
  });

  test("keeps cells as text, and personal columns to the owner", async () => {
    const { owner, baker } = await start();
    const { id } = (await importFile(owner, { shared: true })).body as DatasetSummary;
    const { rows } = server.db
      .prepare("SELECT rows FROM dataset_versions WHERE dataset_id = ?")
      .get(id) as { rows: string };
    expect(JSON.parse(rows)).toEqual([
      ["Nile", "0100", "=1+1"],
      ["Delta", null, "0.10"],
    ]);
    const names = async (client: Client) =>
      ((await client.get(`/api/datasets/${id}`)).body as DatasetDetail).fields.map(
        ({ name }) => name,
      );
    expect(await names(owner)).toEqual(["Client", "Phone", "Amount"]);
    expect(await names(baker)).toEqual(["Client"]);
  });

  test("is private unless it is shared, and leaves out what was not chosen", async () => {
    const { owner, baker } = await start();
    const [client] = importing().columns;
    const columns = client ? [client] : [];
    const { id } = (await importFile(owner, { columns })).body as DatasetSummary;
    expect((await baker.get(`/api/datasets/${id}`)).status).toBe(404);
    const stored = server.db
      .prepare("SELECT rows FROM dataset_versions WHERE dataset_id = ?")
      .get(id);
    expect(stored).toEqual({ rows: '[["Nile"],["Delta"]]' });
    expect(server.db.prepare("SELECT count(*) AS n FROM dataset_imports").get()).toEqual({ n: 0 });
  });

  test("only the owner can, and only with their own file", async () => {
    const { owner, baker } = await start();
    expect((await upload(baker, FILE)).status).toBe(403);
    const { body } = await upload(owner, FILE);
    if (body.status !== "ready") throw new Error("refused");
    const path = `/api/datasets/imports/${body.importId}`;
    expect((await baker.post(`${path}/confirm`, importing())).status).toBe(403);
    await baker.delete(path);
    expect((await owner.post(`${path}/confirm`, importing())).status).toBe(200);
  });

  test("a retry gives the same dataset, and the file cannot be used again", async () => {
    const { owner } = await start();
    const { body } = await upload(owner, FILE);
    if (body.status !== "ready") throw new Error("refused");
    const path = `/api/datasets/imports/${body.importId}/confirm`;
    const request = importing();
    const first = await owner.post(path, request);
    expect((await owner.post(path, request)).body).toEqual(first.body);
    expect((await owner.post(path, importing())).status).toBe(404);
  });

  test("a new version needs the version that the person has seen, and the old one never changes", async () => {
    const { owner } = await start();
    const made = (await importFile(owner)).body as DatasetSummary;
    const replaces = { datasetId: made.id, version: 1 };
    expect((await importFile(owner, { replaces })).body).toMatchObject({ id: made.id, version: 2 });
    expect((await importFile(owner, { replaces })).status).toBe(409);
    expect(() =>
      server.db.exec("UPDATE dataset_versions SET rows = '[]' WHERE version = 1"),
    ).toThrow("never changes");
    const example = { datasetId: "example-issues", version: 1 };
    expect((await importFile(owner, { replaces: example })).status).toBe(404);
  });

  test.each([
    ["the same name twice", [0, 1].map((index) => ({ index, name: index ? "ＮＡＭＥ" : "name" }))],
    ["the same column twice", ["a", "b"].map((name) => ({ index: 0, name }))],
    ["a column that is not there", [{ index: 9, name: "a" }]],
    // The file has three columns, and the contract cannot know that.
    ["the column after the last one", [2, 3].map((index) => ({ index, name: `c${index}` }))],
    [
      "names that differ in an invisible letter",
      ["a", "a\u200b"].map((name, index) => ({ index, name })),
    ],
    ["an invisible name", [{ index: 0, name: "\u200b" }]],
  ])("refuses %s, and keeps the file for a correction", async (_what, columns) => {
    const { owner } = await start();
    const about = { reading: "auto" as const, fieldClass: "personal" as const };
    const wrong = await importFile(owner, {
      columns: columns.map((one) => ({ ...one, ...about })),
    });
    expect(wrong.status).toBe(400);
    expect(server.db.prepare("SELECT count(*) AS n FROM dataset_imports").get()).toEqual({ n: 1 });
    expect(ids((await owner.get("/api/datasets")).body)).toHaveLength(EXAMPLES.length);
  });

  test("refuses other files, too much data and policies from the browser", async () => {
    const { owner } = await start();
    expect((await upload(owner, "{}", "application/json")).status).toBe(400);
    expect((await upload(owner, `a\n${"x".repeat(1_000_000)}`)).status).toBeGreaterThanOrEqual(400);
    expect((await upload(owner, 'a\n"b')).body).toMatchObject({ reason: "open_quote" });
    const sneaky = { ...importing(), policy: { grants: [] } };
    expect((await owner.post("/api/datasets/imports/x/confirm", sneaky)).status).toBe(400);
  });

  test("an old import has to be started again", async () => {
    const { owner } = await start();
    const { body } = await upload(owner, FILE);
    if (body.status !== "ready") throw new Error("refused");
    server.db.exec("UPDATE dataset_imports SET created_at = 1");
    const late = await owner.post(`/api/datasets/imports/${body.importId}/confirm`, importing());
    expect(late).toMatchObject({ status: 410, body: { error: { code: "PREVIEW_EXPIRED" } } });
  });
});

describe("asking", () => {
  const datasetId = "example-campaigns";
  const question = { datasetId, text: "How much?" };

  test("without the agent, nothing is answered or made up", async () => {
    const { owner } = await start();
    expect(await ask(owner, question)).toMatchObject({
      status: 503,
      answer: { error: { code: "PROVIDER_UNAVAILABLE" } },
    });
  });

  test("the server says who asks, what is allowed and which day it is", async () => {
    const { analysis, asked } = scriptedAnalysis();
    const { baker } = await start({ analysis, tenantId: "org-1" });
    vi.spyOn(Date, "now").mockReturnValue(Date.now());
    const { answer } = await ask(baker, question);
    expect(answer).toMatchObject({
      kind: "answer",
      result: { groups: [{ figures: { total: { value: "0.30" } } }] },
    });
    expect(asked[0]?.context).toMatchObject({
      access: {
        dataset: { id: datasetId, tenantId: "org-1", version: 1 },
        person: { tenantId: "org-1", userId: "user-baker", roles: ["baker"] },
        policy: { tenantId: "org-1", datasetId },
      },
      today: dayIn("Africa/Cairo", new Date()),
      timeZone: "Africa/Cairo",
      earlier: [],
    });
    expect(JSON.stringify(answer)).not.toContain('"plan"');
  });

  test.each([
    ["previousPlan", {}],
    ["earlier", []],
    ["policy", {}],
    ["tenantId", "other"],
    ["role", "owner"],
    ["version", 1],
    ["today", "2020-01-01"],
  ])("refuses %s from the browser", async (key, value) => {
    const { analysis, asked } = scriptedAnalysis();
    const { owner } = await start({ analysis });
    expect((await ask(owner, { ...question, [key]: value })).status).toBe(400);
    expect(asked).toHaveLength(0);
  });

  test("a follow-up has what was said and the last plan, from the server's own copy", async () => {
    const { analysis, asked } = scriptedAnalysis(undefined as never, {
      kind: "question",
      question: "Gross or net?",
      choices: ["Gross", "Net"],
    });
    const { owner } = await start({ analysis });
    const { conversationId } = (await ask(owner, question)).answer;
    const second = await ask(owner, { ...question, text: "And in May?", conversationId });
    expect(second.answer).toMatchObject({ kind: "question", choices: ["Gross", "Net"] });
    await ask(owner, { ...question, text: "Net", conversationId });
    expect(asked[2]?.context).toMatchObject({
      previousPlan: { step: 1 },
      earlier: [
        { from: "person", text: "How much?" },
        { from: "person", text: "And in May?" },
        { from: "you", text: "Gross or net?" },
      ],
    });
  });

  test("a conversation belongs to one person and one dataset, and ends", async () => {
    const { analysis } = scriptedAnalysis();
    const { owner, baker } = await start({ analysis });
    const { conversationId } = (await ask(owner, question)).answer;
    expect((await ask(baker, { ...question, conversationId })).status).toBe(404);
    const elsewhere = { ...question, datasetId: "example-issues", conversationId };
    expect((await ask(owner, elsewhere)).status).toBe(404);
    server.db.exec("UPDATE dataset_conversations SET expires_at = 1");
    expect((await ask(owner, { ...question, conversationId })).status).toBe(404);
  });

  const pick = {
    kind: "value_question" as const,
    field: "Channel",
    said: "Google",
    choices: ["Search", "Social"],
  };
  async function askForValue(...more: Parameters<typeof scriptedAnalysis>) {
    const script = scriptedAnalysis(pick, ...more);
    const people = await start({ analysis: script.analysis });
    const { answer } = await ask(people.owner, question);
    if (answer.kind !== "value_question") throw new Error("no question");
    const { conversationId, questionId, choices } = answer;
    const choose = (index = 0) => ({
      conversationId,
      questionId,
      choiceId: choices[index]?.id ?? "",
    });
    return { ...people, ...script, answer, choose };
  }

  test("a picked value asks the same request again, and the choices are not part of what was said", async () => {
    const { owner, asked, choose, answer } = await askForValue();
    expect(answer).toMatchObject({
      field: "Channel",
      said: "Google",
      choices: [{ label: "Search" }, { label: "Social" }],
    });
    expect((await ask(owner, choose(1))).answer.kind).toBe("answer");
    expect(asked[1]).toMatchObject({
      request: "How much?",
      context: { earlier: [], chosen: [{ field: "Channel", said: "Google", value: "Social" }] },
    });
  });

  test("a choice works once, for its own person and question", async () => {
    const { owner, baker, asked, choose } = await askForValue();
    expect((await ask(baker, choose())).status).toBe(404);
    expect((await ask(owner, { ...choose(), choiceId: "other" })).status).toBe(409);
    expect((await ask(owner, { ...choose(), questionId: "other" })).status).toBe(409);
    expect((await ask(owner, choose())).status).toBe(200);
    expect((await ask(owner, choose())).status).toBe(409);
    expect(asked).toHaveLength(2);
  });

  test("two uses at the same moment reach the provider once", async () => {
    const { owner, asked, choose } = await askForValue();
    const both = await Promise.all([ask(owner, choose()), ask(owner, choose(1))]);
    expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(asked).toHaveLength(2);
  });

  test.each([
    ["the dataset has a new version", "latest_version = 2"],
    ["the policy has changed", "policy_version = 2"],
  ])("a choice is refused after %s", async (_what, change) => {
    const { owner, choose } = await askForValue();
    server.db.exec(
      `INSERT INTO dataset_versions SELECT tenant_id, dataset_id, 2, columns, rows, interpretations, 1
       FROM dataset_versions WHERE dataset_id = '${datasetId}'`,
    );
    server.db.exec(`UPDATE datasets SET ${change} WHERE id = '${datasetId}'`);
    expect((await ask(owner, choose())).status).toBe(409);
  });

  test("a failure of the provider is said, and the choice can be made again", async () => {
    const { owner, choose } = await askForValue(() => {
      throw new HttpError("PROVIDER_UNAVAILABLE", "The assistant is not available right now");
    });
    expect((await ask(owner, choose())).status).toBe(503);
    expect((await ask(owner, choose())).status).toBe(200);
  });

  test("access that ends stops the conversation, also while the model works", async () => {
    const { analysis } = scriptedAnalysis(undefined as never, ({ access }) => {
      server.db.exec(
        `UPDATE datasets SET policy_version = 2, policy = '{"grants":[]}' WHERE id = '${access.dataset.id}'`,
      );
      return { kind: "declined", reason: "not_supported" };
    });
    const { owner } = await start({ analysis });
    const { conversationId } = (await ask(owner, question)).answer;
    expect((await ask(owner, { ...question, conversationId })).status).toBe(404);
    expect((await ask(owner, { ...question, conversationId })).status).toBe(404);
  });

  test("questions are limited, and one about a forbidden dataset costs nothing", async () => {
    const { analysis } = scriptedAnalysis();
    const { baker } = await start({ analysis, dailyLimit: 1 });
    expect((await ask(baker, { ...question, datasetId: "example-invoices" })).status).toBe(404);
    expect((await ask(baker, question)).status).toBe(200);
    expect((await ask(baker, question)).status).toBe(429);
  });

  test("an answer that does not fit the contract is not passed on", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const { analysis } = scriptedAnalysis({
      answer: { kind: "answer", html: "<b>", limitations: [] } as never,
      displays: ["table"],
      plan: 1,
    });
    const { owner } = await start({ analysis });
    expect((await ask(owner, question)).status).toBe(500);
  });

  test("resetting the demonstration ends conversations and keeps imported data", async () => {
    const { analysis } = scriptedAnalysis();
    const { owner } = await start({ analysis });
    const { id } = (await importFile(owner)).body as DatasetSummary;
    const { conversationId } = (await ask(owner, question)).answer;
    await owner.post("/api/demo/reset", { actionId: randomUUID() });
    expect((await ask(owner, { ...question, conversationId })).status).toBe(404);
    expect(ids((await owner.get("/api/datasets")).body)).toContain(id);
  });
});
