import type { Interpretation } from "./read.js";

/*
 * Records of any kind, as they came from their source. Nothing in this folder knows what they are about:
 * names and values are data, and never instructions.
 */

export type Cell = string | number | boolean | null;

/** One table as it is stored. A trusted source makes it; its names and cells are untrusted. */
export interface Dataset {
  id: string;
  tenantId: string;
  /** Increases with every change of a column, a row or an interpretation. */
  version: number;
  /** Unique names. A field is always meant by its name, so columns may change places. */
  columns: readonly string[];
  /** Each row has one cell for each column. */
  rows: readonly (readonly Cell[])[];
  /** What a person has confirmed about columns that can be read in more than one way. */
  interpretations?: Readonly<Record<string, Interpretation>>;
}

export const LIMITS = {
  columns: 100,
  rows: 20_000,
  nameLength: 100,
  cellLength: 10_000,
  /** Longer texts are shortened in a result. The stored value stays whole. */
  shownLength: 500,
} as const;

export type DatasetErrorCode =
  /** There is no such dataset for this person. Never says whether it exists. */
  | "not_available"
  | "invalid_dataset"
  | "invalid_plan"
  | "stale_version"
  /** Also for a field that exists and that this person may not use. */
  | "unknown_field"
  | "not_supported"
  | "interpretation_needed"
  | "mixed_currency"
  | "totals_only";

/** The message can quote what the person or a hidden filter says, so a model never gets it: see `RETRY_HINT` in `query-agent.ts`. */
export class DatasetError extends Error {
  constructor(
    readonly code: DatasetErrorCode,
    message: string,
    /** The column that somebody has to say something about, for "interpretation_needed". */
    readonly field: string | null = null,
    /** Which parts of a plan are not as they have to be. Only names of the form itself, and nothing that somebody has written into it. */
    readonly parts: readonly string[] = [],
  ) {
    super(message);
  }
}

/** Refuses a table that could not be read reliably. The reason names no column and no value. */
export function assertUsable({ columns, rows }: Dataset): void {
  const refuse = (reason: string) => {
    throw new DatasetError("invalid_dataset", `The dataset cannot be used: ${reason}.`);
  };
  if (columns.length === 0 || columns.length > LIMITS.columns) refuse("too many or no columns");
  if (rows.length > LIMITS.rows) refuse("too many rows");
  if (columns.some((name) => name.trim() === "" || name.length > LIMITS.nameLength)) {
    refuse("a column has no name or a very long one");
  }
  // Names that only look different would make it unclear which field is meant.
  const names = columns.map((name) => name.normalize("NFKC").trim().toLowerCase());
  if (new Set(names).size !== names.length) refuse("two columns have the same name");
  const isCell = (cell: unknown) =>
    cell === null ||
    typeof cell === "boolean" ||
    (typeof cell === "number" && Number.isFinite(cell)) ||
    (typeof cell === "string" && cell.length <= LIMITS.cellLength);
  // By index, because `every` skips the holes of an array.
  for (const row of rows) {
    if (row.length !== columns.length) refuse("a row has another number of cells than columns");
    for (let index = 0; index < row.length; index++) {
      if (!isCell(row[index])) refuse("a cell is not a text, number, true, false or empty");
    }
  }
}
