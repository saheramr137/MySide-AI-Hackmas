/*
 * Reads a CSV file as RFC 4180 describes it, and refuses what it cannot read for certain instead of repairing it. Every
 * cell stays text: nothing is calculated, and a formula is a text like any other. What the columns mean is the caller's business.
 */

export interface CsvLimits {
  rows: number;
  columns: number;
  cellLength: number;
}

export interface CsvLine {
  cells: string[];
  /** Where it begins in the file, from 1. A cell can have several lines. */
  line: number;
}

export interface CsvTable {
  header: string[];
  /** Each has as many cells as the header. */
  rows: CsvLine[];
}

export interface CsvRefusal {
  refused:
    | "not_utf8"
    | "not_csv"
    | "no_records"
    | "too_many_rows"
    | "too_many_columns"
    | "uneven_row"
    | "open_quote"
    | "cell_too_long";
  line: number | null;
}

const refuse = (refused: CsvRefusal["refused"], line: number | null = null): CsvRefusal => ({
  refused,
  line,
});

export function readCsv(file: Uint8Array, limits: CsvLimits): CsvTable | CsvRefusal {
  let text: string;
  try {
    // Removes a byte order mark. Anything that is not UTF-8 would turn into wrong letters, above all in Arabic.
    text = new TextDecoder("utf-8", { fatal: true }).decode(file);
  } catch {
    return refuse("not_utf8");
  }
  // A picture or a workbook with another ending.
  if (text.includes("\0") || text.startsWith("PK\u0003\u0004")) return refuse("not_csv");

  const lines = split(text, delimiterOf(text), limits);
  if ("refused" in lines) return lines;
  const [header, ...rows] = lines;
  if (!header || rows.length === 0) return refuse("no_records");

  const width = header.cells.length;
  if (width > limits.columns) return refuse("too_many_columns", header.line);
  const uneven = rows.find(({ cells }) => cells.length !== width);
  if (uneven) return refuse("uneven_row", uneven.line);
  return { header: header.cells, rows };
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

function split(text: string, delimiter: string, limits: CsvLimits): CsvLine[] | CsvRefusal {
  const lines: CsvLine[] = [];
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
    if (cell.length > limits.cellLength) return refuse("cell_too_long", line);
    cells.push(cell);
    if (cells.length > limits.columns + 1) return refuse("too_many_columns", line);

    if (text[position] === delimiter) {
      position += 1;
      if (position < text.length) continue;
      cells.push("");
    }
    // The end of a line, or of the file.
    if (text[position] === "\r") position += 1;
    if (text[position] === "\n") position += 1;
    // A line without anything in it is not a record.
    if (cells.some((one) => one.trim() !== "")) lines.push({ cells, line: started });
    if (lines.length > limits.rows + 1) return refuse("too_many_rows");
    cells = [];
    line += 1;
    started = line;
  }
  return lines;
}

/** What a spreadsheet would run instead of showing, also in the wide forms that some of them accept. */
const FORMULA = /^\s*[=+\-@\uff1d\uff0b\uff0d\uff20]/;

/**
 * Writes a file that spreadsheets open correctly, with a byte order mark for Arabic. Text that would be run as a formula
 * gets an apostrophe in front. Numbers are written as they are.
 */
export function writeCsv(rows: readonly (readonly (string | number)[])[]): Uint8Array {
  const write = (cell: string | number) => {
    if (typeof cell === "number") return String(cell);
    const safe = FORMULA.test(cell) ? `'${cell}` : cell;
    return /[",;\t\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  const text = rows.map((row) => `${row.map(write).join(",")}\r\n`).join("");
  return new TextEncoder().encode(`\ufeff${text}`);
}
