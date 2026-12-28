import type {
  DatasetAnswer,
  DatasetComparison,
  DatasetEvidence,
  DatasetFigure,
} from "@myside/contracts";

/* Short ways to write the answers that an engine could give. All of them are made up. */

type Method = DatasetEvidence["calculations"][number]["method"];
type Type = DatasetEvidence["fields"][number]["type"];
type Warning = DatasetEvidence["warnings"][number];
type Filter = Partial<DatasetEvidence["filters"][number]> &
  Pick<DatasetEvidence["filters"][number], "field" | "op">;
type Figure = DatasetFigure | DatasetComparison;

export const figure = (value: string, unit: string | null = null, used = 5): DatasetFigure => ({
  value,
  unit,
  used,
});
export const nothing = (
  reason: "no_values" | "zero_denominator" | "mixed_currency" | "withheld",
): DatasetFigure => ({ value: null, unit: null, reason });
export const currencies = (...amounts: [string | null, string][]): DatasetFigure => ({
  ...nothing("mixed_currency"),
  byCurrency: amounts.map(([currency, value]) => ({ currency, value, used: 5 })),
});

interface Parts {
  /** What each name in a group's figures was calculated from. */
  calculations: Record<string, [Method, ...string[]]>;
  by?: DatasetAnswer["groupedBy"];
  groups: [string | boolean | null | (string | boolean | null)[], Record<string, Figure>][];
  /** Also those that are not here. */
  total?: number;
  types?: Record<string, Type>;
  filters?: Filter[];
  warnings?: Warning[];
  periods?: DatasetAnswer["periods"];
  limitations?: DatasetAnswer["limitations"];
}

const evidenceOf = ({
  calculations,
  types = {},
  filters = [],
  warnings = [],
}: Pick<Parts, "types" | "filters" | "warnings"> &
  Partial<Pick<Parts, "calculations">>): DatasetEvidence => ({
  dataset: { id: "example", version: 1 },
  filters: filters.map((filter) => ({ kept: 5, removed: 1, undecided: 0, ...filter })),
  fields: Object.entries(types).map(([name, type]) => ({ name, type, usedFor: ["filter"] })),
  calculations: Object.entries(calculations ?? {}).map(([measure, [method, ...fields]]) => ({
    measure,
    method,
    fields,
  })),
  rows: {
    counts: "only_records_you_may_see",
    considered: 6,
    used: 5,
    excluded: { byFilters: 1, outsidePeriods: 0 },
  },
  warnings,
});

export function summary({
  by = [],
  groups,
  total,
  periods = null,
  ...parts
}: Parts): DatasetAnswer {
  return {
    kind: "answer",
    operation: periods ? "comparison" : by.length > 0 ? "breakdown" : "total",
    groupedBy: by,
    periods,
    result: {
      kind: "summary",
      groups: groups.map(([name, figures]) => ({
        by: Array.isArray(name) ? name : by.length > 0 ? [name] : [],
        figures,
      })),
      total: total ?? groups.length,
      evidence: evidenceOf(parts),
    },
    limitations: ["only_records_you_may_see", ...(parts.limitations ?? [])],
  };
}

export function records(
  rows: (string | number | null)[][],
  total: number,
  parts: Pick<Parts, "types" | "filters" | "warnings"> = {},
): DatasetAnswer {
  return {
    kind: "answer",
    operation: "list",
    groupedBy: [],
    periods: null,
    result: { kind: "records", columns: ["Name"], rows, total, evidence: evidenceOf(parts) },
    limitations: ["only_records_you_may_see"],
  };
}

export const by = (field: string, bucket: "month" | "quarter" | "year" | null = null) => [
  { field, bucket },
];
export const NOVEMBER = { from: "2026-11-01", to: "2026-11-30" };
export const OCTOBER = { from: "2026-10-01", to: "2026-10-31" };
export const months = { current: NOVEMBER, previous: OCTOBER };
