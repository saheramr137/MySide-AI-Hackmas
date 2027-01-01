import { createHash } from "node:crypto";
import { DatasetError } from "./dataset.js";
import { displaysFor, type Display } from "./display.js";
import { examine, type Access } from "./engine.js";
import { isNameable, phrase, type Phrase, type Subject } from "./phrasing.js";
import { PlanSchema, type Plan } from "./plan.js";
import type { DatasetProfile, DateBucket, FieldProfile } from "./profile.js";
import type { Ambiguity, Interpretation } from "./read.js";
import type { Comparison, Figure, Result } from "./result.js";

/*
 * What is worth asking about a table that nobody has prepared, and a first look at it. No model takes part. It follows
 * from what the columns can do for this person, never from what their names seem to mean, and the engine has
 * answered everything before it is offered.
 */

/** Everything in it is for this person only. `result` holds real values, so it never goes to a model. */
export interface Insight {
  /** The same for the same plan on the same version. A browser needs to send nothing else. */
  id: string;
  question: Phrase;
  title: Phrase;
  plan: Plan;
  result: Result;
  displays: readonly [Display, ...Display[]];
}

export interface Discovery {
  questions: readonly Insight[];
  /** Null if nothing can be said safely. The same insight has the same ID in both lists. */
  overview: readonly Insight[] | null;
  /** Columns that are left out until somebody confirms how they are read. Only those that this person can read. */
  toConfirm: readonly { field: string; kind: Ambiguity["kind"]; options: readonly string[] }[];
}

const LIMITS = { questions: 6, cards: 6, records: 3, categories: 12, columns: 5, top: 10 } as const;

type Candidate = { subject: Subject; plan: object; isForOverview?: boolean };

export const discover = (access: Access): Discovery => discoverWithProfile(access).discovery;

/**
 * The same with the profile that it follows from, so that the table is read once for both. It makes the profile itself: one
 * that is handed over could be of another person.
 */
export function discoverWithProfile(access: Access): {
  profile: DatasetProfile;
  discovery: Discovery;
} {
  const { profile, run } = examine(access);
  if (profile.rowCount < LIMITS.records) {
    return { profile, discovery: { questions: [], overview: null, toConfirm: [] } };
  }
  const insights = candidates(profile, (name) => confirmedFor(access, name)).flatMap(
    ({ subject, plan: draft, isForOverview = false }) => {
      const plan = PlanSchema.parse({ dataset: profile.dataset, ...draft });
      const result = answerOf(run, plan);
      if (!result) return [];
      const insight: Insight = {
        id: createHash("sha256").update(JSON.stringify(plan)).digest("hex").slice(0, 16),
        ...phrase(subject),
        plan,
        result,
        displays: displaysFor(plan, result),
      };
      return [{ insight, subject, isForOverview }];
    },
  );
  const isCount = ({ about, by, every }: Subject) => about === "records" && !by && !every;
  const cards = insights.filter(
    ({ isForOverview, subject, insight }) =>
      isForOverview &&
      // Days with gaps, or without a date, are no picture of how something went.
      (!subject.every || insight.displays[0] === "line"),
  );
  const discovery: Discovery = {
    questions: insights
      .filter(({ subject }) => !isCount(subject))
      .slice(0, LIMITS.questions)
      .map(({ insight }) => insight),
    // The number of records alone is no overview.
    overview: cards.some(({ subject }) => !isCount(subject))
      ? [
          ...cards.filter(({ insight }) => insight.displays[0] === "kpi"),
          ...cards.filter(({ insight }) => insight.displays[0] !== "kpi"),
        ]
          .slice(0, LIMITS.cards)
          .map(({ insight }) => insight)
      : null,
    toConfirm: profile.fields.flatMap(({ name, ambiguities }) =>
      ambiguities.filter(isOpen).map(({ kind, options }) => ({ field: name, kind, options })),
    ),
  };
  return { profile, discovery };
}

/** What the person has said about a column, if anything. */
const confirmedFor = ({ dataset: { interpretations = {} } }: Access, name: string) =>
  Object.hasOwn(interpretations, name) ? interpretations[name] : undefined;

/** What plain numbers can be. In this order in every question about them. */
export const NUMBER_USES = ["quantity", "number", "text"] as const;

/**
 * Whether only the person can say what the numbers of a column are for. Three hours and two hours are five, but the grades 3 and 2 are
 * not, and the values look the same. Until somebody says it, the column can be asked about, but no total of it is offered.
 */
export const needsUse = (access: Access, { name, type, totalsOnly }: FieldProfile) =>
  type === "number" && !totalsOnly && !confirmedFor(access, name);

/** Also what the engine assumes with a warning: a wrong decimal mark makes a total a thousand times too high. */
const isOpen = ({ kind }: Ambiguity) => kind !== "time_of_day";

/** Null if the answer would say nothing, for example because every total is withheld. */
export function answerOf(run: (plan: unknown) => Result, plan: Plan): Result | null {
  let result;
  try {
    result = run(plan);
  } catch (error) {
    if (error instanceof DatasetError) return null;
    throw error;
  }
  if (result.kind === "records") return result.total > 0 ? result : null;
  const isKnown = (figure: Figure | Comparison): boolean =>
    "current" in figure
      ? isKnown(figure.current) || isKnown(figure.previous)
      : figure.value !== null || figure.byCurrency !== undefined;
  const known = result.groups.filter(({ figures }) => Object.values(figures).some(isKnown));
  const isDivided = plan.kind === "summary" && plan.groupBy.length > 0;
  return known.length >= (isDivided ? 2 : 1) ? result : null;
}

/** The most telling first. Each is something that `checkPlan` allows, and what it refuses anyway is dropped. */
function candidates(
  { rowCount, fields }: DatasetProfile,
  confirmed: (name: string) => Interpretation | undefined,
): Candidate[] {
  const named = fields.filter(({ name }) => isNameable(name));
  const readable = named.filter(
    ({ totalsOnly, ambiguities, present = 0 }) =>
      !totalsOnly && present * 2 >= rowCount && !ambiguities.some(isOpen),
  );
  const measures = (field: FieldProfile, op: "sum" | "avg" | "min") =>
    field.can.measure.includes(op);

  // Only money says by its unit that it can be added. Whether 3 rooms and 2 rooms are 5 is for the person to say.
  // The price of one piece is money too, but a total of prices is nothing.
  const money = readable.filter(
    (field) => field.type === "money" && measures(field, "sum") && !field.unadded && !field.level,
  );
  const quantities = readable.filter((field) => {
    const said = confirmed(field.name);
    return (
      measures(field, "sum") &&
      said?.type === "number" &&
      said.adds &&
      !field.unadded &&
      !field.level
    );
  });
  /** What the overview is about: an amount that can be compared from group to group. */
  const main = money.find(({ currencies = [] }) => currencies.length === 1) ?? quantities[0];
  // Other numbers can be ratings, codes or places on a map, so that an average waits for somebody to confirm them.
  const numbers = readable.filter(
    (field) =>
      field.type === "number" &&
      measures(field, "avg") &&
      confirmed(field.name) &&
      !quantities.includes(field),
  );
  const ordered = readable.filter(
    (field) => (field.type === "number" || field.type === "percent") && measures(field, "min"),
  );
  // Nothing is said about how a column with totals only was read, so it has to be confirmed too.
  const totals = named.filter(
    (field) => field.totalsOnly && confirmed(field.name) && measures(field, "avg"),
  );
  const categories = readable.filter(
    ({ type, can, values = [] }) =>
      can.group &&
      (type === "boolean" ||
        (type === "category" && values.length >= 2 && values.length <= LIMITS.categories)),
  );
  const date = readable.find(({ type, can, range }) => type === "date" && can.group && range);
  const every = date?.range && { field: date.name, bucket: bucketFor(date.range) };
  /**
   * A table with one line for each thing in every month holds what came in, or how much there was. A sum within one of these periods
   * and an average are right for both. A sum of all of them is right only for the first, and nobody has said yet which it is.
   */
  const isEither = (field: FieldProfile) => field.repeats !== undefined;
  const everyFor = ({ repeats }: FieldProfile) =>
    repeats?.date && repeats.every ? { field: repeats.date, bucket: repeats.every } : every;
  const incomplete = named
    .filter(({ present = 0, missing = 0 }) => present > 0 && missing > 0)
    .sort((one, other) => (other.missing ?? 0) - (one.missing ?? 0))[0];

  const sum = (field: string) => ({ as: "total", op: "sum", field });
  const average = (field: string) => ({ as: "average", op: "avg", field });
  const count = { as: "records", op: "count" };
  const summary = (measure: object | object[], groupBy: object[] = [], more: object = {}) => ({
    kind: "summary",
    measures: [measure].flat(),
    groupBy,
    ...more,
  });
  const highestFirst = (measure: string) => ({ sort: [{ measure, direction: "desc" }] });
  /** Every period, so that a line has no hidden end. */
  const whole = { limit: 200 };

  const found: Candidate[] = [];
  const add = (subject: Subject, plan: object, isForOverview = false) =>
    found.push({ subject, plan, isForOverview });

  const [category, second] = categories;
  for (const field of new Set([main, quantities.find((one) => one !== main)])) {
    if (!category || !field) continue;
    if (isEither(field)) {
      add(
        { about: "average", field: field.name, by: category.name },
        summary(average(field.name), [{ field: category.name }], highestFirst("average")),
        true,
      );
      continue;
    }
    add(
      { about: "total", field: field.name, by: category.name },
      summary(sum(field.name), [{ field: category.name }], highestFirst("total")),
      true,
    );
  }
  if (every) {
    const [subject, measure] = main
      ? [{ about: "total" as const, field: main.name }, sum(main.name)]
      : [{ about: "records" as const }, count];
    const period = (main && everyFor(main)) ?? every;
    add({ ...subject, every: period }, summary(measure, [period], whole), true);
  }
  for (const field of [...money.slice(0, 2), ...quantities.slice(0, 2)]) {
    const { name } = field;
    if (isEither(field)) add({ about: "average", field: name }, summary(average(name)), true);
    else add({ about: "total", field: name }, summary(sum(name)), true);
  }
  for (const { name, totalsOnly } of totals.slice(0, 1)) {
    const by = totalsOnly?.by;
    if (by && isNameable(by)) {
      add({ about: "average", field: name, by }, summary(average(name), [{ field: by }]), true);
    } else {
      add({ about: "average", field: name }, summary(average(name)), true);
    }
  }
  for (const { name } of numbers.slice(0, 1)) {
    if (category) {
      add(
        { about: "average", field: name, by: category.name },
        summary(average(name), [{ field: category.name }], highestFirst("average")),
        !main,
      );
    }
    add({ about: "average", field: name }, summary(average(name)), true);
  }
  for (const { name } of [category, second].filter((one) => one !== undefined)) {
    add(
      { about: "records", by: name },
      summary(count, [{ field: name }], highestFirst("records")),
      !main || name !== category?.name,
    );
  }
  for (const { name } of ordered.slice(0, 1)) {
    const ends = (["min", "max"] as const).map((op) => ({
      as: op === "min" ? "lowest" : "highest",
      op,
      field: name,
    }));
    add({ about: "range", field: name }, summary(ends));
  }
  if (main) {
    const { name } = main;
    const others = fields.filter((field) => field.can.list && field.name !== name);
    add(
      { about: "top", field: name },
      {
        kind: "records",
        select: [name, ...others.map((field) => field.name)].slice(0, LIMITS.columns),
        sort: [{ field: name, direction: "desc" }],
        limit: LIMITS.top,
      },
    );
  }
  if (incomplete) {
    const { name } = incomplete;
    add(
      { about: "missing", field: name },
      summary(count, [], { where: [{ field: name, op: "is_missing" }] }),
    );
  }
  // Somebody who may use nothing but totals is not told of how many records they are.
  if (fields.some(({ totalsOnly }) => !totalsOnly)) add({ about: "records" }, summary(count), true);
  return found;
}

/** So that there are some points, but not hundreds. */
function bucketFor({ from, to }: { from: string; to: string }): DateBucket {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  return days <= 62 ? "day" : days <= 3 * 366 ? "month" : days <= 10 * 366 ? "quarter" : "year";
}
