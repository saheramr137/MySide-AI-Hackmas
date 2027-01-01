import { columnNameKey, IMPORT_LIMITS, type ImportRefusal } from "@myside/contracts";
import { readCsv as readTable } from "../../infrastructure/csv.js";

/* What datasets add to the shared reader of CSV files: names for the columns, and null for an empty cell. */

export interface CsvTable {
  columns: { name: string; renamed: "empty" | "duplicate" | "shortened" | null }[];
  /** Null for an empty cell. */
  rows: (string | null)[][];
}

export function readCsv(file: Uint8Array): CsvTable | ImportRefusal {
  const table = readTable(file, IMPORT_LIMITS);
  if ("refused" in table) return { status: "refused", reason: table.refused, line: table.line };
  return {
    columns: nameColumns(table.header),
    rows: table.rows.map(({ cells }) => cells.map((cell) => (cell.trim() === "" ? null : cell))),
  };
}

/** Invisible letters could make two names look the same, or turn a line of text around. */
// eslint-disable-next-line no-control-regex -- removing them is the point
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
export const cleanName = (name: string) => name.replace(INVISIBLE, " ").replace(/\s+/g, " ").trim();

function nameColumns(names: readonly string[]): CsvTable["columns"] {
  const taken = new Set<string>();
  // Names from the file come first, so that a made-up one never takes the place of a real one.
  const own = new Set(names.map((name) => columnNameKey(name)));
  return names.map((original, index) => {
    const name = cleanName(original);
    const short = name.slice(0, IMPORT_LIMITS.nameLength).trim();
    if (short && !taken.has(columnNameKey(short))) {
      taken.add(columnNameKey(short));
      return { name: short, renamed: short === name ? null : "shortened" };
    }
    const base = short ? short.slice(0, IMPORT_LIMITS.nameLength - 6) : "Column";
    let number = short ? 2 : index + 1;
    const next = () => (short ? `${base} (${number})` : `${base} ${number}`);
    while (taken.has(columnNameKey(next())) || own.has(columnNameKey(next()))) number += 1;
    taken.add(columnNameKey(next()));
    return { name: next(), renamed: short ? "duplicate" : "empty" };
  });
}

/** What a spreadsheet would run. "-5" and "+20 100" are ordinary values. */
export const isFormula = (cell: string) =>
  /^\s*(?:[=@]|[+-](?![\d\s.(]))/.test(cell) && cell.length > 1;
