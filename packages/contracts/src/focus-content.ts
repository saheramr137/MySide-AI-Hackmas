import { z } from "zod";
import { PhraseSchema } from "./phrase.js";

/* What a person can tell MySide about themselves. Nothing of it is remembered before they have confirmed it. */

const Id = z.string().min(1).max(200);
const Name = z.string().min(1).max(200);
const DaySchema = z.iso.date();
const AmountSchema = z
  .string()
  .regex(/^(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,6})?$/, "Expected an amount");
const SignedAmountSchema = z
  .string()
  .regex(/^-?(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,6})?$/, "Expected an amount");

/** Something that can be followed: an amount, an average, or how many records there are. */
export const FocusMeasureSchema = z
  .strictObject({ op: z.enum(["sum", "avg", "count"]), field: Name.nullable() })
  .refine(({ op, field }) => (op === "count") === (field === null), "only records have no field");
export type FocusMeasure = z.infer<typeof FocusMeasureSchema>;

export const GoalPeriodSchema = z.enum(["month", "quarter", "year"]);
export type GoalPeriod = z.infer<typeof GoalPeriodSchema>;

/**
 * Which month, quarter or year is meant. One that somebody has named stays that one. The others move with the data, and "latest_complete" only to
 * a period that the person has confirmed as complete.
 */
export const FocusPeriodSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("latest") }),
  z.strictObject({ kind: z.literal("latest_complete") }),
  z
    .strictObject({ kind: z.literal("fixed"), from: DaySchema, to: DaySchema })
    .refine(({ from, to }) => from <= to, { message: "ends before it begins", path: ["to"] }),
]);
export type FocusPeriod = z.infer<typeof FocusPeriodSchema>;

/** The unit that the amounts had when somebody set a goal. In another one the goal says nothing. */
const UnitSchema = z.string().min(1).max(3).nullable();

/** The compositions of a page about data. Which of them fit is decided by the server, from the data and what is known about the person. */
export const FocusViewSchema = z.enum([
  "briefing",
  "goal",
  "compare",
  "exceptions",
  "timeline",
  "records",
]);
export type FocusView = z.infer<typeof FocusViewSchema>;

export const FlagOpSchema = z.enum(["more_than", "at_least", "less_than", "at_most"]);
export type FlagOp = z.infer<typeof FlagOpSchema>;

/** In the person's own words, and only one line of them. */
const SituationSchema = z
  .string()
  .trim()
  .min(4)
  .max(120)
  .refine((text) => !/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(text), "not a line");

export const FocusContentSchema = z.discriminatedUnion("kind", [
  /** What matters to them, the most important first. */
  z.strictObject({
    kind: z.literal("metrics"),
    measures: z.array(FocusMeasureSchema).min(1).max(4),
  }),
  z.strictObject({
    kind: z.literal("goal"),
    measure: FocusMeasureSchema,
    target: AmountSchema,
    every: GoalPeriodSchema,
    /** For what should stay low, such as a cost. */
    isLimit: z.boolean(),
    /** Without one, the latest. */
    period: FocusPeriodSchema.optional(),
    unit: UnitSchema.optional(),
  }),
  /** Single records that somebody wants to see: "longer than four days". */
  z.strictObject({
    kind: z.literal("flag"),
    field: Name,
    op: FlagOpSchema,
    value: SignedAmountSchema,
    /** By what they are counted. */
    by: Name.nullable(),
    every: GoalPeriodSchema,
    period: FocusPeriodSchema,
    unit: UnitSchema.optional(),
  }),
  /** By what they look at it. */
  z.strictObject({ kind: z.literal("breakdown"), field: Name }),
  /** What they call a column. */
  z.strictObject({
    kind: z.literal("meaning"),
    field: Name,
    means: z.string().trim().min(1).max(60),
  }),
  /** Up to which day all records are in the data, and the end of a period that is not complete yet. Only a person can know that. */
  z
    .strictObject({
      kind: z.literal("coverage"),
      through: DaySchema.nullable(),
      open: DaySchema.nullable(),
    })
    .refine(({ through, open }) => through !== null || open !== null, "says nothing"),
  z.strictObject({ kind: z.literal("look"), prefer: z.enum(["charts", "tables"]) }),
  z.strictObject({ kind: z.literal("answers"), length: z.enum(["short", "full"]) }),
  /** The composition to begin with. */
  z.strictObject({ kind: z.literal("layout"), view: FocusViewSchema }),
  /** What holds only then: "when I present to the board, use charts". Everything that it does not say stays as usual. */
  z.strictObject({
    kind: z.literal("situation"),
    when: SituationSchema,
    then: z
      .strictObject({
        view: FocusViewSchema.optional(),
        prefer: z.enum(["charts", "tables"]).optional(),
        length: z.enum(["short", "full"]).optional(),
        by: Name.optional(),
      })
      .refine((then) => Object.values(then).some(Boolean), "says nothing"),
  }),
  /** An answer that they want to see first. Its plan never leaves the server. */
  z.strictObject({ kind: z.literal("first_view"), title: z.string().min(1).max(120) }),
  /** An answer that is calculated again with every new version of the data. Its plan never leaves the server either. */
  z.strictObject({ kind: z.literal("watch"), title: z.string().min(1).max(120) }),
]);
export type FocusContent = z.infer<typeof FocusContentSchema>;

/** A period that somebody has to settle, with everything that the data says about it. */
export const CoverageQuestionSchema = z.strictObject({
  from: DaySchema,
  to: DaySchema,
  name: PhraseSchema,
  records: z.int().min(0),
  firstRecord: DaySchema,
  lastRecord: DaySchema,
});
export type CoverageQuestion = z.infer<typeof CoverageQuestionSchema>;

/** What a conversation or a form suggests to remember or to forget. */
export const FocusProposalSchema = z.strictObject({
  proposalId: Id,
  action: z.enum(["remember", "forget"]),
  items: z
    .array(
      z.strictObject({
        id: Id,
        content: FocusContentSchema,
        text: PhraseSchema,
        /** What it takes the place of. */
        replaces: PhraseSchema.nullable(),
      }),
    )
    .min(1),
  /** What the page does after a yes. */
  effects: z.array(PhraseSchema),
  /** Whether the period is complete, if that matters here and nobody has said it. */
  asksCoverage: CoverageQuestionSchema.nullable(),
  /** What was not understood, or was taken in a certain way. */
  notes: z.array(PhraseSchema),
  /** The person's own words that none of this is about. They are shown, so that nobody takes them for kept. */
  leftOut: z.array(z.string().min(1)).optional(),
  /** Who understood the words: the rules of the server, a model, or nobody, because it was filled in by hand. */
  understoodBy: z.enum(["rules", "model", "form"]),
});
export type FocusProposal = z.infer<typeof FocusProposalSchema>;

/** A question that the server has answered already. Its ID runs it as a suggestion. */
export const NextQuestionSchema = z.strictObject({ id: Id, text: PhraseSchema });
export type NextQuestion = z.infer<typeof NextQuestionSchema>;

/** What a sentence wants to see of the page, such as "show me the change". */
export const FocusIntentSchema = z.strictObject({
  view: FocusViewSchema,
  /** For "what if my goal were 350": shown, and never stored. */
  whatIf: AmountSchema.nullable(),
  /** The situation that the person is in, if they have said so. The page follows what holds then until they go back. */
  situation: Id.optional(),
});
export type FocusIntent = z.infer<typeof FocusIntentSchema>;
