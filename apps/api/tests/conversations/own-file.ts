/*
 * Imports a file from this computer through the real routes, asks the questions about sales by channel with the plans that Gemini proposed
 * for them, and compares every figure with sums that are made here from the text of the file, in whole piasters and without the engine.
 * The file stays where it is. No request is sent to a provider:
 *   npx tsx tests/conversations/own-file.ts <file.csv>
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mock } from "node:test";
import type { DatasetFigure } from "@myside/contracts";
import { unsupportedNumbers } from "./judge.js";
import { recordedFor } from "./recorded.js";
import { answerIn, startTalk, textOf, type Answer } from "./talk.js";
import { worlds } from "./worlds.js";

const [path = ""] = process.argv.slice(2);
const bytes = readFileSync(path);
const [head = "", ...lines] = bytes.toString("utf8").trim().split(/\r?\n/);
if (bytes.includes('"')) throw new Error("This only reads files without quotes");
const columns = head.split(",");
const rows = lines.map((line) => line.split(","));
const at = (name: string) => {
  const index = columns.indexOf(name);
  if (index === -1) throw new Error(`no column ${name}`);
  return index;
};
const [DAY, CHANNEL, NET, PROFIT] = [
  "Order Date",
  "Channel",
  "Net Sales (EGP)",
  "Profit (EGP)",
].map(at);
const piasters = (text = "") => {
  const [, minus = "", whole = "", part = ""] = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(text) ?? [];
  if (whole === "") throw new Error(`no amount: ${text}`);
  return Number(`${minus}1`) * (Number(whole) * 100 + Number(part.padEnd(2, "0")));
};
interface Total {
  channel: string;
  records: number;
  net: number;
  profit: number;
}
function totals(month: string, without: readonly string[] = []): Total[] {
  const found = new Map<string, Total>();
  for (const row of rows) {
    const channel = row[CHANNEL ?? -1] ?? "";
    if (!row[DAY ?? -1]?.startsWith(month) || without.includes(channel)) continue;
    const total = found.get(channel) ?? { channel, records: 0, net: 0, profit: 0 };
    total.records++;
    total.net += piasters(row[NET ?? -1]);
    total.profit += piasters(row[PROFIT ?? -1]);
    found.set(channel, total);
  }
  return [...found.values()];
}
const by = (all: Total[], what: "net" | "profit") =>
  all.toSorted((one, other) => other[what] - one[what]);

const questions = worlds().find(({ key }) => key === "retail")?.talks[0] ?? [];
const wanted: Record<string, { lines: Total[]; used: number }> = {
  "november by channel": wantedFrom(totals("2026-11"), "profit"),
  "without the website": wantedFrom(totals("2026-11", ["Website"]), "profit", 2),
  "website back, by net sales": wantedFrom(totals("2026-11"), "net", 2),
  "the month before that": wantedFrom(totals("2026-10"), "net", 2),
};
function wantedFrom(all: Total[], what: "net" | "profit", count = all.length) {
  return {
    lines: by(all, what).slice(0, count),
    used: all.reduce((sum, { records }) => sum + records, 0),
  };
}
const amount = (value: string | null | undefined) => (value == null ? null : piasters(value));
const linesOf = ({ result }: Answer) =>
  result.kind === "summary"
    ? result.groups.map(({ by: [channel], figures }) => ({
        channel,
        amounts: Object.values(figures).map((figure) => amount((figure as DatasetFigure).value)),
      }))
    : [];

const print = (text: string) => process.stdout.write(`${text}\n`);
for (const name of ["log", "info"] as const) console[name] = () => undefined;
mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-31T18:00:00Z") });
print(`SHA-256 ${createHash("sha256").update(bytes).digest("hex")}`);
print(`${rows.length} records, ${columns.length} columns`);
let wrong = 0;
const talk = await startTalk({ title: "The file", columns, rows });
for (const { name, text } of questions) {
  const calls = recordedFor(`retail/${name}`);
  const expected = wanted[name];
  if (!calls || !expected) throw new Error(`nothing recorded for ${name}`);
  mock.timers.tick(60_000);
  const answer = answerIn(await talk.ask(text, ...calls));
  const given = linesOf(answer);
  const { rows: evidence } = answer.result.evidence;
  const spoken = textOf(answer, "ar");
  const checks: [string, boolean][] = [
    [
      "result",
      given.length === expected.lines.length &&
        expected.lines.every(({ channel, net, profit }, index) => {
          const line = given[index];
          const amounts = line?.amounts ?? [];
          return (
            line?.channel === channel &&
            (amounts.includes(net) || amounts.includes(profit)) &&
            amounts.every((one) => one === net || one === profit)
          );
        }),
    ],
    ["records used", evidence.considered === rows.length && evidence.used === expected.used],
    ["numbers in sentences", unsupportedNumbers(answer).length === 0],
    ["channels in sentences", expected.lines.every(({ channel }) => spoken.includes(channel))],
  ];
  print(`\n${name}: ${text}`);
  for (const { channel, records, net, profit } of expected.lines) {
    print(
      `  added up here: ${channel}, ${records} records, ${(net / 100).toFixed(2)}, ${(profit / 100).toFixed(2)}`,
    );
  }
  print(`  ${spoken.replaceAll("\n", "\n  ")}`);
  for (const [what, isRight] of checks) {
    print(`  ${isRight ? "same" : "DIFFERENT"}: ${what}`);
    if (!isRight) wrong++;
  }
}
await talk.close();
print(`\n${wrong === 0 ? "Everything is the same" : `${wrong} checks failed`}`);
process.exitCode = wrong === 0 ? 0 : 1;
