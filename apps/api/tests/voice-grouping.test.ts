import { randomUUID } from "node:crypto";
import type { DatasetQueryResponse } from "@myside/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AgentModel } from "../src/modules/agent/workflow.js";
import { engineAnalysis } from "../src/modules/dataset-api/engine-analysis.js";
import { startServer, type Client, type TestServer } from "./server.js";

/*
 * The failure that was heard once: a question about sales channels, spoken in Arabic, was answered by product category. All of its totals were right, so
 * nobody could see it. Here the whole answer is looked at together: by what, when, which amounts, in which order, how it is drawn, what is said about
 * it, and what it offers next. The model is a script, so this shows what the code does with a right and a wrong plan, and not how often a real model
 * makes one.
 */

interface World {
  name: string;
  columns: string[];
  rows: string[][];
  /** What was meant, and what a model could take for it. */
  right: string;
  wrong: string;
  /** What a model says that these columns are called, also in the language of the question. */
  names: { right: string[]; wrong: string[] };
  amounts: [string, string];
  ask: string;
  /** The same as a service for speech has written it down once. */
  misheard: string;
  said: string;
  /** In the order of the second amount, added up by hand. */
  expected: [string, string, string][];
}

const SHOP: World = {
  name: "a shop, in Arabic",
  columns: ["Order Date", "Sales Channel", "Category", "Net Sales (EGP)", "Profit (EGP)"],
  rows: [
    ["2026-10-30", "Store", "Lamps", "EGP 900", "EGP 90"],
    ["2026-11-02", "Store", "Lamps", "EGP 500", "EGP 40"],
    ["2026-11-05", "App", "Chairs", "EGP 300", "EGP 120"],
    ["2026-11-09", "Website", "Lamps", "EGP 400", "EGP 60"],
    ["2026-11-20", "App", "Lamps", "EGP 200", "EGP 80"],
    ["2026-11-28", "Store", "Chairs", "EGP 100", "EGP 10"],
    ["2026-12-01", "Website", "Chairs", "EGP 700", "EGP 70"],
  ],
  right: "Sales Channel",
  wrong: "Category",
  names: {
    right: ["sales channel", "channel", "قناة بيع", "قناة البيع"],
    wrong: ["category", "فئة", "تصنيف"],
  },
  amounts: ["Net Sales (EGP)", "Profit (EGP)"],
  ask: "عايز أعرف إجمالي صافي المبيعات والأرباح خلال شهر نوفمبر 2026، وقسمهم حسب كل قناة بيع ورتبهم من الأعلى ربحًا للأقل.",
  misheard:
    "و از اعرف اجمالي صافي المبيعات والارباح خلالشهر نوفمبر 2026 و قسمهم حسب كل قناطبیع و رتبهم من الاعلي ربحا للاقاد",
  said: "قناة بيع",
  expected: [
    ["App", "500", "200"],
    ["Website", "400", "60"],
    ["Store", "600", "50"],
  ],
};
/** Other words, another order of the columns, and nothing that is sold. */
const LAB: World = {
  name: "a laboratory, in English",
  columns: ["Freezer", "Grams", "Method", "Litres", "Taken on"],
  rows: [
    ["North", "12", "Drying", "3", "2026-11-03"],
    ["South", "20", "Drying", "9", "2026-11-04"],
    ["East", "7", "Cooling", "5", "2026-11-10"],
    ["North", "8", "Cooling", "4", "2026-11-11"],
    ["South", "5", "Cooling", "1", "2026-11-30"],
    ["East", "50", "Drying", "50", "2026-12-02"],
  ],
  right: "Method",
  wrong: "Freezer",
  names: { right: ["method"], wrong: ["freezer"] },
  amounts: ["Grams", "Litres"],
  ask: "Total grams and litres in November 2026 for each method, highest litres first",
  misheard: "total grams and litres in November 2026 for each met odd highest litres first",
  said: "method",
  expected: [
    ["Drying", "32", "12"],
    ["Cooling", "20", "10"],
  ],
};

let server: TestServer;
let owner: Client;
let script: { tool: string; input: object }[];
const model: AgentModel = () => {
  const next = script.shift();
  if (!next) throw new Error("The model was asked once too often");
  return Promise.resolve({ calls: [next] });
};
beforeEach(async () => {
  script = [];
  server = await startServer({ analysis: engineAnalysis(model) });
  owner = await server.signIn("owner");
});
afterEach(() => server.stop());

async function bring({ columns, rows }: World): Promise<string> {
  const response = await fetch(`${server.url}/api/datasets/imports`, {
    method: "POST",
    headers: { cookie: owner.cookie, "content-type": "text/csv" },
    body: [columns, ...rows].map((row) => row.join(",")).join("\n"),
  });
  const read = (await response.json()) as { importId: string };
  const { body } = await owner.post(`/api/datasets/imports/${read.importId}/confirm`, {
    ...{ actionId: randomUUID(), title: "Log", replaces: null, shared: false },
    columns: columns.map((name, index) => ({
      ...{ index, name, fieldClass: "internal" },
      reading: ["Grams", "Litres"].includes(name) ? "quantity" : "auto",
    })),
  });
  return (body as { id: string }).id;
}
/** What a model proposes: the right amounts and days, by this column, for this reason. */
const planBy = (world: World, field: string, said: string, names: string[], orElse: string[]) => ({
  tool: "plan_query",
  input: {
    kind: "summary",
    groupBy: [{ field, said, names, orElse }],
    measures: world.amounts.map((amount, index) => ({
      ...{ as: `m${index + 1}`, op: "sum", field: amount, asked: "whole" },
    })),
    where: [
      {
        field: world.columns.find((name) => /Date|Taken/.test(name)),
        ...{ op: "between", from: "2026-11-01", to: "2026-11-30" },
      },
    ],
    sort: [{ by: "m2", direction: "desc" }],
  },
});

function expectWhole(answer: DatasetQueryResponse, { right, expected, wrong }: World): void {
  if (answer.kind !== "answer") throw new Error(JSON.stringify(answer));
  const { result, groupedBy, sortedBy, displays, told, followUps } = answer;
  if (result.kind !== "summary") throw new Error("no summary");
  expect(groupedBy).toEqual([{ field: right, bucket: null }]);
  expect(result.evidence.filters).toMatchObject([
    { op: "between", from: "2026-11-01", to: "2026-11-30" },
  ]);
  expect(sortedBy).toMatchObject({ by: "measure", name: "m2", direction: "desc" });
  const lines = result.groups.map(({ by, figures }) => [
    by[0],
    ...Object.values(figures).map((figure) => ("value" in figure ? figure.value : null)),
  ]);
  expect(lines).toEqual(expected);
  expect(displays).toContain("bar");
  // What is said begins with the first line of the table, and with its amount.
  const [first] = expected;
  const words = told.map(({ text }) => `${text.en} ${text.ar}`).join(" ");
  expect(words).toContain(first?.[0]);
  expect(words).toContain(first?.[2]);
  expect(words).toMatch(/November 2026/);
  // The next questions go on with the same days, and another division is called by its name.
  expect(followUps.length).toBeGreaterThan(0);
  expect(words).not.toContain(`by ${wrong}`);
}

describe.each([SHOP, LAB])("$name", (world) => {
  const ask = async (datasetId: string, text: string, more: object = {}) =>
    (await owner.post("/api/datasets/query", { datasetId, text, ...more }))
      .body as DatasetQueryResponse;

  it("is answered whole when it was typed clearly", async () => {
    const id = await bring(world);
    script = [planBy(world, world.right, world.said, world.names.right, [])];
    expectWhole(await ask(id, world.ask), world);
  });

  it("is never answered by another column when it was misheard", async () => {
    const id = await bring(world);
    // The model is sure of itself, and wrong, as often as it may try.
    script = Array.from({ length: 6 }, () =>
      planBy(world, world.wrong, world.said, world.names.wrong, [world.right]),
    );
    const heard = { unsure: [world.misheard.split(" ").at(-4) ?? ""] };
    const answer = await ask(id, world.misheard, { heard });
    expect(answer.kind).toBe("question");
    if (answer.kind !== "question") return;
    expect(answer.choices.join(" ")).toContain(world.right);

    // The person chooses, and only then is anything added up.
    const choice = answer.choices.find((one) => one.includes(world.right)) ?? "";
    script = [planBy(world, world.right, choice, world.names.right, [])];
    expectWhole(await ask(id, choice, { conversationId: answer.conversationId }), world);
  });
});
