import type { DatasetAnswer, DatasetFieldClass, DatasetFieldType } from "@myside/contracts";

/*
 * What this module needs from the engine and agent of MS-D02-07, and nothing else of them. The types have the same shape
 * as theirs, so that connecting them takes one small adapter: docs/api/datasets.md. Until then a server has none, and
 * says so. A test may use a scripted one, but no server may answer people with it.
 */

export type StoredCell = string | number | boolean | null;

/** What a person has confirmed about a column. */
export type Interpretation =
  { type: "number" } | { type: "text" } | { type: "date"; order: "day_first" | "month_first" };

export interface StoredDataset {
  id: string;
  tenantId: string;
  version: number;
  columns: readonly string[];
  rows: readonly (readonly StoredCell[])[];
  interpretations?: Readonly<Record<string, Interpretation>>;
}

export type FieldAccess = "read" | { totalsBy: string | null };
export type RowRule =
  | { field: string; isOneOf: readonly (string | number | boolean)[] }
  | { field: string; isUserId: true };

export interface DatasetPolicy {
  tenantId: string;
  datasetId: string;
  grants: readonly {
    to: { userId: string } | { role: string };
    fields: Readonly<Record<string, FieldAccess>>;
    rows: "all" | readonly RowRule[];
  }[];
  minGroupSize?: number;
  fieldClasses?: Readonly<Record<string, DatasetFieldClass>>;
}

/** From the session. */
export interface DatasetPerson {
  tenantId: string;
  userId: string;
  roles: readonly string[];
}

export interface DatasetAccess {
  dataset: StoredDataset;
  policy: DatasetPolicy;
  person: DatasetPerson;
}

export interface FieldDescription {
  name: string;
  type: DatasetFieldType;
  /** Set when calculations have to wait until somebody says how to read it. */
  unclear: readonly string[] | null;
  totalsOnly: { by: string | null } | null;
}

/** The person's pick for a value that the code could not tell. */
export interface ChosenValue {
  field: string;
  said: string;
  value: string;
}

export interface AnalysisContext {
  access: DatasetAccess;
  /** "2026-12-28" in `timeZone`, by the server's clock. */
  today: string;
  timeZone: string;
  earlier: readonly { from: "person" | "you"; text: string }[];
  /** Whatever came with the last answer. Only the analysis reads it, and checks it again. */
  previousPlan: unknown;
  chosen: readonly ChosenValue[];
}

export type Analysed =
  | { answer: DatasetAnswer; plan: unknown }
  | { kind: "question"; question: string; choices: readonly string[] }
  | { kind: "value_question"; field: string; said: string; choices: readonly string[] }
  | { kind: "declined"; reason: "not_available" | "not_supported" | "not_understood" };

export interface DatasetAnalysis {
  /** Null if this person can use nothing of it, or if it cannot be read. */
  describe: (access: DatasetAccess) => { recordCount: number; fields: FieldDescription[] } | null;
  /** Null if access has ended. Throws an `HttpError` if the provider fails. */
  ask: (
    request: string,
    context: AnalysisContext,
    cancelled: AbortSignal,
  ) => Promise<Analysed | null>;
}
