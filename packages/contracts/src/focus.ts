import { z } from "zod";
import { DatasetAnswerSchema, DatasetDisplaySchema, DatasetFigureSchema } from "./datasets.js";
import {
  CoverageQuestionSchema,
  FocusContentSchema,
  FocusMeasureSchema,
  FocusProposalSchema,
  FocusViewSchema,
  GoalPeriodSchema,
  NextQuestionSchema,
} from "./focus-content.js";
import { PhraseSchema } from "./phrase.js";

/*
 * What a person has told MySide about themselves, and what it makes of a dataset for them. Nothing is remembered before they confirm it. Every number
 * is calculated by the server from the records, and none of it by a model.
 */

const Id = z.string().min(1).max(200);
const Name = z.string().min(1).max(200);
const DaySchema = z.iso.date();
const Count = z.int().min(0);
const AmountSchema = z
  .string()
  .regex(/^-?(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,6})?$/, "Expected an amount");
const PeriodSchema = z.strictObject({ from: DaySchema, to: DaySchema });

/** Whether something is looked at again when the data is opened or replaced. Apart from the rule itself, which stays when this ends. */
export const WatchStateSchema = z.strictObject({
  state: z.enum(["on", "paused"]),
  /** The version of the data that was looked at last. */
  checkedVersion: z.int().positive(),
  /** The one before, if there was another. Changes "since your earlier file" are against this. */
  earlierVersion: z.int().positive().nullable(),
  /** Since when the comparison runs, if it was begun anew. */
  isRestarted: z.boolean(),
});
export type WatchState = z.infer<typeof WatchStateSchema>;

export const FocusItemSchema = z.strictObject({
  id: Id,
  version: z.int().positive(),
  content: FocusContentSchema,
  /** The same in words. */
  text: PhraseSchema,
  /** What it does to the page. */
  effect: PhraseSchema,
  /** What the person said, if it came from a conversation. */
  said: z.string().nullable(),
  /** Null if it holds for everything. */
  dataset: z.strictObject({ id: Id, title: z.string() }).nullable(),
  /** False if it cannot be used with the data of now. `problem` says why. */
  isUsable: z.boolean(),
  problem: z
    .enum([
      "column_gone",
      "unit_changed",
      "no_date",
      "totals_only",
      /** The period has no record with a value. */
      "no_values",
      /** "The latest complete month" while none is confirmed as complete. */
      "no_complete_period",
    ])
    .nullable(),
  /** Null for what is not watched. */
  watch: WatchStateSchema.nullable(),
  confirmedAt: z.iso.datetime(),
});
export type FocusItem = z.infer<typeof FocusItemSchema>;

/** Where numbers come from, so that everybody can check them. */
export const FactsSchema = z.strictObject({
  version: z.int().positive(),
  measure: PhraseSchema,
  unit: z.string().nullable(),
  /** Null for a table without days. */
  period: PeriodSchema.nullable(),
  periodName: PhraseSchema,
  /** The column that decides about the period. */
  dateField: Name.nullable(),
  /** Whether the person has confirmed that all records of the period are there. */
  isComplete: z.boolean(),
  comparedName: PhraseSchema.nullable(),
  filters: z.array(PhraseSchema),
  records: z.strictObject({ used: Count, considered: Count }),
  /** Records that are left out of a calculation, and why. */
  excluded: z.array(PhraseSchema),
  calculation: PhraseSchema,
});
export type Facts = z.infer<typeof FactsSchema>;

/** Since the file before. Never mixed up with a change since the period before. */
export const FileChangeSchema = z.strictObject({
  earlierVersion: z.int().positive(),
  /** Null if the two cannot be compared, and `text` says why. */
  earlier: DatasetFigureSchema.nullable(),
  change: DatasetFigureSchema.nullable(),
  text: PhraseSchema,
  /** Until the person has seen it. */
  isNew: z.boolean(),
});
export type FileChange = z.infer<typeof FileChangeSchema>;

export const GoalProgressSchema = z.strictObject({
  itemId: Id,
  title: PhraseSchema,
  actual: DatasetFigureSchema,
  target: DatasetFigureSchema,
  /** What is missing, or by how much it was passed. Never below zero. */
  apart: DatasetFigureSchema,
  /** Of the target, in percent. */
  reached: DatasetFigureSchema,
  /** What would have been reached at an even pace by the day up to which the data is confirmed. Null where nobody has confirmed one. */
  evenPace: z.number().min(0).max(100).nullable(),
  /** "open": nobody has said that all records of the period are there, so that nothing is said about how it went. */
  status: z.enum(["open", "reached", "on_pace", "behind", "missed", "kept", "exceeded"]),
  /** What it comes to, in one or two sentences. */
  text: PhraseSchema,
  /** Against the period before. */
  comparison: z
    .strictObject({
      name: PhraseSchema,
      previous: DatasetFigureSchema,
      change: DatasetFigureSchema,
      changePercent: DatasetFigureSchema,
    })
    .nullable(),
  fileChange: FileChangeSchema.nullable(),
  facts: FactsSchema,
});
export type GoalProgress = z.infer<typeof GoalProgressSchema>;

/** One line of a division. Null stands for records without a value. */
const LabelSchema = z.union([z.string(), z.boolean(), z.null()]);

export const GoalViewSchema = z.strictObject({
  progress: GoalProgressSchema,
  /** What each part has brought, if there is a division and its parts add up to the whole. */
  by: Name.nullable(),
  contributors: z.array(
    z.strictObject({
      label: LabelSchema,
      value: DatasetFigureSchema,
      /** Of the actual amount, in percent. Null where nothing is a part, because something is below zero. */
      share: DatasetFigureSchema.nullable(),
    }),
  ),
  /** What is beside them, so that the parts and this are always the whole. */
  remainder: DatasetFigureSchema.nullable(),
  /** Set if the target is one that somebody tries. The one that is stored. */
  savedTarget: DatasetFigureSchema.nullable(),
  /** The period can have been named, or move with the data. */
  periodKind: z.enum(["latest", "latest_complete", "fixed"]),
});
export type GoalView = z.infer<typeof GoalViewSchema>;

/** What a period or a file is compared with. */
export const BaselineSchema = z.enum(["period_before", "year_before", "earlier_file"]);
export type Baseline = z.infer<typeof BaselineSchema>;

export const CompareViewSchema = z.strictObject({
  measure: FocusMeasureSchema,
  title: PhraseSchema,
  by: Name,
  /** The other ways to divide it. */
  divisions: z.array(Name),
  baseline: BaselineSchema,
  baselines: z.array(z.strictObject({ baseline: BaselineSchema, name: PhraseSchema })).min(1),
  total: z.strictObject({
    previous: DatasetFigureSchema,
    current: DatasetFigureSchema,
    change: DatasetFigureSchema,
    changePercent: DatasetFigureSchema,
  }),
  /** The largest change first, whichever way it goes. */
  rows: z.array(
    z.strictObject({
      label: LabelSchema,
      previous: DatasetFigureSchema,
      current: DatasetFigureSchema,
      change: DatasetFigureSchema,
    }),
  ),
  /** The way from the one total to the other, one line after the other. Null where the lines do not add up to it, such as averages. */
  steps: z
    .array(
      z.strictObject({
        kind: z.enum(["start", "change", "others", "end"]),
        /** Of a change. Null for all the others, and for records without a value. */
        label: LabelSchema,
        figure: DatasetFigureSchema,
      }),
    )
    .min(4)
    .nullable(),
  /** Which line made the difference, in words. Null if nothing has moved, or for an average. */
  driver: PhraseSchema.nullable(),
  /** Whether more is what the person wants. Null where nobody has said so. */
  wantsMore: z.boolean().nullable(),
  facts: FactsSchema,
});
export type CompareView = z.infer<typeof CompareViewSchema>;

export const RecordsViewSchema = z.strictObject({
  title: PhraseSchema,
  columns: z.array(z.strictObject({ name: Name, isNumeric: z.boolean() })),
  /** `id` names a record in this version, however the list is sorted. */
  rows: z.array(
    z.strictObject({
      id: Id,
      cells: z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])),
    }),
  ),
  total: Count,
  sort: z.strictObject({ field: Name, direction: z.enum(["asc", "desc"]) }).nullable(),
  facts: FactsSchema,
});
export type RecordsView = z.infer<typeof RecordsViewSchema>;

export const ExceptionsViewSchema = z.strictObject({
  /** The rule that it follows. Null for a limit that somebody only tries without a rule. */
  itemId: Id.nullable(),
  title: PhraseSchema,
  rule: PhraseSchema,
  field: Name,
  value: DatasetFigureSchema,
  /** Set if the limit is one that somebody tries. */
  savedValue: DatasetFigureSchema.nullable(),
  exceptions: Count,
  /** Records with a value. Those without are never counted as good. */
  known: Count,
  unknown: Count,
  /** Of those with a value. Null without any. */
  rate: DatasetFigureSchema,
  text: PhraseSchema,
  by: Name.nullable(),
  groups: z.array(
    z.strictObject({
      label: LabelSchema,
      exceptions: Count,
      known: Count,
      unknown: Count,
      /** How many of its own records with a value are exceptions, in percent. */
      rate: DatasetFigureSchema,
      /** How many of all exceptions it has, in percent. Another thing than its rate: a large line has many, and can still have a low rate. */
      share: DatasetFigureSchema,
    }),
  ),
  /** The line that has clearly more of the exceptions than of the records. Null if they are spread as the records are. */
  concentration: z
    .strictObject({
      label: LabelSchema,
      rate: DatasetFigureSchema,
      share: DatasetFigureSchema,
      /** The rate of all the other lines together. */
      elsewhere: DatasetFigureSchema,
      text: PhraseSchema,
    })
    .nullable(),
  /** How often each value or range is there. */
  distribution: z.array(
    z.strictObject({
      from: AmountSchema,
      to: AmountSchema,
      count: Count,
      isException: z.boolean(),
    }),
  ),
  comparison: z.strictObject({ name: PhraseSchema, exceptions: Count, known: Count }).nullable(),
  fileChange: FileChangeSchema.nullable(),
  facts: FactsSchema,
});
export type ExceptionsView = z.infer<typeof ExceptionsViewSchema>;

export const TimelineViewSchema = z.strictObject({
  measure: FocusMeasureSchema,
  title: PhraseSchema,
  measures: z.array(z.strictObject({ measure: FocusMeasureSchema, title: PhraseSchema })),
  every: GoalPeriodSchema,
  /** Every period between the first and the last. One without records has none, which is not zero. */
  points: z.array(
    z.strictObject({
      key: z.string(),
      name: PhraseSchema,
      period: PeriodSchema,
      figure: DatasetFigureSchema.nullable(),
      records: Count,
      isComplete: z.boolean(),
      change: DatasetFigureSchema.nullable(),
    }),
  ),
  /** Of the person's goal for such a period. */
  target: DatasetFigureSchema.nullable(),
  facts: FactsSchema,
});
export type TimelineView = z.infer<typeof TimelineViewSchema>;

/**
 * What is most worth a closer look beside the first sentence of the page. Chosen by what the person has confirmed, by how large it is for its own kind and
 * by how much of it is known, and never by comparing amounts of different units.
 */
export const InsightSchema = z.strictObject({
  kind: z.enum(["concentration", "change", "trend", "spread", "share", "missing_values"]),
  tone: z.enum(["risk", "opportunity", "fact"]),
  text: PhraseSchema,
  /** Why it is worth a look: what the numbers say, and never a cause. */
  reason: PhraseSchema,
  /** The composition that shows it. */
  view: FocusViewSchema,
  /** The rule that it is about. */
  itemId: Id.nullable(),
  next: NextQuestionSchema.nullable(),
});
export type Insight = z.infer<typeof InsightSchema>;

export const BriefingSchema = z.strictObject({
  every: GoalPeriodSchema,
  /** What it is about, as far as there are records, and what it is compared with: as many days. Null for a table without days. */
  period: PeriodSchema.nullable(),
  compared: PeriodSchema.nullable(),
  name: PhraseSchema,
  comparedName: PhraseSchema.nullable(),
  /** Whether the person has confirmed that the whole month, quarter or year is in the data. */
  isComplete: z.boolean(),
  /** The last day that has a record. */
  lastRecord: DaySchema.nullable(),
  headline: PhraseSchema,
  goals: z.array(GoalProgressSchema),
  flags: z.array(ExceptionsViewSchema),
  watches: z.array(
    z.strictObject({
      itemId: Id,
      next: NextQuestionSchema,
      title: PhraseSchema,
      text: PhraseSchema,
      fileChange: FileChangeSchema.nullable(),
    }),
  ),
  metrics: z.array(
    z.strictObject({
      next: NextQuestionSchema,
      measure: FocusMeasureSchema,
      title: PhraseSchema,
      current: DatasetFigureSchema,
      /** Null if there is nothing to compare it with. */
      comparison: z
        .strictObject({
          previous: DatasetFigureSchema,
          change: DatasetFigureSchema,
          changePercent: DatasetFigureSchema,
          /** Whether the person wants it to go this way. Null where nobody can know. */
          isGood: z.boolean().nullable(),
        })
        .nullable(),
    }),
  ),
  insight: InsightSchema.nullable(),
  /** The others, the most telling first. */
  observations: z.array(
    z.strictObject({
      kind: z.enum(["risk", "opportunity", "fact"]),
      text: PhraseSchema,
      next: NextQuestionSchema.nullable(),
    }),
  ),
  pictures: z.array(
    z.strictObject({
      id: Id,
      title: PhraseSchema,
      question: PhraseSchema,
      displays: z.array(DatasetDisplaySchema).min(1),
      answer: DatasetAnswerSchema,
      /** What the person has pinned. */
      isFirstView: z.boolean(),
    }),
  ),
  actions: z.array(NextQuestionSchema),
  facts: FactsSchema,
});
export type Briefing = z.infer<typeof BriefingSchema>;

/** The one thing to say first, for the page that somebody begins with. */
export const FindingSchema = z.strictObject({
  itemId: Id.nullable(),
  tone: z.enum(["risk", "good", "neutral"]),
  text: PhraseSchema,
  detail: PhraseSchema.nullable(),
  /** The rule that it follows from. */
  because: PhraseSchema,
  /** The composition that shows it best. */
  view: FocusViewSchema,
  isNew: z.boolean(),
});
export type Finding = z.infer<typeof FindingSchema>;

/** GET /api/datasets/:id/focus, and the answer to every change and every preview. */
export const FocusResponseSchema = z.strictObject({
  version: z.int().positive(),
  items: z.array(FocusItemSchema),
  /** Whether this only shows what would be. Nothing of it is stored. */
  isPreview: z.boolean(),
  /** The situation that the page follows now, in the person's own words. Null for the usual page. */
  situation: z.strictObject({ id: Id, when: z.string(), text: PhraseSchema }).nullable(),
  look: z.enum(["charts", "tables"]),
  coverage: z.strictObject({
    through: DaySchema.nullable(),
    /** What nobody has settled yet, if something on the page depends on it. */
    asks: CoverageQuestionSchema.nullable(),
  }),
  layout: z.strictObject({
    /** What the page shows, unless the person chooses another one now. */
    view: FocusViewSchema.nullable(),
    /** Why this one. */
    because: PhraseSchema.nullable(),
    preferred: FocusViewSchema.nullable(),
    /** Why the preferred one is not there, if it is not. */
    missing: PhraseSchema.nullable(),
    options: z.array(
      z.strictObject({
        view: FocusViewSchema,
        isPossible: z.boolean(),
        /** What it shows here, or why it cannot. */
        reason: PhraseSchema,
      }),
    ),
    /** One that fits as well, with its reason. */
    suggested: z.strictObject({ view: FocusViewSchema, reason: PhraseSchema }).nullable(),
  }),
  finding: FindingSchema.nullable(),
  /** Null while nothing is remembered about this dataset, or if nothing can be calculated. */
  briefing: BriefingSchema.nullable(),
  goal: GoalViewSchema.nullable(),
  compare: CompareViewSchema.nullable(),
  exceptions: ExceptionsViewSchema.nullable(),
  timeline: TimelineViewSchema.nullable(),
  /** Things that this person could say about this dataset. Made from its columns. */
  starters: z.array(z.string().min(1)).max(4),
  /** What they could choose where they fill something in by hand. */
  options: z.strictObject({
    measures: z.array(
      z.strictObject({
        measure: FocusMeasureSchema,
        text: PhraseSchema,
        unit: z.string().nullable(),
      }),
    ),
    flags: z.array(z.strictObject({ field: Name, unit: z.string().nullable() })),
    breakdowns: z.array(Name),
    /** The periods that have records, the latest first. */
    periods: z.array(
      z.strictObject({ every: GoalPeriodSchema, period: PeriodSchema, name: PhraseSchema }),
    ),
  }),
});
export type FocusResponse = z.infer<typeof FocusResponseSchema>;

/** GET /api/focus: everything that is remembered about this person. */
export const FocusListSchema = z.strictObject({ items: z.array(FocusItemSchema) });
export type FocusList = z.infer<typeof FocusListSchema>;

/**
 * POST /api/datasets/:id/focus/propose, for what is filled in by hand or changed in a proposal. The answer is a proposal like any other, and nothing is
 * stored before it is confirmed.
 */
export const ProposeFocusRequestSchema = z.strictObject({
  conversationId: Id.optional(),
  contents: z.array(FocusContentSchema).min(1).max(8),
});
export type ProposeFocusRequest = z.infer<typeof ProposeFocusRequestSchema>;
export const ProposeFocusResponseSchema = z.strictObject({
  conversationId: Id,
  proposal: FocusProposalSchema,
});
export type ProposeFocusResponse = z.infer<typeof ProposeFocusResponseSchema>;

/** POST /api/datasets/:id/focus/confirm and /preview. Only what the person has left in the proposal counts. */
export const ConfirmFocusRequestSchema = z.strictObject({
  conversationId: Id,
  proposalId: Id,
  items: z.array(Id).min(1).max(10),
  /** The answer to `asksCoverage`. Left out, it stays open. */
  isComplete: z.boolean().optional(),
});
export type ConfirmFocusRequest = z.infer<typeof ConfirmFocusRequestSchema>;

/** PATCH /api/focus/:id, for what is changed by hand. */
export const ChangeFocusRequestSchema = z.union([
  z.strictObject({ version: z.int().positive(), content: FocusContentSchema }),
  /** "restart" compares with the data of now from here on. "stop" ends watching, and the rule stays. */
  z.strictObject({
    version: z.int().positive(),
    watch: z.enum(["on", "paused", "restart", "stop"]),
  }),
]);
export type ChangeFocusRequest = z.infer<typeof ChangeFocusRequestSchema>;

/** POST /api/datasets/:id/focus/seen: the person has seen what is new in this version. */
export const SeenFocusRequestSchema = z.strictObject({ version: z.int().positive() });
export type SeenFocusRequest = z.infer<typeof SeenFocusRequestSchema>;
/** PUT /api/datasets/:id/focus/layout: the composition to begin with. Null takes it back. Nothing else is forgotten. */
export const LayoutFocusRequestSchema = z.strictObject({ view: FocusViewSchema.nullable() });
export type LayoutFocusRequest = z.infer<typeof LayoutFocusRequestSchema>;
/** PUT /api/datasets/:id/focus/coverage: whether all records up to this day are in the data. */
export const CoverageFocusRequestSchema = z.strictObject({
  version: z.int().positive(),
  through: DaySchema,
  isComplete: z.boolean(),
});
export type CoverageFocusRequest = z.infer<typeof CoverageFocusRequestSchema>;

/**
 * POST /api/datasets/:id/focus/explore. Calculates one composition in another way, for now only. Nothing is stored, and nothing that is watched changes.
 */
export const ExploreRequestSchema = z.discriminatedUnion("view", [
  /** Without a target or a value, as it is stored. */
  z.strictObject({ view: z.literal("goal"), itemId: Id, target: AmountSchema.optional() }),
  z.strictObject({ view: z.literal("exceptions"), itemId: Id, value: AmountSchema.optional() }),
  z.strictObject({
    view: z.literal("compare"),
    baseline: BaselineSchema,
    by: Name.optional(),
    measure: FocusMeasureSchema.optional(),
  }),
  z.strictObject({ view: z.literal("timeline"), measure: FocusMeasureSchema }),
  z.strictObject({
    view: z.literal("records"),
    /** Which of them. */
    subset: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("period"), period: PeriodSchema.nullable() }),
      z.strictObject({
        kind: z.literal("group"),
        by: Name,
        label: LabelSchema,
        period: PeriodSchema.nullable(),
      }),
      z.strictObject({
        kind: z.literal("exceptions"),
        itemId: Id,
        value: AmountSchema.optional(),
        /** One line of its division. */
        label: LabelSchema.optional(),
        /** "unknown" are the records without a value. */
        of: z.enum(["exceptions", "unknown"]),
      }),
    ]),
    sort: z.strictObject({ field: Name, direction: z.enum(["asc", "desc"]) }).optional(),
  }),
]);
export type ExploreRequest = z.infer<typeof ExploreRequestSchema>;
export const ExploreResponseSchema = z.discriminatedUnion("view", [
  z.strictObject({ view: z.literal("goal"), goal: GoalViewSchema }),
  z.strictObject({ view: z.literal("exceptions"), exceptions: ExceptionsViewSchema }),
  z.strictObject({ view: z.literal("compare"), compare: CompareViewSchema }),
  z.strictObject({ view: z.literal("timeline"), timeline: TimelineViewSchema }),
  z.strictObject({ view: z.literal("records"), records: RecordsViewSchema }),
]);
export type ExploreResponse = z.infer<typeof ExploreResponseSchema>;

/** POST /api/focus/clear: everything, or everything about one dataset. Data, kept views and answers stay. */
export const ClearFocusRequestSchema = z.strictObject({
  scope: z.union([z.literal("everything"), z.strictObject({ datasetId: Id })]),
});
export type ClearFocusRequest = z.infer<typeof ClearFocusRequestSchema>;

/** POST /api/focus/start: what somebody says before they have opened any data. */
export const HomeRequestSchema = z.strictObject({ text: z.string().trim().min(1).max(1_000) });
const HomeSourceSchema = z.strictObject({
  id: Id,
  title: z.string(),
  /** Whether a column of it has a name that they have used. */
  isNamed: z.boolean(),
});
export const HomeResponseSchema = z.discriminatedUnion("kind", [
  /** Only one dataset can be meant. The text is for its page. */
  z.strictObject({ kind: z.literal("open"), source: HomeSourceSchema }),
  /** Several could be. Nothing has been calculated yet. */
  z.strictObject({ kind: z.literal("choose"), sources: z.array(HomeSourceSchema).min(2) }),
  /** What needs attention, for each dataset on its own. Amounts of different files are never put together. */
  z.strictObject({
    kind: z.literal("findings"),
    sources: z.array(
      z.strictObject({
        ...{ id: Id, title: z.string() },
        finding: FindingSchema.nullable(),
        insight: InsightSchema.nullable(),
      }),
    ),
  }),
  z.strictObject({ kind: z.literal("memory") }),
  z.strictObject({ kind: z.literal("nothing"), reason: z.enum(["no_data", "nothing_known"]) }),
]);
export type HomeResponse = z.infer<typeof HomeResponseSchema>;
