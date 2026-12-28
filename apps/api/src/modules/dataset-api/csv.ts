import { IMPORT_LIMITS, type ImportRefusal } from "@myside/contracts";

/*
 * Reads a CSV file as RFC 4180 describes it, and refuses what it cannot read for certain instead of repairing it. Every
 * cell stays text: nothing is calculated, and a formula is a text like any other.
 */

export interface CsvTable {
  columns: { name: string; renamed: "empty" | "duplicate" | "shortened" | null }[];
  /** Null for an empty cell. */
  rows: (string | null)[][];
}

const refuse = (reason: ImportRefusal["reason"], line: number | null = null): ImportRefusal => ({
  status: "refused",
  reason,
  line,
});

export function readCsv(file: Uint8Array): CsvTable | ImportRefusal {
  let text: string;
  try {
    // Removes a byte order mark. Anything that is not UTF-8 would turn into wrong letters, above all in Arabic.
    text = new TextDecoder("utf-8", { fatal: true }).decode(file);
  } catch {
    return refuse("not_utf8");
  }
  // A picture or a workbook with another ending.
  if (text.includes("\0") || text.startsWith("PK\u0003\u0004")) return refuse("not_csv");

  const lines = split(text, delimiterOf(text));
  if ("status" in lines) return lines;
  const [header, ...records] = lines;
  if (!header || records.length === 0) return refuse("no_records");

  const width = header.cells.length;
  if (width > IMPORT_LIMITS.columns) return refuse("too_many_columns");
  const uneven = records.find(({ cells }) => cells.length !== width);
  if (uneven) return refuse("uneven_row", uneven.line);
  return {
    columns: nameColumns(header.cells),
    rows: records.map(({ cells }) => cells.map((cell) => (cell.trim() === "" ? null : cell))),
  };
}

/** The one that occurs most in the first line, outside of quotes. */
function delimiterOf(text: string): string {
  const counts = new Map([",", ";", "\t"].map((mark) => [mark, 0]));
  let isQuoted = false;
  for (const letter of text) {
    if (letter === '"') isQuoted = !isQuoted;
    else if (!isQuoted && (letter === "\n" || letter === "\r")) break;
    else if (!isQuoted && counts.has(letter)) counts.set(letter, (counts.get(letter) ?? 0) + 1);
  }
  const [best] = [...counts].sort(([, a], [, b]) => b - a);
  return best?.[0] ?? ",";
}

interface Line {
  cells: string[];
  line: number;
}

function split(text: string, delimiter: string): Line[] | ImportRefusal {
  const lines: Line[] = [];
  let cells: string[] = [];
  let line = 1;
  let started = 1;
  let position = 0;

  while (position < text.length) {
    let cell = "";
    if (text[position] === '"') {
      const opened = line;
      position += 1;
      for (;;) {
        const end = text.indexOf('"', position);
        if (end === -1) return refuse("open_quote", opened);
        const part = text.slice(position, end);
        cell += part;
        line += part.split("\n").length - 1;
        position = end + 1;
        // Two quotes are one quote inside the text.
        if (text[position] !== '"') break;
        cell += '"';
        position += 1;
      }
      const next = text[position];
      if (next !== undefined && next !== delimiter && next !== "\n" && next !== "\r") {
        return refuse("open_quote", opened);
      }
    } else {
      const start = position;
      while (position < text.length) {
        const letter = text[position];
        if (letter === delimiter || letter === "\n" || letter === "\r") break;
        position += 1;
      }
      cell = text.slice(start, position);
    }
    if (cell.length > IMPORT_LIMITS.cellLength) return refuse("cell_too_long", line);
    cells.push(cell);
    if (cells.length > IMPORT_LIMITS.columns + 1) return refuse("too_many_columns", line);

    const isNextCell = text[position] === delimiter;
    if (isNextCell) {
      position += 1;
      if (position < text.length) continue;
      cells.push("");
    }
    // The end of a line, or of the file.
    if (text[position] === "\r") position += 1;
    if (text[position] === "\n") position += 1;
    // A line without anything in it is not a record.
    if (cells.some((one) => one.trim() !== "")) lines.push({ cells, line: started });
    if (lines.length > IMPORT_LIMITS.rows + 1) return refuse("too_many_rows");
    cells = [];
    line += 1;
    started = line;
  }
  return lines;
}

export const sameName = (name: string) => name.normalize("NFKC").trim().toLowerCase();

/** Invisible letters could make two names look the same, or turn a line of text around. */
// eslint-disable-next-line no-control-regex -- removing them is the point
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
export const cleanName = (name: string) => name.replace(INVISIBLE, " ").replace(/\s+/g, " ").trim();

function nameColumns(names: readonly string[]): CsvTable["columns"] {
  const taken = new Set<string>();
  // Names from the file come first, so that a made-up one never takes the place of a real one.
  const own = new Set(names.map((name) => sameName(cleanName(name))));
  return names.map((original, index) => {
    const name = cleanName(original);
    const short = name.slice(0, IMPORT_LIMITS.nameLength).trim();
    if (short && !taken.has(sameName(short))) {
      taken.add(sameName(short));
      return { name: short, renamed: short === name ? null : "shortened" };
    }
    const base = short ? short.slice(0, IMPORT_LIMITS.nameLength - 6) : "Column";
    let number = short ? 2 : index + 1;
    const next = () => (short ? `${base} (${number})` : `${base} ${number}`);
    while (taken.has(sameName(next())) || own.has(sameName(next()))) number += 1;
    taken.add(sameName(next()));
    return { name: next(), renamed: short ? "duplicate" : "empty" };
  });
}

/** What a spreadsheet would run. "-5" and "+20 100" are ordinary values. */
export const isFormula = (cell: string) =>
  /^\s*(?:[=@]|[+-](?![\d\s.(]))/.test(cell) && cell.length > 1;
