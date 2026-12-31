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

/*
 * Whether the person said what a plan takes for granted: how to read a column that can be read in two ways, and the numbers in its
 * conditions. The model proposes, and this looks at the person's own words. What the model says, however often, is no reason.
 */

export interface Turn {
  from: "person" | "you";
  text: string;
  /** Values in this text that the model did not see when it wrote it. They stay hidden from it later too. */
  hidden?: readonly string[] | undefined;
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
function namesIn(text: string, { fields }: DatasetProfile, isWord: (word: string) => boolean) {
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

const valuesOf = (filter: Filter): readonly (string | number | boolean)[] => {
  if ("values" in filter) return filter.values;
  if ("from" in filter) return [filter.from, filter.to];
  return "value" in filter ? [filter.value] : [];
};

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

/**
 * The first condition with a number that the person did not say in what still waits for its answer. A number that is in a condition
 * on the same column of the answer that they go on from was said or confirmed before.
 */
export function unsaidNumber(
  plan: Plan,
  profile: DatasetProfile,
  turns: readonly Turn[],
  previousPlan: Plan | undefined,
  today: string,
): Filter | null {
  // "Total Level 50" names a column, and says no number.
  const numbered = profile.fields.flatMap(({ name }) => (/\p{N}/u.test(name) ? flat(name) : []));
  const withoutNames = (text: string) =>
    numbered
      .toSorted((one, other) => other.length - one.length)
      .reduce((rest, name) => rest.replace(whole(escaped(name), "gu"), NAME), flat(text));
  const exchange = openExchange(turns);
  const texts = exchange.flatMap(({ from, text }, index) => {
    if (from === "you") return [];
    const said = withoutNames(text);
    const asked = withoutNames(exchange[index - 1]?.text ?? "");
    const isYes = agrees(text) && numbersIn([said]).size === 0 && !OFFERS_SEVERAL.test(asked);
    return isYes ? [said, asked] : [said];
  });
  const isUnsaid = (filter: Filter) => {
    const field = profile.fields.find(({ name }) => name === filter.field);
    if (!field || !["number", "money", "percent"].includes(field.type)) return false;
    const known = numbersIn(texts, { percent: field.type === "percent" });
    for (const one of previousPlan?.where ?? []) {
      if (one.field !== filter.field) continue;
      for (const value of valuesOf(one)) known.add(plainNumber(String(value)) ?? "");
    }
    for (const text of texts) {
      for (const period of periodsSaid(text, filter.field, today)) known.add(String(period));
    }
    // "In pounds" is the condition that the amount is more than 0 EGP.
    const currency = "currency" in filter && filter.op === "more_than" ? filter.currency : null;
    const meansZero = (text: string) =>
      saysNone(text, filter.field) || (!!currency && namesCurrency(text, currency));
    if (texts.some(meansZero)) known.add("0");
    return valuesOf(filter).some((value) => {
      const number = plainNumber(String(value));
      return number === null || !known.has(number);
    });
  };
  return plan.where.find(isUnsaid) ?? null;
}

/** Digits stand for letters in "sa3a", "3ayez" and "wa7ed", and not in "b2b" or "3bedroom". */
const ARABIZI = whole(
  "kam|eh|elly|illi|bas|mesh|msh|fel|kol|egmaly|magmoo3|aywa|\\p{L}{2,}[235789]\\p{L}+|\\p{L}[35789]\\p{L}+|[235789][aeiou]\\p{L}{2,}[\\p{L}\\p{N}]*",
);

/** The language to ask back in. Arabic also for somebody who writes it in Latin letters. */
export function isArabic(turns: readonly Turn[], profile: DatasetProfile): boolean {
  return openExchange(turns).some(({ from, text }) => {
    if (from === "you") return false;
    const { rest } = namesIn(text, profile, () => false);
    return /\p{Script=Arabic}/u.test(rest) || ARABIZI.test(rest);
  });
}
