import { openExchange, type Turn } from "./evidence.js";
import { isWordFor, placeOf, spoken, type Grounds } from "./grounding.js";
import type { Plan } from "./plan.js";
import type { FieldProfile } from "./profile.js";
import { flat, isMonthName, whole, wordsIn } from "./readings.js";
import { isPeriod } from "./said.js";
import { ranksSomething } from "./thresholds.js";

/*
 * Whether the person said by what an answer is to be divided. A wrong division looks right, because all of its numbers are, so the model has to
 * give its reason: the person's own words, and what the column is called in their language. This compares the two, letter by letter, and knows no
 * word of any trade. Words that were misheard or run together still find their column if they are close to its name, and no other.
 */

/** What the model says about one division, in the order of `groupBy`. */
export interface Reason {
  /** The person's own words for it. Empty if they said none. */
  said?: string | undefined;
  /** What people call the column, in the language of the person and in English. */
  names?: readonly string[] | undefined;
  /** Other columns that the words could mean. Only for the order of what is offered. */
  orElse?: readonly string[] | undefined;
}

/** Words around a division that do not say by what. */
const AROUND = new Set(
  (
    "by each every per for the of a an and or to in on at all from with across over between which what different " +
    "حسب بحسب كل لكل في من علي عن و او كام ايه انهي اي بتاع بتاعه بتاعت اللي دي ده دول هم " +
    "7asab hasab 7asb kol kul le lkol likol fe fi men 3ala w we eh anhy el al"
  ).split(" "),
);
/** "Split it by", "وقسمهم حسب". Not "قسم", which is also a department, and not "divided by", which can be one amount by another. */
const DIVIDES = whole(
  [
    "(?:split|break|broken|breaking|segment(?:ed)?)(?: [^ .!?,]+){0,3}? (?:by|per|for each|for every)",
    "(?:divide|group(?:ed|ing)?)(?: (?:it|them|this|that|these|those|all|everything|(?:the )?results?))? (?:by|per)",
    "و?(?:(?:ا|ت|ي|ن|م|مت|يت|بيت|هت)(?:قسم|قسيم|وزع|وزيع)\\p{L}*|(?:قسم|وزع|صنف)(?:هم|ها|لي|يهم|يها|وهم|وها)\\p{L}*)(?: [^ .!?؟،]+){0,3}? (?:حسب|بحسب|لكل|علي)",
    "(?:we?)?(?:2|a|q|t)*s+[ei]m(?:hom|ha|li)\\p{L}*(?: [^ .!?,]+){0,3}? (?:7asab|hasab|le ?kol|3ala)",
  ].join("|"),
);
/** Any word with which somebody could ask for a division, also where it asks for none: "by the end of November". */
const MAY_DIVIDE = whole(
  "by|per|each|every|which|split\\p{L}*|break\\p{L}*|broken|divid\\p{L}*|group\\p{L}*|segment\\p{L}*|و?(?:حسب|بحسب|لكل|كل|انهي|اي)|\\p{L}{0,4}(?:قسم|قسيم|وزع|وزيع|صنف)\\p{L}*|7asab|hasab|le ?kol|likol|kol|anhy",
);
/** Who, where and when ask for a division without naming it. "Which" does not say of what. */
const ASKS = whole("who|whom|whose|where|when|مين|لمين|فين|منين|امتي|meen|feen|menein|emta");
/** "What did I spend most on?" asks which one of something, and has no word for what. That is no name that nobody knows. */
const THINGS = whole(
  "things?|items?|stuff|areas?|kinds?|types?|sorts?|what|(?:ال)?(?:حاجه|حاجات|شي|شيء|اشياء|نوع|انواع|بند|بنود|مجال|مجالات)|7aga|7agat|band",
);
/** "By type", "لكل نوع": there the word is meant as the name of something. */
const BY_IT = whole("(?:by|per|each|every|حسب|بحسب|لكل|كل|le ?kol|7asab) (?:\\p{L}+)");
const IN_TIME = whole(
  "(?:dai|week|month|quarter|year)ly|annual(?:ly)?|over time|trends?|timeline|quarters?|(?:ال)?ربع|(?:مع|بمرور|علي مدار) (?:ال)?(?:وقت|زمن)|(?:ال)?تطور|(?:ال)?(?:يومي|اسبوعي|شهري|سنوي)(?:ه|ا)?|ma3 el wa2t|shahry(?:an)?|yawmy(?:an)?",
);

const contentOf = (text: string) => wordsIn(flat(text)).filter((word) => !AROUND.has(word));
const saysTime = (text: string) =>
  IN_TIME.test(flat(text)) ||
  wordsIn(flat(text)).some((word) => {
    const bare = word.replace(/^(?:[وفبلك]?ال|لل|[وفب](?=\p{L}{3})|el)/u, "");
    return isPeriod(word) || isPeriod(bare) || isMonthName(word) || isMonthName(bare);
  });

/** All of the name among the words, or all of the words in the name. */
const ALL = 2;
const PART = 1;
function agreement(words: readonly string[], name: readonly string[]): 0 | 1 | 2 {
  if (words.length === 0 || name.length === 0) return 0;
  // "Order type" is "OrderType" as well.
  if (placeOf(name, words) !== -1 || joined(words) === joined(name)) return ALL;
  return words.every((word) => name.some((one) => isWordFor(one, word))) ? PART : 0;
}

/** Without what people write in two ways, and without spaces, which speech and haste put anywhere. */
const joined = (words: readonly string[]) =>
  words
    .map((word) => word.replace(/^(?:[وفبلك]?ال|لل)(?=\p{L}{2})/u, ""))
    .join("")
    .replace(/[ىئ]/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ء/g, "");

/** The fewest letters to change, add or leave out until the name stands somewhere in the text. */
function lettersApart(name: string, text: string): number {
  // The name may begin anywhere in the text, and end anywhere.
  let row = Array.from({ length: text.length + 1 }, () => 0);
  for (const [index, letter] of [...name].entries()) {
    const next = [index + 1];
    for (let place = 1; place <= text.length; place++) {
      const same = (row[place - 1] ?? 0) + (text[place - 1] === letter ? 0 : 1);
      next.push(Math.min(same, (row[place] ?? 0) + 1, (next[place - 1] ?? 0) + 1));
    }
    row = next;
  }
  return Math.min(...row);
}
/** One letter for a name of five, two for one of nine. In shorter ones a single letter makes another word. */
const isClose = (words: readonly string[], name: readonly string[]) => {
  const [text, wanted] = [joined(words), joined(name)];
  const allowed = wanted.length >= 9 ? 2 : wanted.length >= 5 ? 1 : 0;
  return allowed > 0 && lettersApart(wanted, text) <= allowed;
};

/** How much of a name would have to change, from 0 to 1. */
function distance(words: readonly string[], name: readonly string[]): number {
  if (agreement(words, name) > 0) return 0;
  const [text, wanted] = [joined(words), joined(name)];
  return wanted.length < 3 ? 1 : lettersApart(wanted, text) / wanted.length;
}

/**
 * "How many passengers": the word is what is added up. Divided by that same amount, there would be a line for each size of it, which nobody means. The
 * first day by month is one for each month, and records can be counted by an amount.
 */
export const isOwnAmount = (
  measures: readonly { op: string; field?: string | undefined }[],
  { field, bucket }: { field: string; bucket?: string | undefined },
) =>
  bucket === undefined &&
  measures.length > 0 &&
  measures.every((one) => one.op !== "count" && one.op !== "ratio" && one.field === field);
/** Whether the person may have asked for a division. Then one that makes no sense is not left out in silence, because they may have meant another. */
export const mayDivide = (turns: readonly Turn[]) =>
  openExchange(turns).some(
    ({ from, text }) =>
      from === "person" &&
      ([MAY_DIVIDE, DIVIDES, ASKS].some((words) => words.test(flat(text))) || ranksSomething(text)),
  );

export interface UnsaidDivision {
  /** Null if the person asks for a division, and the plan has none. */
  field: string | null;
  /** Their words for it, if they have said something that could be one. */
  said: string | null;
  /** The columns to offer, the likeliest first. */
  fields: readonly string[];
  /** Whether a machine wrote down what it heard, so that telling the model that it is wrong helps nobody. */
  isHeard: boolean;
  /** Whether it is what the plan adds up, so that the model has to look for another one. */
  isOwnAmount?: boolean;
}
/** A division by words that are only close to the name of a column. The person is told how they were understood. */
export interface UnderstoodDivision {
  said: string;
  field: string;
}

const isDivider = (field: FieldProfile) => field.can.group && !field.totalsOnly;

/**
 * The first division that nobody has stated, and those that were understood although their words are not quite right. `reasons` are in the order
 * of the plan's `groupBy`.
 */
export function checkDivisions(
  plan: Plan,
  reasons: readonly Reason[],
  { profile, turns, previousPlan, personal = [] }: Grounds,
): { unsaid: UnsaidDivision | null; understood: UnderstoodDivision[] } {
  const nothing = { unsaid: null, understood: [] };
  if (plan.kind !== "summary") return nothing;
  const exchange = openExchange(turns);
  const own = exchange.filter(({ from }) => from === "person");
  const texts = own.map(({ text }) => text);
  const isHeard = own.some(({ heard }) => heard !== undefined);
  const asksToDivide = texts.some((text) => DIVIDES.test(flat(text)));
  const dividers = profile.fields.filter(isDivider);

  if (plan.groupBy.length === 0) {
    // "Divide the cost by the hours" is no division of the records.
    if (!asksToDivide || plan.measures.some(({ op }) => op === "ratio")) return nothing;
    const unsaid = { ...{ field: null, said: null, isHeard }, fields: offered([]) };
    return { unsaid, understood: [] };
  }

  const before = previousPlan?.kind === "summary" ? previousPlan.groupBy : [];
  /** What they answered when they were asked. */
  const replies = own.filter((turn) => exchange[exchange.indexOf(turn) - 1]?.from === "you");
  const unsure = new Set(own.flatMap(({ heard }) => heard?.unsure ?? []).flatMap(wordsOf));
  const understood: UnderstoodDivision[] = [];

  for (const [index, { field: name, bucket }] of plan.groupBy.entries()) {
    const field = profile.fields.find((one) => one.name === name);
    if (!field) continue;
    const reason = reasons[index] ?? {};
    if (isOwnAmount(plan.measures, { field: name, bucket })) {
      const fields = offered(reason.orElse ?? []).filter((one) => one !== name);
      const unsaid = { field: name, said: null, fields, isHeard: false, isOwnAmount: true };
      return { unsaid, understood: [] };
    }
    const quote = quotedIn(reason.said, turns);
    const found = supportOf(field, reason, quote);
    if (found === "close" && quote !== null) understood.push({ said: quote, field: name });
    if (found !== null && typeof found === "object")
      understood.push({ said: found.thing, field: name });
    if (found !== null) continue;
    const said = quote !== null && contentOf(quote).length > 0 ? quote : null;
    const fields = offered([...closest(said), ...(reason.orElse ?? []), name]);
    return { unsaid: { field: name, said, fields, isHeard }, understood: [] };
  }
  return { unsaid: null, understood };

  function supportOf(
    field: FieldProfile,
    { names = [] }: Reason,
    quote: string | null,
  ): "said" | "close" | { thing: string } | null {
    const { name } = field;
    const column = spoken(name);
    if (before.some((one) => one.field === name) && !asksToDivide) return "said";
    // They have confirmed that they look at it by this, and say nothing else now.
    const isUsual = personal.some((one) => one.kind === "breakdown" && one.field === name);
    if (isUsual && !asksToDivide && (quote === null || contentOf(quote).length === 0))
      return "said";
    // "Cairo and Giza, side by side". Whether they have said these values is looked at elsewhere.
    const isChosen = plan.where.some(
      (one) => one.field === name && (one.op === "equals" || one.op === "in"),
    );
    if (isChosen) return "said";
    if (replies.some(({ text }) => agreement(contentOf(text), column) === ALL)) return "said";

    const thing = field.type === "category" ? thingIn(quote) : null;
    if (quote === null) {
      // Without a reason only the whole name of the column counts, and for days any word for a length of time.
      const isNamed = texts.some(
        (text) => agreement(contentOf(text), column) === ALL && !isOutdone(field, contentOf(text)),
      );
      return isNamed || (field.type === "date" && texts.some(saysTime)) ? "said" : thing;
    }
    if (field.type === "date" && saysTime(quote)) return "said";
    const words = contentOf(quote);
    if (words.length === 0) return ASKS.test(flat(quote)) ? "said" : null;
    if (words.every((word) => ASKS.test(word))) return "said";
    if (isOutdone(field, words)) return null;
    if (agreement(words, column) > 0) return "said";

    const others = names.map((one) => wordsIn(flat(one)));
    // What the model calls the column is the name of another one.
    const isAnother =
      !others.some((one) => agreement(one, column) === ALL) &&
      dividers.some(
        (one) =>
          one.name !== name && others.some((other) => agreement(other, spoken(one.name)) === ALL),
      );
    if (isAnother) return null;
    if (others.some((one) => agreement(words, one) > 0)) {
      // A word that was hardly heard, and that only the model's word stands for, is no reason.
      return words.some((word) => unsure.has(word)) ? null : "said";
    }
    return [column, ...others].some((one) => isClose(words, one)) ? "close" : thing;
  }

  /**
   * The word for anything at all in a question for the most or the least of it. Then the model says which column holds such things, and the person is told.
   * Never for a word that was spoken: it can be what is left of a name.
   */
  function thingIn(quote: string | null): { thing: string } | null {
    if (isHeard || asksToDivide || !texts.some(ranksSomething)) return null;
    const words = quote === null ? [] : contentOf(quote);
    if (words.some((word) => !THINGS.test(word)) && !texts.some((text) => ASKS.test(flat(text))))
      return null;
    // As they have written it.
    const [thing] = [quote ?? "", ...texts].flatMap((text) =>
      wordsIn(text).filter((word) => THINGS.test(flat(word)) || ASKS.test(flat(word))),
    );
    const isNamed = texts.some((text) => BY_IT.test(flat(text)));
    return thing === undefined || isNamed ? null : { thing };
  }

  /** Whether the words say the name of another column better than that of this one, or just as well. */
  function isOutdone(field: FieldProfile, words: readonly string[]): boolean {
    const chosen = spoken(field.name);
    const mine = agreement(words, chosen);
    const used = plan.kind === "summary" ? plan.groupBy.map((one) => one.field) : [];
    return dividers.some((other) => {
      if (other.name === field.name || used.includes(other.name)) return false;
      const name = spoken(other.name);
      const its = agreement(words, name);
      if (its !== mine) return its === ALL;
      if (its === PART) return true;
      // "Room" is in "room type" as well, and the longer name says more.
      return its === ALL && name.length > chosen.length && agreement(chosen, name) > 0;
    });
  }

  /** Columns whose own names are like the words, the most similar first. Less than what would be taken without asking is enough to be offered. */
  function closest(said: string | null): string[] {
    if (said === null) return [];
    const words = contentOf(said);
    return dividers
      .map(({ name }) => ({ name, apart: distance(words, spoken(name)) }))
      .filter(({ apart }) => apart <= 0.34)
      .toSorted((one, other) => one.apart - other.apart)
      .map(({ name }) => name);
  }

  /** These first, and then what a table is usually divided by: what has few values, before what has many. */
  function offered(first: readonly string[]): string[] {
    const sizeOf = ({ type, values }: FieldProfile) =>
      type === "category" ? (values?.length ?? 0) : type === "boolean" ? 2 : Infinity;
    const usual = dividers
      .filter((field) => sizeOf(field) > 1 && sizeOf(field) < Infinity)
      .toSorted((one, other) => sizeOf(one) - sizeOf(other));
    const known = first.filter((name) => dividers.some((field) => field.name === name));
    return [...new Set([...known, ...usual.map(({ name }) => name)])];
  }
}

const wordsOf = (text: string) => wordsIn(flat(text));
/** The model's quote, if the person has written it. Arabic joins short words to the next one, and "وكل" is quoted as "كل". */
function quotedIn(said: string | undefined, turns: readonly Turn[]): string | null {
  const [first, ...rest] = wordsOf(said ?? "");
  if (said === undefined || first === undefined) return null;
  const isFirst = (word: string) => word === first || /^[وفبلك]$/.test(word.replace(first, ""));
  const isTheirs = turns.some(({ from, text }) => {
    if (from === "you") return false;
    const words = wordsOf(text);
    return words.some(
      (word, place) =>
        word.endsWith(first) &&
        isFirst(word) &&
        rest.every((one, index) => words[place + index + 1] === one),
    );
  });
  return isTheirs ? said.trim() : null;
}
