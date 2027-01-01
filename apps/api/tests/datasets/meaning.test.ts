import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Dataset } from "../../src/modules/datasets/dataset.js";
import { isYesOrNo } from "../../src/modules/datasets/disclosure.js";
import { worlds } from "../conversations/worlds.js";
import { askWith } from "./asking.js";
import { open } from "./examples.js";

/*
 * How a word such as "الموقع الإلكتروني" becomes the value "Website", which the model may not see: the model says what else the same thing is
 * called, and the code looks for these names among the values. The code itself knows no word of any trade.
 */

const tableOf = (column: string, values: readonly string[]): Dataset => ({
  ...{ id: "made-up", tenantId: "t1", version: 1, columns: ["Line", column] },
  // Each value once more than the one before, so that a count says which was taken.
  rows: values.flatMap((value, index) =>
    Array.from({ length: index + 2 }, (_, line) => [`${index}-${line}`, value]),
  ),
});
type Said = { said: string; names?: string[]; value?: string; op?: string };
const count = (field: string, { said, names, value = said, op = "equals" }: Said) => ({
  kind: "summary",
  where: [{ field, op, value, said, ...(names && { names }) }],
  measures: [{ as: "n", op: "count" }],
});
const found = ({ answer }: Awaited<ReturnType<typeof askWith>>) =>
  answer.kind === "answer" && answer.result.kind === "summary"
    ? { value: answer.result.groups[0]?.figures.n, matched: answer.matched }
    : answer;

describe("a word in another language", () => {
  it.each([
    ["Species", ["Hoopoe", "Kestrel", "Stork"], "الهدهد", ["hoopoe", "هدهد"], "Hoopoe", "2"],
    ["Fabric", ["Linen", "Wool", "Silk"], "الصوف", ["Wool", "صوف"], "Wool", "3"],
    ["Instrument", ["Oud", "Violin", "Flute"], "الكمان", ["Fiddle", "Violin"], "Violin", "3"],
    ["نوع التربة", ["طينية", "رملية", "صخرية"], "sandy", ["sand", "الرملية"], "رملية", "3"],
    ["Werkstoff", ["Eiche", "Buche", "Kiefer"], "beech wood", ["beech", "Buche"], "Buche", "3"],
    ["Gate", ["check-in", "Security", "Lounge"], "تسجيل الوصول", ["Check in"], "check-in", "2"],
    // Words that no language has.
    ["Glorp", ["Vemtik", "Zubrane", "Quolp"], "الزبران", ["zubrane"], "Zubrane", "3"],
  ])(
    "%s: the names that the model gives are looked for",
    async (column, values, said, names, value, n) => {
      const access = open(tableOf(column, values));
      const result = await askWith(`How many ${said}?`, count(column, { said, names }), { access });
      expect(found(result)).toMatchObject({
        value: { value: n },
        matched: [{ field: column, said, value, by: "meaning" }],
      });
      // Nobody has told the model what is in this column.
      expect(result.heard).toContain('"valuesWithheld":true');
      expect(values.filter((one) => result.heard.includes(one))).toEqual([]);
    },
  );

  it("is told to the person also if the model has already put its translation in the plan", async () => {
    const access = open(tableOf("Fabric", ["Linen", "Wool", "Silk"]));
    const result = await askWith("كام قطعة صوف؟", count("Fabric", { said: "صوف", value: "wool" }), {
      access,
    });
    expect(found(result)).toMatchObject({
      value: { value: "3" },
      matched: [{ said: "صوف", value: "Wool", by: "meaning" }],
    });
  });

  it("is not known to the code itself, whatever it is", async () => {
    for (const [said, values] of [
      ["الموقع الإلكتروني", ["Website", "App", "Store"]],
      ["website", ["الموقع الإلكتروني", "التطبيق", "المحل"]],
      ["الصوف", ["Linen", "Wool", "Silk"]],
    ] as const) {
      const access = open(tableOf("Kind", values));
      const { answer, heard } = await askWith(`How many ${said}?`, count("Kind", { said }), {
        access,
      });
      // Without other names nothing is guessed. The person sees the values, and the model does not.
      expect(answer).toMatchObject({ kind: "value_question", field: "Kind", said });
      expect(values.filter((one) => heard.includes(one))).toEqual([]);
    }
  });
});

describe("a word that could be several values, or none", () => {
  const access = open(tableOf("Trail", ["North loop", "South loop", "Ridge", "Ridge walk"]));
  it.each([
    ["several names, each of a value", "المسار الدائري", ["North loop", "South loop"]],
    ["a part of two values", "الدائري", ["loop"]],
    ["no value at all", "الشلال", ["Waterfall", "Falls"]],
  ])("is for the person to choose: %s", async (_, said, names) => {
    const { answer, heard, calls } = await askWith(
      `كام حد مشي ${said}؟`,
      count("Trail", { said, names }),
      {
        access,
      },
    );
    expect(answer).toMatchObject({ kind: "value_question", said });
    expect(answer.kind === "value_question" && [...answer.choices].sort()).toEqual([
      ...["North loop", "Ridge", "Ridge walk", "South loop"],
    ]);
    // The model is not told that there were several, or none.
    expect(calls).toBe(1);
    expect(heard).not.toMatch(/Ridge/);
  });

  it("is one of them if only one has the whole name", async () => {
    const result = await askWith(
      "كام حد مشي على الحافة؟",
      count("Trail", { said: "الحافة", names: ["ridge"] }),
      {
        access,
      },
    );
    expect(found(result)).toMatchObject({ value: { value: "4" }, matched: [{ value: "Ridge" }] });
  });

  it("is left out just as well", async () => {
    const said = "الحافة";
    const result = await askWith(
      "كام حد مشي من غير الحافة؟",
      count("Trail", { said, names: ["ridge"], op: "not_equals" }),
      { access },
    );
    // 2 + 3 + 4 + 5, less the 4 of "Ridge".
    expect(found(result)).toMatchObject({ value: { value: "10" }, matched: [{ value: "Ridge" }] });
  });
});

/** The code without its comments and imports. The examples for visitors are tables, and no code. */
const codeIn = (folder: string): string => {
  const path = join(import.meta.dirname, "../../src/modules", folder);
  return readdirSync(path)
    .filter((name) => name.endsWith(".ts") && name !== "examples.ts")
    .map((name) => readFileSync(join(path, name), "utf8"))
    .join("\n")
    .replace(/\/\*[^]*?\*\/|^\s*\/\/.*$|^(?:import|\}) .*from .*$/gm, "");
};

it("the code has no name of a value from any of the tables that it was tried with", () => {
  const code = `${codeIn("datasets")}\n${codeIn("dataset-api")}\n${codeIn("focus")}`
    .replaceAll("Africa/Cairo", "")
    .toLowerCase();
  const values = new Set(
    worlds().flatMap(({ columns, rows }) =>
      columns.flatMap((_, index) => {
        const all = [...new Set(rows.map((row) => row[index] ?? ""))];
        // Categories. Not amounts, days and texts of their own.
        return all.length <= 12 ? all.filter((one) => /\p{L}/u.test(one)) : [];
      }),
    ),
  );
  for (const word of ["Marketplace", "الموقع الإلكتروني", "الموقع", "التطبيق", "المتجر"])
    values.add(word);
  expect(values.size).toBeGreaterThan(40);
  // Words that the program needs for itself: a cancelled request, "offer the possible fields", and "make this my home page".
  const own = new Set(["cancelled", "offer", "home"]);
  const isIn = (word: string) => {
    const escaped = word.toLowerCase().replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
    return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u").test(code);
  };
  expect(isIn("plan_query")).toBe(true);
  expect(
    [...values].filter((word) => !isYesOrNo(word) && !own.has(word.toLowerCase()) && isIn(word)),
  ).toEqual([]);
});
