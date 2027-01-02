import { openExchange, type Turn } from "./evidence.js";
import type { Measure } from "./plan.js";
import type { DatasetProfile } from "./profile.js";
import { even as flat, whole } from "./readings.js";

/*
 * "What part of it all is each of them?" A model likes to answer with the amount once more, under the name "percentage", or with the amount divided
 * by itself. Both look like an answer and are none. The code knows which calculation was meant, because there is only one, and it says so in the plan
 * itself: nothing is worked out here, and no number is looked at.
 */

/** As a plan from a model has them: a field that is missing is refused later. */
interface Draft {
  as: string;
  op: Measure["op"];
  field?: string | undefined;
  of?: Part | undefined;
  per?: Part | undefined;
  beyond?: readonly string[] | undefined;
}
interface Part {
  op: "count" | "sum";
  field?: string | undefined;
}
interface Condition {
  field: string;
  op: string;
}
interface Division {
  field: string;
  bucket?: string | undefined;
}

/** A percentage that somebody asks for, and not "over 20%", which is a limit. */
const PERCENT = whole(
  "(?:what|which) (?:percent|%)|percentages?|(?<!\\d ?)percent|pct|proportions?|fraction|(?:what|whats|what s|its|their|each|every|the|s|as|a|their own|and|by) shares?|shares? of|contribut\\p{L}*|و?(?:ب|ال)?نسب(?:ه|ت|تها|ته|تهم|ها)?(?: مئويه)?|(?<!\\d ?)(?:في|ف) ?ال(?:ميه|مئه|مايه)|(?<!\\d ?)بالميه|nesb[ae]?t?\\p{L}*|(?<!\\d ?)f(?:e|i)l ?(?:meya|mia|miyya|me2a)",
);
const SIGN = /(?<!\d\s?)%/u;
/** Everything together, or each part of it. */
const WHOLE = whole(
  "total|totals|overall|all|whole|everything|entire|altogether|represent\\p{L}*|mak(?:e|es|ing) up|account\\p{L}* for|contribut\\p{L}*|each|every|و?(?:ال|ل|لل|ب)?(?:اجمالي|اجمالى|مجموع|كل|كله|كلهم|كلها)|(?:ب|ت|ي|بي|بت)?(?:مثل|شكل)\\p{L}*|egmal[iy]|magmoo?3|kol\\p{L}*",
);
/** A change is a percentage too, and of something else. */
const CHANGE = whole(
  "chang\\p{L}*|(?:in|de)creas\\p{L}*|gr(?:ow\\p{L}*|ew)|r(?:ise|ises|ising|isen|ose)|dropp?\\p{L}*|f[ae]ll\\p{L}*|declin\\p{L}*|compar\\p{L}*|versus|vs|difference|\\p{L}{0,3}تغ[يى]{1,2}ر\\p{L}*|\\p{L}{0,3}(?:زاد|زياد|ارتفع|انخفض)\\p{L}*|\\p{L}{0,3}قارن\\p{L}*|(?:ال)?(?:مقارنه|فرق|نمو)",
);

/** Whether the person asks what part of everything something is. `profile` is for the names of columns, which are not their own words. */
export function asksForShare(turns: readonly Turn[], { fields }: DatasetProfile): boolean {
  const texts = openExchange(turns).filter(({ from }) => from === "person");
  return texts.some(({ text }) => {
    const names = fields
      .map(({ name }) => name)
      .toSorted((one, other) => other.length - one.length);
    // A column of percentages is what it says, and is asked for by its name.
    const isColumn = fields.some(
      ({ name, type }) => type === "percent" && flat(text).includes(flat(name)),
    );
    const own = flat(names.reduce((rest, name) => rest.replaceAll(name, " "), text));
    return (
      !isColumn && (PERCENT.test(own) || SIGN.test(own)) && WHOLE.test(own) && !CHANGE.test(own)
    );
  });
}

const CLAIMS_PERCENT =
  /(?:^|_)(?:percent\w*|pct|share\w*|proportion\w*|fraction|ratio|nesba\w*)(?:_|$)/;
const NARROWS = new Set([
  "equals",
  "in",
  "contains",
  "between",
  "less_than",
  "at_most",
  "more_than",
  "at_least",
]);

const isPart = ({ op }: Draft) => op === "count" || op === "sum";
const sameAs = (one: Draft, other: Draft) => {
  const { as: a, ...first } = one;
  const { as: b, ...second } = other;
  void [a, b];
  return (
    JSON.stringify(Object.entries(first).toSorted()) ===
    JSON.stringify(Object.entries(second).toSorted())
  );
};
const shareOf = (as: string, of: Part): Draft => ({
  as,
  op: "share",
  of: { op: of.op, ...(of.field !== undefined && { field: of.field }) },
});

const isWhole = (part: Part | undefined): part is Part =>
  part !== undefined && (part.op === "count" || part.field !== undefined);
const isSamePart = (one: Part, other: Part) => one.op === other.op && one.field === other.field;

/**
 * A result with everything in its place. Models put the amount of a share under "per", or name its field beside it, or leave it out where the plan has one
 * amount only. Where all that they say comes to the same amount, that is what they mean. Where it does not, nobody guesses. Null then.
 */
function inPlace(draft: Draft, others: readonly Draft[]): Draft | null {
  const { as, op, field, of, per, beyond } = draft;
  if (op === "ratio") {
    // The one field beside two parts is one of them.
    const isNamed = [of?.field, per?.field].includes(field);
    return field === undefined || isNamed
      ? { as, op, ...(of && { of }), ...(per && { per }) }
      : null;
  }
  if (op !== "share") {
    if (!of && !per && !beyond) return draft;
    const own = field ?? (isWhole(of) ? of.field : undefined);
    const isOne = [of, per].every((part) => part?.field === undefined || part.field === own);
    return isOne ? { as, op, ...(own !== undefined && { field: own }) } : null;
  }
  const said = [of, per].filter(isWhole);
  if (field !== undefined) said.push({ op: of?.op === "count" ? "count" : "sum", field });
  // "A sum" without its field is the sum beside it, and not the count.
  const kinds = [of, per].flatMap((part) =>
    part?.op === "sum" && part.field === undefined ? [part.op] : [],
  );
  const beside = others
    .filter((one) => one !== draft && isPart(one) && (kinds.length === 0 || one.op === "sum"))
    .map((one) => ({ op: one.op, field: one.field }) as Part)
    .filter(isWhole)
    .filter((one, index, all) => all.findIndex((other) => isSamePart(one, other)) === index);
  // What it says itself counts. A divisor alone can also be the other half of something else, so it has to agree with the amount beside it.
  const meant = of && isWhole(of) ? said : [...said, ...(beside.length === 1 ? beside : [])];
  const [first, ...more] = meant;
  if (!first || more.some((one) => !isSamePart(one, first))) return null;
  return { ...shareOf(as, first), ...(beyond && { beyond }) };
}

export interface Shared {
  measures: Draft[];
  /** What a result is called now, for the order of the lines. */
  renamed: ReadonlyMap<string, string>;
  /** A part is asked for, and nothing says of what: no division, and no condition or several that could say which part is meant. */
  isUnclear: boolean;
  /** A result names several amounts, or none, and nothing tells which one is meant. */
  isOpen: boolean;
}

/** The same results with every part of a whole as what it is. */
export function withShares(
  given: readonly Draft[],
  where: readonly Condition[],
  groupBy: readonly Division[],
  isAsked: boolean,
  { fields }: DatasetProfile,
  isCompared = false,
): Shared {
  const typeOf = (name: string | undefined) => fields.find((field) => field.name === name)?.type;
  const placedIn = given.map((one) => inPlace(one, given));
  const isOpen = placedIn.some((one) => one === null);
  const drafts = placedIn.map((one, index) => one ?? (given[index] as Draft));
  const beyond = beyondOf(where, groupBy, (name) => typeOf(name) === "date");
  const canBeShare = groupBy.length > 0 || beyond !== null;
  const renamed = new Map<string, string>();
  const measures: Draft[] = [];
  const has = (one: Draft) => measures.find((other) => sameAs(one, other));
  const add = (one: Draft, was = one.as) => {
    const known = has(one);
    if (known) renamed.set(was, known.as);
    else {
      measures.push(one);
      if (was !== one.as) renamed.set(was, one.as);
    }
  };
  const isNamed = (name: string) =>
    drafts.some(({ as }) => as === name) || measures.some(({ as }) => as === name);
  const free = (wish: string) => {
    let name = wish;
    for (let next = 2; isNamed(name); next++) name = `${wish}_${next}`;
    return name;
  };
  const hasPercent = drafts.some(({ op, field }) => op === "share" || typeOf(field) === "percent");

  for (const draft of drafts) {
    const { as, op, of, per } = draft;
    // An amount divided by itself is one, always. Only its part of everything can be meant.
    if (op === "ratio" && of && per && of.op === per.op && of.field === per.field) {
      // Between two periods, the change in percent stands beside every amount already.
      if (!isCompared || isAsked) add(shareOf(as, of));
      else renamed.set(as, drafts.find((one) => one !== draft && isPart(one))?.as ?? as);
      continue;
    }
    const claims = CLAIMS_PERCENT.test(as) && isPart(draft) && typeOf(draft.field) !== "percent";
    if (claims && isAsked && canBeShare && !hasPercent) {
      const part = { op: draft.op, field: draft.field } as Part;
      // The amount itself belongs beside it, if it is not there.
      const own = { ...draft, as: free("total") };
      if (!drafts.some((other) => other !== draft && sameAs(own, other))) add(own);
      add(shareOf(as, part));
      continue;
    }
    // The name of a result decides nothing, and one that says something else than the result is no name for it.
    add(claims ? { ...draft, as: free(draft.op === "count" ? "records" : "total") } : draft, as);
  }
  const first = measures.find(isPart);
  const isMissing =
    isAsked && !hasPercent && !measures.some(({ op }) => op === "share" || op === "ratio");
  if (isMissing && first && canBeShare && !groupBy.some(({ bucket }) => bucket)) {
    add(shareOf(free("share"), { op: first.op as Part["op"], field: first.field }));
  }
  const known = new Set(where.map(({ field }) => field));
  const placed = measures.map((one) => {
    if (one.op !== "share") return one;
    const own = one.beyond?.filter((name) => known.has(name)) ?? [];
    const rest: Draft = { ...one };
    delete rest.beyond;
    const fitting = own.length > 0 ? [...new Set(own)] : (beyond ?? []);
    return fitting.length > 0 ? { ...rest, beyond: fitting } : rest;
  });
  return {
    measures: placed,
    renamed,
    isOpen,
    isUnclear:
      groupBy.length === 0 && placed.some((one) => one.op === "share" && !one.beyond?.length),
  };
}

/**
 * Which conditions say what part is meant, and not of what. "Home and Food, and their part of everything": those two lines, of all. Without a division
 * it is the one condition that is no time, or else the time itself. Null if that is not clear.
 */
function beyondOf(
  where: readonly Condition[],
  groupBy: readonly Division[],
  isDate: (name: string) => boolean,
): string[] | null {
  const narrowing = where.filter(({ op }) => NARROWS.has(op));
  const fieldsOf = (some: readonly Condition[]) => [...new Set(some.map(({ field }) => field))];
  if (groupBy.length > 0)
    return fieldsOf(
      narrowing.filter(
        ({ field }) => !isDate(field) && groupBy.some((division) => division.field === field),
      ),
    );
  const others = fieldsOf(narrowing.filter(({ field }) => !isDate(field)));
  const days = fieldsOf(narrowing.filter(({ field }) => isDate(field)));
  const [only, ...more] = others.length > 0 ? others : days;
  return only !== undefined && more.length === 0 ? [only] : null;
}
