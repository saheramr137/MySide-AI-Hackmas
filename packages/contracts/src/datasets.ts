import { z } from "zod";
import {
  FocusIntentSchema,
  FocusProposalSchema,
  FocusViewSchema,
  NextQuestionSchema,
} from "./focus-content.js";
import { PhraseSchema } from "./phrase.js";

/*
 * Questions about any table, and importing one. The browser sends words and IDs: identity, access, versions, plans, earlier
 * messages, the meaning of a choice and the date are the server's own.
 */

const Id = z.string().min(1).max(100);
const Name = z.string().min(1).max(100);
const Count = z.int().nonnegative();
const isUnique = (values: readonly unknown[]) => new Set(values).size === values.length;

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
  /** Whether this person imported it. Only then can they add to it, confirm its columns or delete it. */
  mine: z.boolean(),
  /** Whether others can use some of it. An example is for everyone. */
  shared: z.boolean(),
});
export type DatasetSummary = z.infer<typeof DatasetSummarySchema>;

/** GET /api/datasets. Only what this person can open. */
export const DatasetListResponseSchema = z.strictObject({
  datasets: z.array(DatasetSummarySchema),
  canImport: z.boolean(),
  /** Whether questions in a person's own words can be answered, which takes a model. Suggestions and kept views do not. */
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
    /**
     * Set if the text was spoken, with the words that `TranscribeResponse` was not sure of. It can only make the server more careful with the
     * question, and never changes what the person may see.
     */
    heard: z.strictObject({ unsure: z.array(z.string().min(1).max(100)).max(50) }).optional(),
    /** The composition on the page, so that "make this my default view" can mean it. */
    view: FocusViewSchema.optional(),
    /** The situation that the page follows, so that the answer does as well. */
    situation: Id.optional(),
  }),
  /** Answers a `value_question`. The server knows what the IDs stand for. */
  z.strictObject({ conversationId: Id, questionId: Id, choiceId: Id }),
  /** Runs a suggestion of `DiscoveryResponse`. Its words are not sent, because others wrote the names in them. */
  z.strictObject({ datasetId: Id, suggestionId: Id, conversationId: Id.optional() }),
  /** Goes on from a view that the person has kept: its answer of now begins a new conversation. */
  z.strictObject({ datasetId: Id, viewId: Id }),
  /** Runs one of the `followUps` of an answer. The server has made it, and knows what the ID stands for. */
  z.strictObject({ conversationId: Id, answerId: Id, followUpId: Id }),
]);
export type DatasetQueryRequest = z.infer<typeof DatasetQueryRequestSchema>;

/**
 * An exact number as text, such as "-1250.10". Every digit is kept, also a last zero. Other ways of writing a number are
 * refused ("1,250", "1e3", ".5", "007", "+1", Arabic digits), because two readers could understand them differently.
 */
const DecimalSchema = z.string().regex(/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/, "Expected a decimal");
/** A day that exists, "YYYY-MM-DD". */
const DaySchema = z.iso.date();
/** The form of an ISO 4217 code, such as "EGP". Whether a code is in use is not checked. */
const CurrencySchema = z.string().regex(/^[A-Z]{3}$/, "Expected a currency code");

export const DatasetFigureSchema = z
  .strictObject({
    /** An exact decimal number or a day. Text, so that no digit is lost. */
    value: z.union([DecimalSchema, DaySchema]).nullable(),
    /** `no_records` is for a line that one of two periods does not have: it is new or gone, and no value is missing. */
    reason: z
      .enum(["no_values", "no_records", "zero_denominator", "mixed_currency", "withheld"])
      .optional(),
    unit: z.union([z.literal("%"), CurrencySchema]).nullable(),
    used: Count.optional(),
    rounded: z.literal(true).optional(),
    /** The parts of a mixed figure. They are never added. Null is for amounts that name no currency. */
    byCurrency: z
      .array(
        z.strictObject({ currency: CurrencySchema.nullable(), value: DecimalSchema, used: Count }),
      )
      .min(2)
      .refine((parts) => isUnique(parts.map(({ currency }) => currency)), "a currency is repeated")
      .optional(),
  })
  .refine(({ value, reason }) => (value === null) === (reason !== undefined), {
    message: "a reason is given if, and only if, there is no value",
    path: ["reason"],
  })
  .refine(({ value, unit }) => unit === null || !DaySchema.safeParse(value).success, {
    message: "a day has no unit",
    path: ["unit"],
  })
  .refine(({ value, rounded }) => !rounded || DecimalSchema.safeParse(value).success, {
    message: "only a number can be rounded",
    path: ["rounded"],
  })
  .refine(({ reason, byCurrency }) => !byCurrency || reason === "mixed_currency", {
    message: "only a figure in several currencies has parts",
    path: ["byCurrency"],
  })
  // A change in percent between two currencies keeps its "%".
  .refine(({ reason, unit }) => reason !== "mixed_currency" || unit === null || unit === "%", {
    message: "several currencies are not one unit",
    path: ["unit"],
  })
  .refine(({ reason, used }) => !["no_values", "no_records"].includes(reason ?? "") || !used, {
    message: "values were used",
    path: ["used"],
  });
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
  currency: CurrencySchema.optional(),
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
    /** The values are for one unit each, such as a price, so their sum is no amount that anybody pays. */
    "sum_of_unit_values",
    /** The values say how much there was at one moment, such as a balance, and the sum takes several moments. */
    "sum_over_time",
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
        /** A part of everything that the conditions leave, in percent. */
        "share_of_total",
      ]),
      fields: z.array(Name),
      /** What the parts are parts of. For two periods that of the current one, and then that of the previous one. */
      wholes: z.array(DatasetFigureSchema).min(1).max(2).optional(),
      /** Fields whose conditions narrow the part, and not the whole. */
      beyond: z.array(Name).optional(),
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
  z
    .strictObject({
      kind: z.literal("records"),
      columns: z.array(Name),
      /** One cell for each column, in the same order. A missing value is null, and never left out. */
      rows: z.array(z.array(DatasetCellSchema)),
      total: Count,
      evidence: DatasetEvidenceSchema,
    })
    .refine(({ columns, rows }) => rows.every((row) => row.length === columns.length), {
      message: "each row needs one cell for each column",
      path: ["rows"],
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

/** Both days belong to it, so one day is a period too. */
const PeriodSchema = z
  .strictObject({ from: DaySchema, to: DaySchema })
  // Written like this, days sort as text.
  .refine(({ from, to }) => from <= to, { message: "ends before it begins", path: ["to"] });

const hasComparison = (result: DatasetResult) =>
  result.kind === "summary" &&
  result.groups.some(({ figures }) => Object.values(figures).some((one) => "current" in one));

/** What was calculated. Never a model's words, and nothing in it is markup. */
export const DatasetAnswerSchema = z
  .strictObject({
    kind: z.literal("answer"),
    operation: z.enum(["list", "total", "breakdown", "comparison"]),
    groupedBy: z.array(
      z.strictObject({
        field: Name,
        bucket: z.enum(["day", "month", "quarter", "year"]).nullable(),
      }),
    ),
    /** The days that were compared. Which of the two is earlier is up to the question. */
    periods: z.strictObject({ current: PeriodSchema, previous: PeriodSchema }).nullable(),
    /** What decides about the order of the lines: a result or a field. Null or left out if nothing does. */
    sortedBy: z
      .strictObject({
        by: z.enum(["measure", "field"]),
        name: Name,
        direction: z.enum(["asc", "desc"]),
        /** For two periods. */
        of: z.enum(["current", "previous", "change"]).optional(),
      })
      .nullable()
      .optional(),
    result: DatasetResultSchema,
    limitations: z.array(
      z.enum([
        "only_records_you_may_see",
        "current_period_unfinished",
        "read_as_you_said",
        "value_matched_by_sound",
        /** A word of the person was found under another name, such as in another language. */
        "value_matched_by_meaning",
        "average_instead_of_total",
      ]),
    ),
  })
  .refine(
    ({ operation, periods, result }) =>
      periods !== null || (operation !== "comparison" && !hasComparison(result)),
    { message: "a comparison needs its periods", path: ["periods"] },
  )
  .refine(({ periods, result }) => periods === null || result.kind === "summary", {
    message: "a list of records compares nothing",
    path: ["periods"],
  });
export type DatasetAnswer = z.infer<typeof DatasetAnswerSchema>;

export const DatasetDeclineReasonSchema = z.enum([
  "not_available",
  "not_supported",
  "not_understood",
]);

/** The ways to show an answer that say nothing wrong. The best one is first, and a table is always among them. */
export const DatasetDisplaySchema = z.enum(["table", "kpi", "bar", "line", "heat"]);
export type DatasetDisplay = z.infer<typeof DatasetDisplaySchema>;
const Displays = z.array(DatasetDisplaySchema).min(1).refine(isUnique, "a display is repeated");

/** The language of a question in the person's own words. Left out for a click, which has none. */
const AskedIn = z.enum(["en", "ar"]).optional();

/**
 * What an answer says, in a few sentences. Code makes them from the calculated result alone, so every number in them is one of
 * the result or follows from it. Names and values stand between U+2068 and U+2069.
 */
export const AnswerTextSchema = z.array(
  z.strictObject({
    kind: z.enum([
      /** What was asked for. Always the first. */
      "answer",
      /** How the values compare. */
      "comparison",
      /** How it went over time. */
      "trend",
      /** Something that stands out, such as a value below zero. */
      "exception",
      /** How it is beside a target or a limit of their own, where they have asked for that as well. */
      "target",
      /** How the question was understood. */
      "understood",
      /** What is missing or could mislead. */
      "note",
    ]),
    text: PhraseSchema,
  }),
);
export type AnswerText = z.infer<typeof AnswerTextSchema>;

const conversationId = { conversationId: Id, language: AskedIn };
export const DatasetQueryResponseSchema = z.discriminatedUnion("kind", [
  DatasetAnswerSchema.safeExtend({
    ...conversationId,
    /** Names this answer in the conversation, for keeping it. */
    answerId: Id,
    displays: Displays,
    told: AnswerTextSchema.min(1),
    /** Why it looks another way than usual: a situation that the person has told about, and is in now. */
    situation: z.strictObject({ id: Id, text: PhraseSchema }).optional(),
    /** Questions that go on from this answer. The server has checked that each has an answer. */
    followUps: z.array(z.strictObject({ id: Id, text: PhraseSchema })).max(4),
  }),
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
  /** Something about the person to remember or to forget, which waits for their yes. */
  z.strictObject({
    ...conversationId,
    kind: z.literal("focus_proposal"),
    proposal: FocusProposalSchema,
  }),
  /** What is known about them and their goals, said from the calculated briefing or from what is stored. */
  z.strictObject({
    ...conversationId,
    kind: z.literal("focus"),
    about: z.enum(["goal", "attention", "memory", "saved", "view", "situation", "nothing"]),
    /** What they want to see of the page, such as the change or the records. */
    intent: FocusIntentSchema.optional(),
    lines: z.array(PhraseSchema).min(1),
    next: z.array(NextQuestionSchema).max(4),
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
export const ColumnReadingSchema = z.enum([
  "auto",
  "text",
  /** Can be counted with and averaged, such as a grade or a temperature. */
  "number",
  /** Can also be added up, such as hours or pieces. */
  "quantity",
  "money",
  "percent",
  "day_first",
  "month_first",
]);
export type ColumnReading = z.infer<typeof ColumnReadingSchema>;

/** What a reading needs besides: which currency a symbol means, and which mark comes before the decimals. */
const ReadingShape = {
  reading: ColumnReadingSchema,
  currency: CurrencySchema.optional(),
  decimal: z.enum(["point", "comma"]).optional(),
};
type Reading = z.infer<z.ZodObject<typeof ReadingShape>>;
const isWholeReading = ({ reading, currency, decimal }: Reading) =>
  (currency === undefined || reading === "money") &&
  (decimal === undefined || ["number", "quantity", "money", "percent"].includes(reading));
const NOT_FOR_THIS = "this does not belong to the reading";

/** What the values leave open. The options are the only answers that settle it. */
export const OpenReadingSchema = z.strictObject({
  kind: z.enum([
    "date_order",
    "decimal_mark",
    "quantity_or_identifier",
    "currency_symbol",
    /** The numbers can be calculated with, but only a person knows whether adding them up says anything. */
    "number_use",
  ]),
  options: z.array(z.string()),
});
export type OpenReading = z.infer<typeof OpenReadingSchema>;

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
        toConfirm: z.array(OpenReadingSchema),
        missing: Count,
        /** Values that a spreadsheet would run as a formula. Here they are only text. */
        formulas: Count,
      }),
    ),
  }),
  ImportRefusalSchema,
]);
export type ImportPreview = z.infer<typeof ImportPreviewSchema>;

// Invisible letters could make two names look the same, or turn a line of text around.
// eslint-disable-next-line no-control-regex -- removing them is the point
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
/** Two columns with the same key have the same name for people. Empty if nothing of the name can be seen. */
export const columnNameKey = (name: string): string =>
  name.replace(INVISIBLE, " ").replace(/\s+/g, " ").normalize("NFKC").trim().toLowerCase();

/**
 * POST /api/datasets/imports/:id/confirm. Answers with a `DatasetSummary`. Only the server knows how many columns the file
 * has, so it also checks every index against the import that it stored, before anything is saved.
 */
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
        index: Count.max(IMPORT_LIMITS.columns - 1),
        name: z
          .string()
          .trim()
          .min(1)
          .max(IMPORT_LIMITS.nameLength)
          .refine((name) => columnNameKey(name) !== "", "nothing of this name can be seen"),
        ...ReadingShape,
        fieldClass: DatasetFieldClassSchema,
      }),
    )
    .min(1)
    .max(IMPORT_LIMITS.columns)
    .refine((columns) => columns.every(isWholeReading), NOT_FOR_THIS)
    // The messages name no column, because a name can be personal.
    .refine((columns) => isUnique(columns.map(({ index }) => index)), "a column is used twice")
    .refine(
      (columns) => isUnique(columns.map(({ name }) => columnNameKey(name))),
      "two columns have the same name",
    ),
});
export type ConfirmImportRequest = z.infer<typeof ConfirmImportRequestSchema>;

/**
 * POST /api/datasets/:id/readings. Says how columns of one's own dataset are to be read, which makes a new version.
 * Answers with a `DatasetSummary`.
 */
export const ConfirmReadingsRequestSchema = z.strictObject({
  actionId: z.uuid(),
  /** The version that the person has seen. */
  version: z.int().positive(),
  columns: z
    .array(z.strictObject({ name: Name, ...ReadingShape }))
    .min(1)
    .max(IMPORT_LIMITS.columns)
    .refine((columns) => columns.every(isWholeReading), NOT_FOR_THIS)
    .refine((columns) => isUnique(columns.map(({ name }) => name)), "a column is used twice"),
});
export type ConfirmReadingsRequest = z.infer<typeof ConfirmReadingsRequestSchema>;

/** GET /api/datasets/:id/discovery. Made from the columns by the server, without a model, and for this person only. */
export const DiscoveryResponseSchema = z.strictObject({
  dataset: DatasetSummarySchema,
  questions: z.array(z.strictObject({ id: Id, text: PhraseSchema })),
  /** A first look. Null if nothing can be said safely. */
  overview: z
    .array(
      z.strictObject({
        id: Id,
        title: PhraseSchema,
        question: PhraseSchema,
        displays: Displays,
        answer: DatasetAnswerSchema,
      }),
    )
    .nullable(),
  /** Columns that are left out until somebody says how to read them. */
  toConfirm: z.array(
    z.strictObject({
      field: Name,
      type: DatasetFieldTypeSchema,
      open: z.array(OpenReadingSchema).min(1),
    }),
  ),
});
export type DiscoveryResponse = z.infer<typeof DiscoveryResponseSchema>;

const ViewTitle = z
  .string()
  .trim()
  .min(1)
  .max(100)
  // Invisible letters and those that turn the direction of a text.
  .refine((text) => !/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(text), "not a title");
/** `auto` is the best display for the answer of the day. */
export const PreferredDisplaySchema = z.enum(["auto", ...DatasetDisplaySchema.options]);
export type PreferredDisplay = z.infer<typeof PreferredDisplaySchema>;

/** POST /api/saved-views. Keeps an answer of a conversation. A plan or a result from a browser is refused. */
export const KeepViewRequestSchema = z.strictObject({
  actionId: z.uuid(),
  conversationId: Id,
  answerId: Id,
  title: ViewTitle,
  display: PreferredDisplaySchema,
});
export type KeepViewRequest = z.infer<typeof KeepViewRequestSchema>;

export const SavedViewSummarySchema = z.strictObject({
  id: Id,
  version: z.int().positive(),
  datasetId: Id,
  /** Null if this person cannot open the dataset now. Why is not said. */
  datasetTitle: z.string().nullable(),
  title: ViewTitle,
  display: PreferredDisplaySchema,
});
export type SavedViewSummary = z.infer<typeof SavedViewSummarySchema>;

/** GET /api/saved-views. Only one's own. */
export const SavedViewListSchema = z.strictObject({ views: z.array(SavedViewSummarySchema) });

/** PATCH /api/saved-views/:id. Changes how a view looks, and never what it calculates. */
export const ChangeViewRequestSchema = z.strictObject({
  version: z.int().positive(),
  title: ViewTitle,
  display: PreferredDisplaySchema,
});
export type ChangeViewRequest = z.infer<typeof ChangeViewRequestSchema>;

/** GET /api/saved-views/:id. Calculated again each time. `not_available` never says why. */
export const OpenedViewSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ready"),
    view: SavedViewSummarySchema,
    display: DatasetDisplaySchema,
    displays: Displays,
    notices: z.array(z.enum(["fixed_days", "other_display"])),
    answer: DatasetAnswerSchema,
  }),
  z.strictObject({ status: z.literal("not_available"), view: SavedViewSummarySchema }),
  z.strictObject({
    status: z.literal("fields_not_available"),
    view: SavedViewSummarySchema,
    fields: z.array(z.string()),
  }),
  z.strictObject({
    status: z.literal("changed"),
    view: SavedViewSummarySchema,
    fields: z.array(
      z.strictObject({ name: z.string(), change: z.enum(["type", "reading", "currency"]) }),
    ),
  }),
  z.strictObject({ status: z.literal("older_data"), view: SavedViewSummarySchema }),
]);
export type OpenedView = z.infer<typeof OpenedViewSchema>;
