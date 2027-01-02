import type { DatasetFigure, Facts, FocusContent, FocusMeasure, Phrase } from "@myside/contracts";
import type { DatasetAccess } from "../dataset-api/analysis.js";
import { isolated, WORDS } from "../dataset-api/answer-words.js";
import type { Span } from "../datasets/calendar.js";
import { DatasetError } from "../datasets/dataset.js";
import { toDecimal, type Decimal } from "../datasets/decimal.js";
import { examine } from "../datasets/engine.js";
import type { DatasetProfile, FieldProfile } from "../datasets/profile.js";
import type { Comparison, Figure, Result } from "../datasets/result.js";
import { dateIn, fieldOf, nameOf, planMeasure, problemOf, unitOf, type Basis } from "./measures.js";
import { UNKNOWN_COVERAGE, type Coverage } from "./periods.js";

/*
 * One person's view of one version of a table, read a single time. Everything that a page shows is calculated from it, with the access of this
 * moment. It is never kept: only finished results are.
 */

/** Whether something is looked at again with every version, and against which one. */
export interface StoredWatch {
  state: "on" | "paused";
  /** The version that the person has seen last, and the one before. */
  checked: number;
  before: number | null;
  restarted: boolean;
}

/** One thing that the person has confirmed, as it is stored. */
export interface Remembered {
  id: string;
  content: FocusContent;
  /** Only for an answer that they have pinned or watch. It is checked again. */
  plan?: unknown;
  basis?: Basis | undefined;
  watch?: StoredWatch | undefined;
  /** How many records there were up to the day that they have confirmed, and in which version a period was not complete. */
  counted?: number | undefined;
  openIn?: number | undefined;
  /** Of a situation: its words say something of the table, or a number, so they are never copied for searching. */
  isLocal?: boolean | undefined;
}

export type Of<Kind extends FocusContent["kind"]> = Omit<Remembered, "content"> & {
  content: Extract<FocusContent, { kind: Kind }>;
};

export interface Desk {
  profile: DatasetProfile;
  version: number;
  today: string;
  /** What can be used with this version. */
  of: <Kind extends FocusContent["kind"]>(kind: Kind) => Of<Kind>[];
  coverage: Coverage;
  /** The column that says when, unless a rule was made with another one. */
  date: FieldProfile | undefined;
  /** Null for a plan that this person or this table does not allow. */
  run: (draft: object, options?: { positions?: boolean }) => Result | null;
  /** The same table in an earlier version, if this person may see that one. */
  earlier: (version: number) => Desk | null;
  /** The version before, for a comparison that nobody has to watch. */
  previousVersion: number | null;
  /** The same table with other rules. It is not read again. */
  withRules: (remembered: readonly Remembered[]) => Desk;
}

export function openDesk(
  access: DatasetAccess,
  remembered: readonly Remembered[],
  today: string,
  /** Gives the records of an earlier version, or null. */
  versionOf: (version: number) => DatasetAccess | null = () => null,
  previousVersion: number | null = null,
): Desk {
  const { profile, run: answer } = examine(access);
  const run: Desk["run"] = (draft, options) => {
    try {
      return answer({ dataset: profile.dataset, ...draft }, options);
    } catch (error) {
      if (error instanceof DatasetError) return null;
      throw error;
    }
  };
  const read = new Map<number, Desk | null>();
  const earlier: Desk["earlier"] = (version) => {
    if (version >= profile.dataset.version) return null;
    const known = read.get(version);
    if (known !== undefined) return known;
    const made = open();
    read.set(version, made);
    return made;

    function open(): Desk | null {
      const older = versionOf(version);
      try {
        return older && openDesk(older, [], today);
      } catch (error) {
        if (error instanceof DatasetError) return null;
        throw error;
      }
    }
  };
  return withRules(remembered);

  function withRules(rules: readonly Remembered[]): Desk {
    const usable = rules.filter(
      ({ content, basis }) => problemOf(content, profile, basis) === null,
    );
    const desk: Desk = {
      ...{ profile, today, run, previousVersion, earlier, withRules },
      version: profile.dataset.version,
      of: <Kind extends FocusContent["kind"]>(kind: Kind) =>
        usable.filter((one): one is Remembered & Of<Kind> => one.content.kind === kind),
      coverage: UNKNOWN_COVERAGE,
      date: dateIn(profile),
    };
    desk.coverage = coverageOf(desk);
    return desk;
  }
}

/** What the person has said about how complete it is, as long as nothing of it has gone since. */
function coverageOf(desk: Desk): Coverage {
  const [known] = desk.of("coverage");
  if (!known) return UNKNOWN_COVERAGE;
  const { content, counted, openIn } = known;
  const { through, open } = content;
  const date = dateIn(desk.profile, known.basis?.dateField);
  const isStill =
    through !== null &&
    date !== undefined &&
    (counted === undefined || recordsThrough(desk, date.name, through) >= counted);
  return {
    through: isStill ? through : null,
    // A new file can have what was missing, so it is asked again.
    notYet: openIn === desk.version ? open : null,
  };
}
export function recordsThrough(desk: Desk, date: string, through: string): number {
  const result = desk.run({
    kind: "records",
    select: [date],
    where: [{ field: date, op: "at_most", value: through }],
    limit: 1,
  });
  return result?.kind === "records" ? result.total : 0;
}

/* Small things that every view needs */

export const during = (date: FieldProfile | undefined, span: Span | null): object[] =>
  span && date ? [{ field: date.name, op: "between", from: span.from, to: span.to }] : [];

export const summary = (
  groupBy: object[],
  measures: readonly FocusMeasure[],
  more: object = {},
) => ({
  kind: "summary",
  groupBy,
  measures: measures.map((measure, index) => planMeasure(measure, `m${index + 1}`)),
  ...more,
});

export type Groups = Extract<Result, { kind: "summary" }>["groups"];
export const groupsOf = (result: Result | null): Groups =>
  result?.kind === "summary" ? result.groups : [];

export const amountOf = (figure: Figure | Comparison | undefined): Decimal | null =>
  figure && "value" in figure && figure.value !== null ? toDecimal(figure.value) : null;
/** One total of everything that a condition leaves. */
export function totalOf(
  desk: Desk,
  measure: FocusMeasure,
  where: object[],
): { figure: Figure; result: Result } | null {
  const result = desk.run(summary([], [measure], { where }));
  const figure = groupsOf(result)[0]?.figures.m1;
  return result && figure && "value" in figure ? { figure, result } : null;
}

export const figureOf = ({
  value,
  reason,
  unit,
  used,
  rounded,
  byCurrency,
}: Figure): DatasetFigure => ({
  value,
  unit,
  ...(reason && { reason }),
  ...(used !== undefined && { used }),
  ...(rounded && { rounded }),
  ...(byCurrency && { byCurrency: byCurrency.map((part) => ({ ...part })) }),
});

/** A line of a division in words. Records without a value are a line of their own. */
export function labelOf(field: FieldProfile, value: string | boolean | null): Phrase {
  const name = isolated(field.name);
  if (value === null) return { en: `no ${name}`, ar: `من غير ${name}` };
  const isYes = value === true || value === "true";
  return field.type === "boolean"
    ? { en: `${name}: ${isYes ? "yes" : "no"}`, ar: `${name}: ${isYes ? "أيوه" : "لأ"}` }
    : { en: isolated(String(value)), ar: isolated(String(value)) };
}

/** The records of one line of a division. */
export const isLine = (field: string, value: string | boolean | null): object =>
  value === null ? { field, op: "is_missing" } : { field, op: "equals", value };

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const absolute = (value: Decimal): Decimal =>
  value.units < 0n ? { units: -value.units, scale: value.scale } : value;
export const signed = (text: string) =>
  // In Arabic a mark for the direction stands before the minus.
  /^\u200e?-/.test(text) ? text.replace("-", "−") : `+${text}`;

const plural = (count: number, one: string, many: string) =>
  count === 1 ? `1 ${one}` : `${WORDS.en.amount(String(count), null)} ${many}`;
export const countWords = (count: number): Phrase => ({
  en: plural(count, "record", "records"),
  ar: `${WORDS.ar.amount(String(count), null)} ${count === 1 ? "سجل" : "سجلات"}`,
});

interface FactsInput {
  measure: FocusMeasure;
  title?: Phrase;
  result: Result | null;
  period: Span | null;
  periodName: Phrase;
  dateField: string | null;
  isComplete: boolean;
  comparedName?: Phrase | null;
  filters?: Phrase[];
  calculation: Phrase;
}
/** Where a number comes from: the version, the period, what was left out, and how it was calculated. */
export function factsOf(desk: Desk, input: FactsInput): Facts {
  const { measure, title, result, period, filters = [], comparedName = null, ...rest } = input;
  const evidence = result?.evidence;
  const { considered = desk.profile.rowCount, used = 0 } = evidence?.rows ?? {};
  const undecided = evidence?.filters.reduce((sum, one) => sum + one.undecided, 0) ?? 0;
  const outside =
    (evidence?.rows.excluded.byFilters ?? 0) +
    (evidence?.rows.excluded.outsidePeriods ?? 0) -
    undecided;
  const missing = (evidence?.warnings ?? []).filter(
    ({ code, field }) =>
      (code === "missing_values" || code === "conflicting_values") && field === measure.field,
  );
  const excluded: Phrase[] = [
    ...(outside > 0 && period
      ? [
          {
            en: `${countWords(outside).en} outside the period${filters.length > 0 ? " or the conditions" : ""}`,
            ar: `${countWords(outside).ar} برّه الفترة${filters.length > 0 ? " أو الشروط" : ""}`,
          },
        ]
      : []),
    ...(undecided > 0
      ? [
          {
            en: `${countWords(undecided).en} without a usable value to decide by`,
            ar: `${countWords(undecided).ar} من غير قيمة نقدر نحكم بيها`,
          },
        ]
      : []),
    ...missing.map(({ field = "", count = 0 }) => ({
      en: `${countWords(count).en} without a usable value in ${isolated(field)}`,
      ar: `${countWords(count).ar} من غير قيمة في ${isolated(field)}`,
    })),
  ];
  return {
    ...rest,
    version: desk.version,
    measure: title ?? nameOf(measure, desk.profile),
    unit: unitOf(desk.profile, measure),
    period: period && { from: period.from, to: period.to },
    comparedName,
    filters,
    records: { used, considered },
    excluded,
  };
}

export const fieldNamed = (desk: Desk, name: string) => fieldOf(desk.profile, name);
export const ALL_RECORDS: Phrase = { en: "All records", ar: "كل السجلات" };
