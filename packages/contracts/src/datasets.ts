import { z } from "zod";

/*
 * Questions about any table, and importing one. The browser sends words and IDs: identity, access, versions, plans, earlier
 * messages, the meaning of a choice and the date are the server's own.
 */

const Id = z.string().min(1).max(100);
const Name = z.string().min(1).max(100);
const Count = z.int().nonnegative();

export const DatasetFieldTypeSchema = z.enum([
  "number",
  "money",
  "percent",
  "date",
  "boolean",
  "category",
  "text",
]);
export type DatasetFieldType = z.infer<typeof DatasetFieldTypeSchema>;

/** Values of `public` fields may go to the AI provider. Those of `internal` and `personal` ones stay on the server. */
export const DatasetFieldClassSchema = z.enum(["public", "internal", "personal"]);
export type DatasetFieldClass = z.infer<typeof DatasetFieldClassSchema>;

export const DatasetSummarySchema = z.strictObject({
  id: Id,
  title: z.string().min(1),
  version: z.int().positive(),
  /** Whether MySide made it up or somebody imported it. */
  source: z.enum(["example", "import"]),
});
export type DatasetSummary = z.infer<typeof DatasetSummarySchema>;

/** GET /api/datasets. Only what this person can open. */
export const DatasetListResponseSchema = z.strictObject({
  datasets: z.array(DatasetSummarySchema),
  canImport: z.boolean(),
  /** False while this server has nothing that can answer questions. */
  canAsk: z.boolean(),
});
export type DatasetListResponse = z.infer<typeof DatasetListResponseSchema>;

/** GET /api/datasets/:id. Nothing in it says that there are other fields or records. */
export const DatasetDetailSchema = DatasetSummarySchema.extend({
  /** Null while nothing on this server can read the records. The same holds for `type`. */
  recordCount: Count.nullable(),
  fields: z.array(
    z.strictObject({
      name: Name,
      type: DatasetFieldTypeSchema.nullable(),
      /** The ways in which it could be read, if somebody has to say which. */
      unclear: z.array(z.string()).nullable(),
      /** Only totals, for all records or for each value of the field `by`. */
      totalsOnly: z.strictObject({ by: z.string().nullable() }).nullable(),
      /** Whether its values may be sent to the AI provider. */
      sharedWithAi: z.boolean(),
    }),
  ),
});
export type DatasetDetail = z.infer<typeof DatasetDetailSchema>;

/** POST /api/datasets/query. Strict, so that a plan, a policy or an earlier message is refused. */
export const DatasetQueryRequestSchema = z.union([
  z.strictObject({
    datasetId: Id,
    text: z.string().trim().min(1).max(1_000),
    conversationId: Id.optional(),
  }),
  /** Answers a `value_question`. The server knows what the IDs stand for. */
  z.strictObject({ conversationId: Id, questionId: Id, choiceId: Id }),
]);
export type DatasetQueryRequest = z.infer<typeof DatasetQueryRequestSchema>;

export const DatasetFigureSchema = z
  .strictObject({
    /** An exact decimal number or a day. Text, so that no digit is lost. */
    value: z.string().nullable(),
    reason: z.enum(["no_values", "zero_denominator", "mixed_currency", "withheld"]).optional(),
    unit: z.string().nullable(),
    used: Count.optional(),
    rounded: z.literal(true).optional(),
    byCurrency: z
      .array(z.strictObject({ currency: z.string().nullable(), value: z.string(), used: Count }))
      .optional(),
  })
  .refine(({ value, reason }) => value !== null || reason !== undefined, "null needs a reason");
export type DatasetFigure = z.infer<typeof DatasetFigureSchema>;

export const DatasetComparisonSchema = z.strictObject({
  current: DatasetFigureSchema,
  previous: DatasetFigureSchema,
  change: DatasetFigureSchema,
  changePercent: DatasetFigureSchema,
});
export type DatasetComparison = z.infer<typeof DatasetComparisonSchema>;

const DatasetCellSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export type DatasetCell = z.infer<typeof DatasetCellSchema>;

const DatasetFilterSchema = z.strictObject({
  field: Name,
  op: z.enum([
    "equals",
    "not_equals",
    "in",
    "contains",
    "less_than",
    "at_most",
    "more_than",
    "at_least",
    "between",
    "is_missing",
    "is_present",
  ]),
  value: DatasetCellSchema.optional(),
  values: z.array(DatasetCellSchema).optional(),
  from: DatasetCellSchema.optional(),
  to: DatasetCellSchema.optional(),
  currency: z.string().optional(),
  kept: Count,
  removed: Count,
  /** Removed because the value is missing or cannot be read. */
  undecided: Count,
});
export type DatasetFilter = z.infer<typeof DatasetFilterSchema>;

export const DatasetWarningSchema = z.strictObject({
  code: z.enum([
    "missing_values",
    "conflicting_values",
    "assumed_interpretation",
    "mixed_currency",
    "zero_denominator",
    "rounded",
    "average_of_percentages",
    "spellings_merged",
    "value_not_found",
    "groups_withheld",
    "text_shortened",
    "result_shortened",
    "no_records",
  ]),
  field: z.string().optional(),
  measure: z.string().optional(),
  count: Count.optional(),
});
export type DatasetWarning = z.infer<typeof DatasetWarningSchema>;

export const DatasetEvidenceSchema = z.strictObject({
  dataset: z.strictObject({ id: Id, version: z.int().positive() }),
  filters: z.array(DatasetFilterSchema),
  fields: z.array(
    z.strictObject({
      name: Name,
      type: DatasetFieldTypeSchema,
      usedFor: z.array(z.enum(["list", "filter", "group", "measure", "period", "sort"])),
    }),
  ),
  calculations: z.array(
    z.strictObject({
      measure: z.string(),
      method: z.enum([
        "count_of_records",
        "count_of_values",
        "sum",
        "sum_divided_by_count",
        "lowest",
        "highest",
        "total_divided_by_total",
      ]),
      fields: z.array(Name),
    }),
  ),
  rows: z.strictObject({
    counts: z.literal("only_records_you_may_see"),
    considered: Count,
    used: Count,
    excluded: z.strictObject({ byFilters: Count, outsidePeriods: Count }),
  }),
  warnings: z.array(DatasetWarningSchema),
});
export type DatasetEvidence = z.infer<typeof DatasetEvidenceSchema>;

export const DatasetResultSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("records"),
    columns: z.array(Name),
    rows: z.array(z.array(DatasetCellSchema)),
    total: Count,
    evidence: DatasetEvidenceSchema,
  }),
  z.strictObject({
    kind: z.literal("summary"),
    groups: z.array(
      z.strictObject({
        /** One for each part of `groupedBy`. Null for records without a value. */
        by: z.array(z.union([z.string(), z.boolean(), z.null()])),
        figures: z.record(z.string(), z.union([DatasetFigureSchema, DatasetComparisonSchema])),
      }),
    ),
    total: Count,
    evidence: DatasetEvidenceSchema,
  }),
]);
export type DatasetResult = z.infer<typeof DatasetResultSchema>;

const PeriodSchema = z.strictObject({ from: z.iso.date(), to: z.iso.date() });

/** What was calculated. Never a model's words, and nothing in it is markup. */
export const DatasetAnswerSchema = z.strictObject({
  kind: z.literal("answer"),
  operation: z.enum(["list", "total", "breakdown", "comparison"]),
  groupedBy: z.array(
    z.strictObject({
      field: Name,
      bucket: z.enum(["day", "month", "quarter", "year"]).nullable(),
    }),
  ),
  periods: z.strictObject({ current: PeriodSchema, previous: PeriodSchema }).nullable(),
  result: DatasetResultSchema,
  limitations: z.array(
    z.enum([
      "only_records_you_may_see",
      "current_period_unfinished",
      "read_as_you_said",
      "value_matched_by_sound",
    ]),
  ),
});
export type DatasetAnswer = z.infer<typeof DatasetAnswerSchema>;

export const DatasetDeclineReasonSchema = z.enum([
  "not_available",
  "not_supported",
  "not_understood",
]);

const conversationId = { conversationId: Id };
export const DatasetQueryResponseSchema = z.discriminatedUnion("kind", [
  DatasetAnswerSchema.extend(conversationId),
  /** Written by a model: plain text, and never a link or markup. */
  z.strictObject({
    ...conversationId,
    kind: z.literal("question"),
    question: z.string().min(1),
    choices: z.array(z.string()),
  }),
  /** Which value of a field did the person mean by `said`? Each choice can be used once. */
  z.strictObject({
    ...conversationId,
    kind: z.literal("value_question"),
    questionId: Id,
    field: Name,
    said: z.string(),
    choices: z.array(z.strictObject({ id: Id, label: z.string() })),
  }),
  z.strictObject({
    ...conversationId,
    kind: z.literal("declined"),
    reason: DatasetDeclineReasonSchema,
  }),
]);
export type DatasetQueryResponse = z.infer<typeof DatasetQueryResponseSchema>;

/** Of a CSV file. Checked by the server; the page only tells people early. */
export const IMPORT_LIMITS = {
  bytes: 1_000_000,
  rows: 5_000,
  columns: 50,
  nameLength: 100,
  cellLength: 2_000,
} as const;

export const ImportRefusalSchema = z.strictObject({
  status: z.literal("refused"),
  reason: z.enum([
    "not_utf8",
    "not_csv",
    "no_records",
    "too_many_rows",
    "too_many_columns",
    "cell_too_long",
    "open_quote",
    "uneven_row",
  ]),
  /** The line in the file, counted from 1. */
  line: z.int().positive().nullable(),
});
export type ImportRefusal = z.infer<typeof ImportRefusalSchema>;

/** How a person says that a column is to be read. `auto` leaves it to its values. */
export const ColumnReadingSchema = z.enum(["auto", "text", "number", "day_first", "month_first"]);
export type ColumnReading = z.infer<typeof ColumnReadingSchema>;

/** POST /api/datasets/imports, with the file as text/csv. Nothing is imported before it is confirmed. */
export const ImportPreviewSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ready"),
    importId: Id,
    rowCount: z.int().positive(),
    columns: z.array(
      z.strictObject({
        index: Count,
        name: Name,
        /** Why the name is not that of the file. */
        renamed: z.enum(["empty", "duplicate", "shortened"]).nullable(),
        samples: z.array(z.string()),
        type: DatasetFieldTypeSchema.nullable(),
        unclear: z.array(z.string()).nullable(),
        missing: Count,
        /** Values that a spreadsheet would run as a formula. Here they are only text. */
        formulas: Count,
      }),
    ),
  }),
  ImportRefusalSchema,
]);
export type ImportPreview = z.infer<typeof ImportPreviewSchema>;

/** POST /api/datasets/imports/:id/confirm. Answers with a `DatasetSummary`. */
export const ConfirmImportRequestSchema = z.strictObject({
  actionId: z.uuid(),
  title: z.string().trim().min(1).max(80),
  /** Adds a version to an imported dataset, if it is still at this version. Null makes a new one. */
  replaces: z.strictObject({ datasetId: Id, version: z.int().positive() }).nullable(),
  /** Whether others in the organization can use the fields that are not personal. */
  shared: z.boolean(),
  /** Columns that are left out here are not stored. */
  columns: z
    .array(
      z.strictObject({
        index: Count,
        name: z.string().trim().min(1).max(100),
        reading: ColumnReadingSchema,
        fieldClass: DatasetFieldClassSchema,
      }),
    )
    .min(1)
    .max(IMPORT_LIMITS.columns),
});
export type ConfirmImportRequest = z.infer<typeof ConfirmImportRequestSchema>;
