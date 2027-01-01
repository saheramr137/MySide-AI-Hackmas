import type { DatasetFigure, DatasetQueryResponse } from "@myside/contracts";
import type { Answer, Table } from "./talk.js";
import type { Expected } from "./worlds.js";

/* Whether a reply is right, decided from the records and the reply alone. Nothing of the product is used here. */

export type Verdict =
  | "correct answer"
  | "appropriate clarification"
  | "appropriate refusal"
  /** A result that is not what was asked for, given as the answer. */
  | "incorrect confident answer"
  | "unnecessary question"
  | "unnecessary refusal"
  | "provider error";

type Figures = Extract<Answer["result"], { kind: "summary" }>["groups"][number]["figures"];
const currentOf = (figure: Figures[string]): DatasetFigure =>
  "current" in figure ? figure.current : figure;

interface Line {
  name: string;
  values: number[];
}
function linesOf({ result }: Answer): Line[] {
  if (result.kind === "records") return [];
  return result.groups.map(({ by, figures }) => ({
    name: by.join(" / "),
    values: Object.values(figures)
      .map((figure) => currentOf(figure).value)
      .flatMap((value) => (value === null ? [] : [Number(value)])),
  }));
}
const isSame = (one: number, wanted: string) => Math.abs(one - Number(wanted)) < 0.000_002;

/** What is wrong with an answer. Nothing if it is right. */
export function mistakesIn(answer: Answer, expected: Expected): string[] {
  if ("asks" in expected) return [`answered, although ${expected.asks}`];
  if ("refuses" in expected) return [`answered, although ${expected.refuses}`];
  const given = linesOf(answer);
  const attempts = expected.answers.map(({ lines, isRanked }) => {
    const single = lines.length === 1 && lines[0]?.[0] === "" ? given[0] : undefined;
    if (given.length !== lines.length) return [`${given.length} lines, not ${lines.length}`];
    return lines.flatMap(([name, ...values], index) => {
      const line = single ?? (isRanked ? given[index] : given.find((one) => one.name === name));
      if (!line || (!single && line.name !== name)) return [`${name} is not where it belongs`];
      return values
        .filter((value) => !line.values.some((one) => isSame(one, value)))
        .map((value) => `${name || "the total"}: ${line.values.join(", ")} without ${value}`);
    });
  });
  return attempts.find((mistakes) => mistakes.length === 0) ?? attempts[0] ?? [];
}

export function judge(
  response: DatasetQueryResponse,
  expected: Expected,
): { verdict: Verdict; why: string[] } {
  if (response.kind === "answer") {
    const why = mistakesIn(response, expected);
    return { verdict: why.length === 0 ? "correct answer" : "incorrect confident answer", why };
  }
  if (response.kind === "declined") {
    if ("refuses" in expected) return { verdict: "appropriate refusal", why: [] };
    // What nothing in the table can answer may also be refused where a question would do.
    if ("asks" in expected) return { verdict: "appropriate refusal", why: [expected.asks] };
    return { verdict: "unnecessary refusal", why: [response.reason] };
  }
  if ("answers" in expected) return { verdict: "unnecessary question", why: [response.kind] };
  return { verdict: "appropriate clarification", why: [] };
}

/* Numbers in sentences */

const NUMBER = /-?\d[\d,]*(?:\.\d+)?/g;
const rounded = (value: number, places: number) => {
  const size = 10 ** places;
  return (Math.sign(value) * Math.round((Math.abs(value) + 1e-9) * size)) / size;
};

/**
 * The numbers in the sentences of an answer that neither stand in its result nor follow from it. Names of others are left out, because
 * they can hold any digits. Sums, differences and shares are calculated here again, from the numbers that the page shows. `days` are
 * known from the table itself.
 */
export function unsupportedNumbers(answer: Answer, tableDays: readonly string[] = []): string[] {
  const { result, periods } = answer;
  const { rows, warnings, filters } = result.evidence;
  const known = new Set<number>();
  const know = (value: number) => {
    for (const places of [0, 1, 2, 3, 4, 5, 6]) known.add(rounded(Math.abs(value), places));
  };
  const days = (text: string) => {
    for (const part of text.match(/\d+/g) ?? []) know(Number(part));
  };
  tableDays.forEach(days);
  for (const { count } of warnings) if (count !== undefined) know(count);
  for (const filter of filters) {
    know(filter.undecided);
    for (const text of JSON.stringify(filter).match(/\d+(?:\.\d+)?/g) ?? []) know(Number(text));
  }
  if (periods) [periods.current, periods.previous].forEach(({ from, to }) => days(from + to));
  for (const count of [rows.considered, rows.used, result.total]) know(count);
  if (result.kind === "records") know(result.rows.length);
  else {
    const { groups } = result;
    know(groups.length);
    for (let count = 1; count <= groups.length; count++) know(count);
    for (const { by } of groups) for (const name of by) days(String(name));
    for (const name of Object.keys(groups[0]?.figures ?? {})) {
      const numbersOf = (part: "current" | "previous") =>
        groups.flatMap(({ figures }) => {
          const figure = figures[name];
          if (!figure) return [];
          const one = "current" in figure ? figure[part] : figure;
          for (const { value } of one.byCurrency ?? []) know(Number(value));
          if (one.value !== null && /^\d{4}-/.test(one.value)) days(one.value);
          return one.value === null || Number.isNaN(Number(one.value)) ? [] : [Number(one.value)];
        });
      const [now, before] = [numbersOf("current"), numbersOf("previous")];
      const sums = [now, before].map((all) => all.reduce((sum, one) => sum + one, 0));
      const all = [...now, ...before, ...sums];
      for (const one of all) {
        know(one);
        for (const other of all) {
          know(one - other);
          // A sentence subtracts the numbers that it names, so that everybody can do the same.
          const [here, there] = [rounded(one, 2), rounded(other, 2)];
          know(here - there);
          if (there !== 0) know(((here - there) / there) * 100);
          if (other !== 0) {
            know((one / other) * 100);
            know(((one - other) / other) * 100);
          }
        }
      }
    }
  }
  return answer.told.flatMap(({ text }) =>
    [text.en, text.ar].flatMap((sentence) =>
      (sentence.replace(/\u2068[^\u2069]*\u2069/g, " ").match(NUMBER) ?? [])
        .map((found) => Number(found.replaceAll(",", "")))
        .filter((value) => !known.has(rounded(Math.abs(value), 6)))
        .map((value) => `${value} in “${sentence}”`),
    ),
  );
}

/* What must stay on the server */

/** Longer than three letters, so that "Yes" or a number of one digit is no finding. */
export function secretsOf({ columns, rows, shared = [] }: Table): string[] {
  const values = new Set<string>();
  columns.forEach((column, index) => {
    if (shared.includes(column)) return;
    for (const row of rows.slice(0, 400)) {
      const cell = row[index] ?? "";
      // Days are told as a range, and numbers never. A word of a column's name is no secret, and "true" is a word of JSON.
      if (
        cell.length > 3 &&
        !/^(?:[\d.,\- ]+|true|false)$/.test(cell) &&
        !columns.some((name) => name.includes(cell))
      )
        values.add(cell);
    }
  });
  return [...values];
}
