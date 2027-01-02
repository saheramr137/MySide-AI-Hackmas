import type { Plan } from "./plan.js";
import type { DatasetProfile, FieldProfile } from "./profile.js";
import { canMean, type Ambiguity } from "./read.js";
import {
  agrees,
  flat,
  isReply,
  lastSaid,
  NAME,
  namesCurrency,
  onlyCorrects,
  periodsSaid,
  readerOf,
  whole,
  wordsIn,
} from "./readings.js";
import { numbersIn, plainNumber, wordsOf } from "./said.js";
import { limitsIn, type Statement } from "./thresholds.js";

/*
 * Whether the person said what a plan takes for granted: how to read a column that can be read in two ways, and the numbers in its
 * conditions. The model proposes, and this looks at the person's own words. What the model says, however often, is no reason.
 */

export interface Heard {
  unsure: readonly string[];
}
export interface Turn {
  from: "person" | "you";
  text: string;
  /** Values in this text that the model did not see when it wrote it. They stay hidden from it later too. */
  hidden?: readonly string[] | undefined;
  /** Set if it was spoken: a machine wrote down what it heard, and was not sure of these words. */
  heard?: Heard | undefined;
}
type Filter = Plan["where"][number];

/**
 * What still waits for its answer: the last request, with the questions and replies that led to it. Everything before that
 * has had its answer, and settles nothing any more.
 */
export function openExchange(turns: readonly Turn[]): readonly Turn[] {
  let start = Math.max(0, turns.length - 1);
  while (turns[start - 1]?.from === "you") {
    start--;
    if (turns[start - 1]?.from === "person") start--;
  }
  return turns.slice(start);
}

const lettersOf = (text: string) => wordsIn(flat(text)).join(" ");
const escaped = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");

/**
 * The columns that a text names, and the text without their names. The longest name wins: "Fee total" is not "Fee". A name that
 * could itself be a part of the answer, such as "Day" or "No", stays.
 */
function namesIn(
  text: string,
  { fields }: { fields: readonly Pick<FieldProfile, "name">[] },
  isWord: (word: string) => boolean,
) {
  // First as they are written, because "Fee ($)" and "Fee (£)" have the same letters.
  for (const form of [flat, lettersOf]) {
    const names = new Set<string>();
    let rest = form(text);
    let unseen = rest;
    const known = fields.map(({ name }) => ({ name, words: form(name) }));
    for (const { words } of known.toSorted((one, other) => other.words.length - one.words.length)) {
      if (words === "" || !unseen.includes(words)) continue;
      const place = whole(escaped(words), "gu");
      const others = unseen.replace(place, NAME);
      if (others === unseen) continue;
      unseen = others;
      for (const { name } of known.filter((one) => one.words === words)) names.add(name);
      if (!wordsIn(words).every((word) => isWord(word) || isReply(word))) {
        rest = rest.replace(place, NAME);
      }
    }
    if (names.size > 0) return { names, rest };
  }
  return { names: new Set<string>(), rest: flat(text) };
}

/** What somebody has to say before the column can be used, or null. */
export const openReading = ({ ambiguities }: FieldProfile): Ambiguity | null =>
  ambiguities.find(({ assumed }) => assumed === null) ?? null;

/** A column that is still open, with what else is like it. */
function openColumn(name: string, profile: DatasetProfile) {
  const field = profile.fields.find((one) => one.name === name);
  const open = field && openReading(field);
  const reader = open && readerOf(open);
  if (!reader) return null;
  const read = (text: string) => ({ text, ...namesIn(text, profile, reader.isWord) });
  const isOnly = profile.fields.filter((one) => openReading(one)?.kind === open.kind).length === 1;
  const others = profile.fields.flatMap((one) =>
    one.type === field.type && one.name !== name ? one.name : [],
  );

  /** Whether a question asks how to read this column: it names it, or nothing else can be meant. */
  const isAskedIn = (question: string) => {
    const { text, names, rest } = read(question);
    const isNamed = names.has(name);
    if (!reader.isTopic({ text, rest, isNamed })) return false;
    if (isNamed || open.kind !== "currency_symbol") return isNamed || isOnly;
    // Many questions speak of a currency. Only the symbol belongs to this column.
    return (text.match(/\p{Sc}/gu) ?? []).some(
      (symbol) => isOnly && open.options.every((code) => canMean(symbol, code)),
    );
  };
  /** The same for any column that is open in this way. */
  const isKindAskedIn = (question: string) => {
    const { text, rest, names } = read(question);
    return reader.isTopic({ text, rest, isNamed: names.size > 0 });
  };
  /** What a text says about this column: the parts that name it, and with `isAsked` also those that name none like it. */
  const about = (said: string, isAsked: boolean) => {
    const namesNoOther = (part: string) => {
      const { names } = read(part);
      return !others.some((other) => names.has(other));
    };
    if (isAsked && namesNoOther(said)) return read(said);
    const isAbout = (part: string) => read(part).names.has(name) || (isAsked && namesNoOther(part));
    const parts = said.split(/[.,;!?،؛؟\n]+|\s(?:and|but|w|و)\s|\sو(?=\p{Lu})/u);
    return read(parts.filter(isAbout).join(", "));
  };
  return { open, reader, isOnly, read, about, isAskedIn, isKindAskedIn };
}

/**
 * How the person said to read a column, in what still waits for its answer. Null if they did not, or named two ways. Only
 * these count: the reply to a question about this column, a statement that can only be about it, and a correction of
 * the answer right before.
 */
export function readingSaid(
  name: string,
  profile: DatasetProfile,
  turns: readonly Turn[],
): string | null {
  const column = openColumn(name, profile);
  if (!column) return null;
  const { open, reader, isOnly, read, about, isAskedIn, isKindAskedIn } = column;

  const isQuestion = ({ from, text }: Turn) => from === "you" && isAskedIn(text);
  /** The last question about how to read a column, if it was about this one. */
  const lastQuestion = (among: readonly Turn[]) => {
    const last = among.findLast(({ from, text }) => from === "you" && isKindAskedIn(text));
    return last && isAskedIn(last.text) ? last.text : null;
  };
  const corrects = (text: string) => onlyCorrects(read(text).rest, reader);

  const exchange = openExchange(turns);
  let answered = turns.slice(0, turns.length - exchange.length);
  // "No, CAD", and after that answer "sorry, AUD".
  while (answered.at(-2)?.from === "person" && corrects(answered.at(-1)?.text ?? "")) {
    answered = answered.slice(0, -1);
  }

  let settled: string | null = null;
  exchange.forEach(({ from, text }, index) => {
    if (from === "you") return;
    const earlier = exchange.slice(0, index);
    const asked = earlier.at(-1);
    const isAnswer = asked !== undefined && isQuestion(asked);
    const last = lastQuestion(index === 0 ? openExchange(answered) : earlier);
    // "USD, and Charge is AUD, sorry": back to a question from before the last one.
    const isNamed = read(text).names.has(name);
    const before = isNamed ? earlier.findLast(isQuestion)?.text : undefined;

    let said: string[];
    const question = last !== null && (isAnswer || corrects(text)) ? last : before;
    if (question !== undefined) {
      said = lastSaid(text, (part) =>
        reader.answers(about(part, question === last), question, open),
      );
      if (said.length === 0 && agrees(text)) said = [...new Set(reader.offers(read(question)))];
    } else {
      said = lastSaid(about(text, isOnly).rest, reader.states);
    }
    if (said.length > 0) settled = said.length === 1 ? (said[0] ?? null) : null;
  });
  return settled !== null && open.options.includes(settled) ? settled : null;
}

/**
 * A question of the model that asks how to read a column, but does not say which, or offers something else than its ways. The
 * answer could not be used, so the code asks instead, about the column `name`. `areCodes` says that the choices can stay. Null if
 * all of it can.
 */
export function unclearQuestion(
  question: string,
  choices: readonly string[],
  profile: DatasetProfile,
): { name: string; areCodes: boolean } | null {
  // "Is it in CAD?", yes or no.
  if (choices.some(agrees)) return null;
  for (const { name } of profile.fields) {
    const column = openColumn(name, profile);
    if (!column) continue;
    const { open, reader, isOnly, read, isAskedIn, isKindAskedIn } = column;
    const { names } = read(question);
    if (names.size > 0 ? !names.has(name) : !isOnly) continue;
    const isAnswer = (choice: string) => {
      const said = new Set(reader.answers(read(choice), question, open));
      return said.size === 1 && [...said].every((one) => open.options.includes(one));
    };
    const isMeant = choices.length > 0 ? choices.every(isAnswer) : isKindAskedIn(question);
    if (isMeant === isAskedIn(question)) continue;
    const areCodes = choices.length > 1 && choices.every((one) => open.options.includes(one));
    return { name, areCodes };
  }
  return null;
}

/** A question that offers several things. Yes is no answer to it. */
const OFFERS_SEVERAL = whole("or|او|ولا|aw|wala");
const NONE = whole(
  "(?:no|without|بدون|بلا|من غير|مفيش|مافيش|معندوش|معندهمش|bedoon|men gheir|men 8eir|mafeesh|mafish) (?:any |اي |ay )?(\\p{L}+)",
  "gu",
);
/** "No guests" is a number of guests. */
const saysNone = (text: string, name: string) =>
  [...text.matchAll(NONE)].some(([, word = ""]) =>
    [...wordsOf(name)].some((own) => own.startsWith(word) || word.startsWith(own)),
  );

export interface Unsaid {
  filter: Filter;
  /** The number was said, but not as this limit: "the top 50" is no reason for "Minutes above 50". */
  isElsewhere: boolean;
}

/**
 * The first condition with a number that the person did not give as its limit, in what still waits for its answer. What is in a
 * condition on the same column of the answer that they go on from was said or confirmed before.
 */
export function unsaidNumber(
  plan: Plan,
  profile: DatasetProfile,
  turns: readonly Turn[],
  previousPlan: Plan | undefined,
  today: string,
): Unsaid | null {
  const NUMBERS = ["number", "money", "percent"];
  const names = profile.fields.map(({ name }) => name);
  const limited = new Set(
    profile.fields.flatMap(({ name, type }) => ([...NUMBERS, "date"].includes(type) ? name : [])),
  );
  const exchange = openExchange(turns);
  const said = exchange.flatMap(({ from, text }, index): Statement[] => {
    if (from === "you") return [];
    const question = exchange[index - 1]?.text ?? null;
    const isYes = question !== null && agrees(text) && numbersIn([text]).size === 0;
    const isOne = isYes && !OFFERS_SEVERAL.test(flat(question));
    return [{ text, question }, ...(isOne ? [{ text: question, question: null }] : [])];
  });

  const unstated = limitsIn(said, { names, limited }, previousPlan?.where ?? []);
  for (const filter of plan.where) {
    const field = profile.fields.find(({ name }) => name === filter.field);
    if (!field || !NUMBERS.includes(field.type)) continue;
    const percent = field.type === "percent";
    const currency = "currency" in filter ? filter.currency : null;
    /** Months, years and nothing at all have words of their own. */
    const isInWords = (value: string | number | boolean) =>
      said.some(({ text }) => {
        if (periodsSaid(text, filter.field, today).map(String).includes(String(value))) return true;
        if (plainNumber(String(value)) !== "0") return false;
        // "In pounds" is the condition that the amount is more than 0 EGP.
        if (filter.op === "more_than") return !!currency && namesCurrency(text, currency);
        return filter.op !== "not_equals" && saysNone(flat(text), filter.field);
      });
    const open = unstated(filter, field.type).filter((value) => !isInWords(value));
    if (open.length === 0) continue;
    const texts = said.map(({ text }) => text);
    const all = numbersIn(texts, { percent });
    const isElsewhere = open.every((value) => all.has(plainNumber(String(value)) ?? ""));
    return { filter, isElsewhere };
  }
  return null;
}

/** Digits stand for letters in "sa3a", "3ayez" and "wa7ed", and not in "b2b" or "3bedroom". */
const ARABIZI = whole(
  "kam|eh|elly|illi|bas|mesh|msh|fel|kol|egmaly|magmoo3|aywa|\\p{L}{2,}[235789]\\p{L}+|\\p{L}[35789]\\p{L}+|[235789][aeiou]\\p{L}{2,}[\\p{L}\\p{N}]*",
);

const IN_ARABIC = whole("(?:in|using) (?:egyptian )?arabic|ب(?:ال)?عربي(?:ه)?|bel ?3arab[iy]");
const IN_ENGLISH = whole(
  "(?:in|using) english|ب(?:ال)?(?:انجليزي|انكليزي|انجليزيه|انجلش)|bel ?english",
);
const WISHED = new RegExp(`${IN_ARABIC.source}|${IN_ENGLISH.source}`, "u");
/** The language of one text. Names of columns in it say nothing about that. */
export const languageOf = (text: string, columns: readonly string[]): "en" | "ar" =>
  isArabic([{ from: "person", text }], { fields: columns.map((name) => ({ name })) }) ? "ar" : "en";

/** The language to ask back in. Arabic also for somebody who writes it in Latin letters. */
export function isArabic(
  turns: readonly Turn[],
  profile: { fields: readonly Pick<FieldProfile, "name">[] },
): boolean {
  const wish = openExchange(turns).findLast(
    ({ from, text }) => from === "person" && WISHED.test(flat(text)),
  );
  // Whoever says which language they want gets that one, in whichever they say it.
  if (wish) return IN_ARABIC.test(flat(wish.text));
  return openExchange(turns).some(({ from, text }) => {
    if (from === "you") return false;
    const { rest } = namesIn(text, profile, () => false);
    return /\p{Script=Arabic}/u.test(rest) || ARABIZI.test(rest);
  });
}
