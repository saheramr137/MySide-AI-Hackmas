import type { Cell } from "./dataset.js";
import type { Filter } from "./plan.js";
import type { FieldType } from "./read.js";

/* The answer to a plan, with the evidence for it. */

export type EmptyReason =
  /** No record has a value to calculate with. This is not zero. */
  | "no_values"
  /** There is no record at all, such as of something that is new. Nothing is missing then. */
  | "no_records"
  | "zero_denominator"
  | "mixed_currency"
  /** Too few records, or it would show the total of too few. */
  | "withheld";

/** One calculated value. */
export interface Figure {
  /** An exact decimal number or a day. Null always comes with a reason. */
  value: string | null;
  reason?: EmptyReason;
  /** A currency, "%", or for a ratio such as "EGP". Null for a plain number. */
  unit: string | null;
  /** How many values were used. Left out when it is withheld. */
  used?: number;
  /** Rounded after `DIVISION_PLACES` digits. */
  rounded?: true;
  /** Amounts of different currencies are never added. These are the answers for each. */
  byCurrency?: readonly { currency: string | null; value: string; used: number }[];
}

export interface Comparison {
  current: Figure;
  previous: Figure;
  change: Figure;
  /** The change in percent of the earlier value. */
  changePercent: Figure;
}

export interface Warning {
  code:
    | "missing_values"
    | "conflicting_values"
    | "assumed_interpretation"
    | "mixed_currency"
    | "zero_denominator"
    | "rounded"
    | "average_of_percentages"
    | "sum_of_unit_values"
    | "sum_over_time"
    | "spellings_merged"
    | "value_not_found"
    | "groups_withheld"
    | "text_shortened"
    | "result_shortened"
    | "no_records";
  field?: string;
  measure?: string;
  /** Records, values or groups that it is about. */
  count?: number;
}

/** Why the answer is what it is. Everything in it is about the records that this person may see. */
export interface Evidence {
  dataset: { id: string; version: number };
  filters: readonly (Filter & {
    kept: number;
    removed: number;
    /** Removed because the value is missing or does not fit, so that nobody can tell. */
    undecided: number;
  })[];
  fields: readonly {
    name: string;
    type: FieldType;
    usedFor: readonly ("list" | "filter" | "group" | "measure" | "period" | "sort")[];
  }[];
  calculations: readonly {
    measure: string;
    method: Method;
    fields: readonly string[];
    /** What the parts are parts of: for two periods that of the current one, and then that of the previous one. */
    wholes?: readonly Figure[];
    /** Fields whose conditions narrow the part, and not the whole. */
    beyond?: readonly string[];
  }[];
  rows: {
    /** Always so: how many others there may be is never said. */
    counts: "only_records_you_may_see";
    considered: number;
    used: number;
    excluded: { byFilters: number; outsidePeriods: number };
  };
  warnings: readonly Warning[];
}

export type Method =
  | "count_of_records"
  | "count_of_values"
  | "sum"
  | "sum_divided_by_count"
  | "lowest"
  | "highest"
  | "total_divided_by_total"
  /** In percent of everything that the conditions leave, also of lines that are not shown. */
  | "share_of_total";

export type Result = { evidence: Evidence } & (
  | {
      kind: "records";
      columns: readonly string[];
      /** The original values. */
      rows: readonly (readonly Cell[])[];
      total: number;
      /** Which record each line is, among those that this person may see. Only if it was asked for. */
      positions?: readonly number[];
    }
  | {
      kind: "summary";
      groups: readonly {
        /** One for each part of `groupBy`. Null for records without a usable value. */
        by: readonly (string | boolean | null)[];
        figures: Readonly<Record<string, Figure | Comparison>>;
      }[];
      /** Also those beyond the limit. */
      total: number;
    }
);
