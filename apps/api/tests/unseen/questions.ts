import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type {
  ConfirmReadingsRequest,
  DatasetFigure,
  DatasetQueryResponse,
  DatasetSummary,
  ImportPreview,
} from "@myside/contracts";
import type { Client, TestServer } from "../server.js";

/*
 * Tables from trades that MySide has no example of, and questions about them. The right answers come from `make.py`, which does not
 * use the engine.
 */

type By = (string | null)[];
export interface Question {
  name: string;
  text: string;
  /** What a script says in place of a model. For the last ones, what a bad model would. */
  plan: object;
  follows?: string;
  groups?: [By, string][];
  currencies?: Record<string, string>;
  compared?: { current: string; previous: string };
  /** What the person is asked back, because no single right answer can be given. */
  refused?: string;
}
export interface Table {
  title: string;
  rows: number;
  questions: Question[];
  /** Columns that cannot be used before somebody has said what they mean, and why. */
  open?: Record<string, string[]>;
  settle?: ConfirmReadingsRequest["columns"];
  settled?: Question[];
  /** Plain numbers that can be added up, with their totals. */
  amounts: Record<string, string>;
  /** Plain numbers that are only names. */
  codes?: string[];
}
const load = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");
export const tables = Object.entries(JSON.parse(load("expected.json")) as Record<string, Table>);

/** Brings the table in as its owner would, with every column left to its values. */
export async function bringTable(server: TestServer, person: Client, key: string, title: string) {
  const response = await fetch(`${server.url}/api/datasets/imports`, {
    method: "POST",
    headers: { cookie: person.cookie, "content-type": "text/csv" },
    body: load(`${key}.csv`),
  });
  const read = (await response.json()) as ImportPreview;
  if (read.status !== "ready") throw new Error(`${key} was refused: ${read.reason}`);
  const columns = read.columns.map(({ index, name }) => ({
    ...{ index, name, reading: "auto", fieldClass: "internal" },
  }));
  const { status, body } = await person.post(`/api/datasets/imports/${read.importId}/confirm`, {
    ...{ actionId: randomUUID(), title, replaces: null, shared: false, columns },
  });
  if (status !== 200) throw new Error(`${key} was not stored: ${status}`);
  return body as DatasetSummary;
}

/** What its owner says about the columns: what was open, and which plain numbers are amounts. */
export const settledColumns = (table: Table): ConfirmReadingsRequest["columns"] => [
  ...(table.settle ?? []),
  ...Object.keys(table.amounts).map((name) => ({ name, reading: "quantity" as const })),
  ...(table.codes ?? []).map((name) => ({ name, reading: "text" as const })),
];

/** As close as the engine shows it: it says when a figure is rounded, and to how many places can be seen. */
function isFigure({ value }: DatasetFigure, wanted: string) {
  if (value === null) return false;
  const places = Math.min(value.split(".")[1]?.length ?? 0, 9);
  return Math.abs(Number(value) - Number(wanted)) < 0.5 * 10 ** -places + 1e-9;
}

type Figures = Record<string, DatasetFigure & Record<string, DatasetFigure>>;
interface Group {
  by: By;
  figures: Figures;
}

function mistakesOf(given: Group[], measure: string, question: Question): string[] {
  const { groups, currencies, compared, plan } = question;
  const first = given[0]?.figures[measure];
  if (!first) return ["there is no figure"];
  if (currencies) {
    const parts = new Map(first.byCurrency?.map((part) => [part.currency, part.value]));
    const wanted = Object.entries(currencies);
    return [
      ...(first.value === null ? [] : [`one sum of several currencies: ${first.value}`]),
      ...(parts.size === wanted.length ? [] : [`${parts.size} currencies`]),
      ...wanted
        .filter(([code, value]) => Math.abs(Number(parts.get(code)) - Number(value)) > 0.005)
        .map(([code, value]) => `${code}: ${parts.get(code)} instead of ${value}`),
    ];
  }
  if (compared) {
    return Object.entries(compared)
      .filter(([part, value]) => first[part]?.value !== value)
      .map(([part, value]) => `${part}: ${first[part]?.value} instead of ${value}`);
  }
  const wanted = new Map(groups?.map(([by, value]) => [by.join(), value]));
  const names = given.map(({ by }) => by.join());
  const values = given.map(({ figures }) => Number(figures[measure]?.value));
  const isRanked = "sort" in plan;
  const isInOrder = values.every(
    (value, index) => index === 0 || value <= (values[index - 1] ?? 0),
  );
  const isFirst = values[0] === Math.max(...[...wanted.values()].map(Number));
  // Whoever asks for the most can be shown only that.
  const isShort = isRanked && given.length < wanted.size && isFirst;
  return [
    ...(isRanked && !isInOrder ? ["not in order"] : []),
    ...(isShort || names.length === wanted.size
      ? []
      : [`${names.length} of ${wanted.size} groups`]),
    ...given.flatMap(({ by, figures }) => {
      const right = wanted.get(by.join());
      const figure = figures[measure];
      if (right === undefined || !figure) return [`unexpected: ${by.join()}`];
      return isFigure(figure, right) ? [] : [`${by.join()}: ${figure.value} instead of ${right}`];
    }),
  ];
}

/** What is wrong with an answer: nothing, if it says what was calculated by hand. A model can show more than one figure. */
export function mistakesIn(answer: DatasetQueryResponse, question: Question): string[] {
  if (question.refused) {
    return answer.kind === "answer" ? ["answered what has no single answer"] : [];
  }
  if (answer.kind !== "answer") return [`no answer, but ${answer.kind}`];
  if (answer.result.kind !== "summary") return ["records instead of a figure"];
  const given = answer.result.groups as unknown as Group[];
  const lists = Object.keys(given[0]?.figures ?? {}).map((measure) =>
    mistakesOf(given, measure, question),
  );
  return lists.toSorted((a, b) => a.length - b.length)[0] ?? ["there is no figure"];
}
