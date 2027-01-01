import {
  FocusViewSchema,
  type FocusContent,
  type FocusMeasure,
  type FocusPeriod,
  type GoalPeriod,
  type Phrase,
} from "@myside/contracts";
import { z } from "zod";
import { toDecimal, toText } from "../datasets/decimal.js";
import { wholePeriod } from "../datasets/calendar.js";
import type { DatasetProfile } from "../datasets/profile.js";
import { flat, monthOf, wordsIn } from "../datasets/readings.js";
import { numbersIn } from "../datasets/said.js";
import { breakdownsIn, COUNT, dateIn, fieldOf, flagsIn, isSame, measureOf } from "./measures.js";
import type { Statement } from "./statement.js";

/*
 * What a model may say about the person who speaks, and what it is told about them. It only understands: every column is looked up, every amount has to
 * be in the person's own words, and nothing is kept before they have confirmed it.
 */

export function rememberInput() {
  const field = z.string().max(100);
  const period = z
    .string()
    .max(20)
    .optional()
    .describe(
      'Only if they name one: "2026-09", "2026-Q3", "2026", or "latest_complete" for the latest complete one.',
    );
  return z.strictObject({
    matters: z
      .array(field)
      .optional()
      .describe(
        'Fields that matter to them, the most important first. "records" for how many records there are.',
      ),
    target: z
      .strictObject({
        field: field.optional().describe('What it is for. "records" for a number of records.'),
        amount: z.string().max(40).describe("The number that they said, in digits."),
        every: z.enum(["month", "quarter", "year"]).optional(),
        isLimit: z.boolean().optional().describe("True for something that should stay below it."),
        period,
      })
      .optional(),
    flag: z
      .strictObject({
        field,
        op: z.enum(["more_than", "at_least", "less_than", "at_most"]),
        value: z.string().max(40).describe("The number that they said, in digits."),
        by: field.optional().describe("The field that they want to count them by."),
        period,
      })
      .optional()
      .describe("Single records that they always want to see, such as those over a limit."),
    meaning: z
      .strictObject({ field, means: z.string().max(60).describe("Their own words for it.") })
      .optional()
      .describe("What they call a field."),
    complete: z
      .strictObject({ period: z.string().max(20), isComplete: z.boolean() })
      .optional()
      .describe("Only if they say that all records of a period are there, or are not."),
    looksBy: field.optional().describe("The field that they want things divided by."),
    look: z.enum(["charts", "tables"]).optional(),
    answers: z.enum(["short", "full"]).optional(),
    notFound: z
      .array(z.string().max(100))
      .optional()
      .describe("What they named, and no field holds."),
    forget: z
      .array(
        z.enum([
          ...["goal", "flag", "metrics", "breakdown", "meaning", "look", "answers"],
          ...["first_view", "layout", "watch", "all"],
        ] as const),
      )
      .optional(),
    pin: z
      .boolean()
      .optional()
      .describe("True if the answer that they see should come first from now on."),
    show: z.enum(["goal", "attention", "memory"]).optional(),
    view: FocusViewSchema.optional().describe(
      "The way they want to see the page now: the change, the exceptions, over time, or the records behind it.",
    ),
    whatIf: z
      .string()
      .max(40)
      .optional()
      .describe("Another target or limit that they only want to try, in digits."),
  });
}
export type RememberInput = z.infer<ReturnType<typeof rememberInput>>;

/** Null if nothing in it can be used. */
export function statementOf(
  input: RememberInput,
  profile: DatasetProfile,
  text: string,
  hasAnswer: boolean,
): Statement | null {
  if (input.forget && input.forget.length > 0) return { kind: "forget", what: input.forget };
  if (input.pin && hasAnswer) return { kind: "pin" };
  const measured = (name: string | undefined): FocusMeasure | null => {
    if (name === undefined) return null;
    if (/^records?$/i.test(name)) return COUNT;
    const found = fieldOf(profile, name);
    return found ? measureOf(found) : null;
  };
  const measures = (input.matters ?? []).flatMap((name) => measured(name) ?? []);
  const contents: FocusContent[] = [];
  const notes: Phrase[] = [];
  const own = measures.filter(
    (one, index) => measures.findIndex((other) => isSame(one, other)) === index,
  );
  if (own.length > 0) contents.push({ kind: "metrics", measures: own.slice(0, 4) });
  if (input.target) {
    const { field, amount, isLimit = false } = input.target;
    const target = said(amount);
    const measure = measured(field) ?? own[0] ?? null;
    const period = periodOf(input.target.period, text);
    const every = input.target.every ?? period?.every ?? "month";
    if (target !== null && target !== "0" && measure && dateIn(profile)) {
      contents.push({
        ...{ kind: "goal", measure, target, every, isLimit },
        ...(period && (period.period.kind !== "fixed" || period.every === every)
          ? { period: period.period }
          : {}),
      });
    }
  }
  if (input.flag) {
    const { field, op, by } = input.flag;
    const value = said(input.flag.value);
    const isThere = flagsIn(profile).some(({ name }) => name === field);
    const division = breakdownsIn(profile).find(({ name }) => name === by)?.name ?? null;
    const period = periodOf(input.flag.period, text);
    if (value !== null && isThere) {
      contents.push({
        ...{ kind: "flag", field, op, value, by: division },
        every: period?.every ?? "month",
        period: period?.period ?? { kind: "latest" },
      });
    }
  }
  if (input.meaning && fieldOf(profile, input.meaning.field)) {
    const means = input.meaning.means.trim();
    // Their own words, and none that a model has thought of.
    const isSaid = wordsIn(flat(means)).every((word) => wordsIn(flat(text)).includes(word));
    if (means !== "" && isSaid)
      contents.push({ kind: "meaning", field: input.meaning.field, means });
  }
  const closed =
    input.complete && SAYS_COMPLETE.test(text)
      ? periodOf(input.complete.period, text)?.period
      : undefined;
  if (input.complete && closed?.kind === "fixed") {
    const { isComplete } = input.complete;
    contents.push({
      kind: "coverage",
      ...(isComplete ? { through: closed.to, open: null } : { through: null, open: closed.to }),
    });
  }
  if (
    input.looksBy !== undefined &&
    breakdownsIn(profile).some(({ name }) => name === input.looksBy)
  )
    contents.push({ kind: "breakdown", field: input.looksBy });
  if (input.look) contents.push({ kind: "look", prefer: input.look });
  if (input.answers) contents.push({ kind: "answers", length: input.answers });
  for (const word of (input.notFound ?? []).slice(0, 3)) {
    notes.push({
      en: `I found no column for “\u2068${word}\u2069”, so I left it out.`,
      ar: `مالقيتش عمود اسمه «\u2068${word}\u2069»، فسبته.`,
    });
  }
  if (contents.length > 0) return { kind: "remember", contents, notes };
  if (input.view || input.whatIf !== undefined) {
    const whatIf = input.whatIf === undefined ? null : said(input.whatIf);
    return { kind: "view", view: input.view ?? "goal", whatIf };
  }
  return input.show ? { kind: "show", what: input.show } : null;

  /** A model can misread an amount. One that the person has not said is never proposed to them as theirs. */
  function said(amount: string): string | null {
    const exact = toDecimal(amount.replace(/[,_\s]/g, ""));
    const plain = exact && toText(exact);
    return plain !== null && numbersIn([text]).has(plain) ? plain : null;
  }
}

/** Whether a month is all there is for a person to say, and never for a model to conclude. */
const SAYS_COMPLETE =
  /(?<!\p{L})(?:complete|completed|closed|final|finished|done|missing|everything|all (?:in|there|of it|records)|(?:ال)?كامل[ةه]?|مكتمل[ةه]?|مقفول[ةه]?|خلصان[ةه]?|خلص|ناقص|كل)(?!\p{L})/iu;

/** The period that a model has understood, if the person has named it: its month by name, its quarter or its year. */
function periodOf(
  wanted: string | undefined,
  text: string,
): { period: FocusPeriod; every: GoalPeriod } | null {
  if (wanted === undefined) return null;
  const words = wordsIn(flat(text));
  if (wanted === "latest_complete") {
    const isSaid =
      /complete|full|closed|finished|whole/iu.test(text) ||
      words.some((word) => /^(?:ال)?(?:كامل|مقفول|خلصان|مكتمل)/u.test(word));
    return isSaid ? { period: { kind: "latest_complete" }, every: "month" } : null;
  }
  const span = wholePeriod(wanted);
  if (!span) return null;
  const isMonth = /^\d{4}-\d{2}$/.test(wanted);
  const isSaid = isMonth
    ? words.some((word) => monthOf(word) === Number(wanted.slice(5))) || text.includes(wanted)
    : wanted.includes("-Q")
      ? /q[1-4]|quarter/iu.test(text) || words.some((word) => /^(?:ال)?ربع$/u.test(word))
      : text.includes(wanted);
  const isOtherYear = /(?:19|20)\d{2}/.test(text) && !text.includes(wanted.slice(0, 4));
  return isSaid && !isOtherYear
    ? {
        period: { kind: "fixed", ...span },
        every: isMonth ? "month" : wanted.includes("-Q") ? "quarter" : "year",
      }
    : null;
}

/** Names of columns and ways to see them. Amounts are not needed to choose a plan, so the model does not hear of a target. */
export function personForModel(contents: readonly FocusContent[], { fields }: DatasetProfile) {
  const isHere = (name: string | null) =>
    name !== null && fields.some((field) => field.name === name);
  const matters = contents
    .flatMap((one) => (one.kind === "metrics" ? one.measures : []))
    .flatMap(({ field }) => (field !== null && isHere(field) ? [field] : []));
  const looksBy = contents.flatMap((one) =>
    one.kind === "breakdown" && isHere(one.field) ? [one.field] : [],
  )[0];
  const calls = contents.flatMap((one) =>
    one.kind === "meaning" && isHere(one.field) ? [{ field: one.field, means: one.means }] : [],
  );
  const person = {
    ...(matters.length > 0 && { matters }),
    ...(looksBy !== undefined && { looksBy }),
    // So that "the longest duration" finds the column that they call so.
    ...(calls.length > 0 && { calls }),
  };
  return Object.keys(person).length > 0 ? { person } : {};
}
