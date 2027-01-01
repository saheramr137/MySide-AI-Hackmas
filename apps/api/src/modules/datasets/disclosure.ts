import type { FieldClass, Policy } from "./access.js";
import type { Plan } from "./plan.js";
import type { DatasetProfile, FieldProfile } from "./profile.js";
import { keyOf } from "./read.js";

/*
 * What may leave the server for the provider of the model. This is narrower than what the person may see: values of a
 * field stay here unless somebody who manages the data has classified it as public. The code finds the values itself.
 */

/** A field that nobody has classified is treated like the most sensitive ones. */
export const classOf = ({ fieldClasses = {} }: Policy, field: string): FieldClass =>
  (Object.hasOwn(fieldClasses, field) ? fieldClasses[field] : undefined) ?? "personal";

/** Email addresses, and numbers written like those of phones, cards and people. Days and amounts do not fit. */
const CONTACTS =
  /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+|(?<![\p{N}.,])(?:\+|00|٠٠|[0٠])\p{Nd}(?:[ ()-]{0,2}\p{Nd}){7,14}(?![\p{N}])|(?<![\p{N}.,])\p{Nd}{10,}(?![\p{N}.,]\p{N}|\p{N})/gu;

/** A second look at public values, in case the classification is wrong. */
export const isContact = (value: string) => value.search(CONTACTS) !== -1;

/** A field in few words. How many records or missing values there are is not needed to choose a plan. */
export function fieldForModel(field: FieldProfile, fieldClass: FieldClass) {
  const { name, type, can, totalsOnly, currencies, range, values, missing = 0 } = field;
  const { unadded, level, repeats } = field;
  const unclear = field.ambiguities.find(({ assumed }) => assumed === null);
  const isShared = fieldClass === "public" && !values?.some(isContact);
  return {
    name,
    type,
    calculate: can.measure,
    ...(!totalsOnly && { filter: can.filter.length > 2, group: can.group }),
    ...(totalsOnly && { totalsOnly }),
    ...(currencies && { currencies: currencies.map((currency) => currency ?? "none given") }),
    ...(isShared && range && { range }),
    ...(values && (isShared ? { values } : { valuesWithheld: true })),
    ...(missing > 0 && { someAreMissing: true }),
    ...(unadded && { adds: false, ...(unadded.whole !== null && { wholeAmount: unadded.whole }) }),
    ...(level && { atOneMoment: { date: level.date, sumWithinOne: level.every } }),
    ...(repeats && { repeats: { date: repeats.date, onceIn: repeats.every } }),
    ...(unclear && { unclear: unclear.options }),
  };
}

/** Whether the model has seen the values of this field, or the first and the last day in it. */
export const isSharedWithModel = (field: FieldProfile, policy: Policy) => {
  const told = fieldForModel(field, classOf(policy, field.name));
  return "values" in told || "range" in told;
};

const VEILED = /known-value-(\d{1,6})/g;
/** Not inside a longer word. */
function replaceWhole(text: string, value: string, by: () => string): string {
  if (value === "") return text;
  const escaped = value.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
  return text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "gu"), by);
}

/** Replaces values with names such as "known-value-1", and puts them back. One for each run. */
export function createVeil() {
  const hidden: string[] = [];
  const hide = (value: string) => {
    const index = hidden.includes(value) ? hidden.indexOf(value) : hidden.push(value) - 1;
    return `known-value-${index + 1}`;
  };
  const behind = (number: string) => hidden[Number(number) - 1];
  return {
    hide,
    /** Hides what looks like contact details. Names and everything else in a text stay. */
    hideContacts: (text: string) => text.replace(CONTACTS, hide),
    /** Hides these values wherever they stand alone in a text. */
    hideValues: (text: string, values: readonly string[]) =>
      values
        .toSorted((one, other) => other.length - one.length)
        .reduce((rest, value) => replaceWhole(rest, value, () => hide(value)), text),
    /** Leaves names that were never given out as they are. */
    reveal: (text: string) =>
      text.replace(VEILED, (name, number: string) => behind(number) ?? name),
    /** The hidden values that a text of the model stands for. */
    valuesIn: (text: string) =>
      [...text.matchAll(VEILED)].flatMap(([, number = ""]) => behind(number) ?? []),
  };
}
export type Veil = ReturnType<typeof createVeil>;

/** A plan as the model may see it again: its structure, without values of fields that are not public. */
export function planForModel(plan: Plan, profile: DatasetProfile, policy: Policy, veil: Veil) {
  const hide = (value: string | number | boolean) =>
    typeof value === "string" ? veil.hide(value) : value;
  return {
    ...plan,
    dataset: undefined,
    where: plan.where.map((filter) => {
      const isText = profile.fields.some(
        ({ name, type }) => name === filter.field && (type === "category" || type === "text"),
      );
      if (!isText || classOf(policy, filter.field) === "public") return filter;
      if ("value" in filter) return { ...filter, value: hide(filter.value) };
      if ("values" in filter) return { ...filter, values: filter.values.map(hide) };
      return filter;
    }),
  };
}

/** What the person picked when the code could not tell which value they meant. */
export interface ChosenValue {
  field: string;
  said: string;
  value: string;
}

/** A value that was found under another name than the person's own. They are told, so that they can say no. */
export interface MatchedValue extends ChosenValue {
  by: "sound" | "meaning";
}

export type Resolution =
  | { plan: Plan; matched: readonly MatchedValue[] }
  | { unknown: { field: string; said: string; choices: readonly string[] } };

/** How tables write the answer to a question such as "Paid". Each list means the same. */
const ANSWERS = [
  ["yes", "y", "true", "نعم", "ايوه", "ايوا", "اه"],
  ["no", "n", "false", "لا", "لأ"],
].map((words) => words.map((word) => nameKey(word)));
export const isYesOrNo = (value: unknown) =>
  typeof value === "boolean" ||
  (typeof value === "string" && ANSWERS.some((words) => words.includes(nameKey(value))));

/** "Web site", "web-site" and "Website" are the same name, and so are "الموقع" and "موقع". */
function nameKey(text: string): string {
  return keyOf(text)
    .replace(/[\u064B-\u0652ـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/(?<!\p{L})ال(?=\p{L}{2})/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}
/** A name in Latin letters without its vowels: "Kareem" and "Karim" are one, and "Website" and "App" are not. */
const skeleton = (text: string) =>
  once(
    keyOf(text)
      .replace(/[^a-z0-9]/g, "")
      .replace(/kh/g, "5")
      .replace(/[aeiouywh237]/g, ""),
  );

/**
 * The one value that has one of these other names. The model gives them, such as "Website" for "الموقع الإلكتروني", without knowing any
 * value, and nothing is told to it. Null if none has, or several. For people, two spellings of a name can be two persons, so
 * a value that only spells what was said in another way is for somebody to pick.
 */
function namedOtherwise(
  said: string,
  names: readonly string[],
  known: readonly string[],
  isPersonal: boolean,
): string | null {
  const given = names.map(nameKey).filter((key) => key !== "");
  const answers = ANSWERS.filter((words) => words.some((word) => given.includes(word)));
  const keys = new Set([...given, ...answers.flat()]);
  const [only, ...others] = known.filter((value) => keys.has(nameKey(value)));
  if (only === undefined || others.length > 0) return null;
  const isLatin = (text: string) => !/\p{Script=Arabic}/u.test(text);
  const isSpelling =
    soundsAlike(only, said) ||
    (isLatin(only) && isLatin(said) && skeleton(only) === skeleton(said)) ||
    known.some((value) => value !== only && soundsAlike(value, said));
  return isPersonal && isSpelling ? null : only;
}

/** Whether two words are written in different letters, so that one can only be a translation or a spelling of the other. */
const isElsewhere = (said: string, value: string) =>
  !isYesOrNo(value) &&
  /\p{L}/u.test(value) &&
  /\p{L}/u.test(said) &&
  /\p{Script=Arabic}/u.test(said) !== /\p{Script=Arabic}/u.test(value);

const NEGATED =
  /(?<![\p{L}\p{N}])(?:no|not|non|never|without|\p{L}+n['’]t|مش|مو|غير|من غير|بدون|ليست?|لم|msh|mesh|mish|min 8eir|men gheir)(?![\p{L}\p{N}])/iu;

/**
 * The yes of a column such as "Fertile", if the word for it is the column's own name: "the fertile ones". Null for a column that says
 * more than yes and no, and for "the ones that are not fertile", which is for the person to settle.
 */
function yesOf(
  name: string,
  known: readonly string[],
  given: readonly string[],
  /** The person's own words for it. */
  said: readonly string[],
): string | null {
  const plain = (text: string) =>
    nameKey(keyOf(text).replace(/^(?:is|has|was) /, "")).replace(/s$/, "");
  const wanted = plain(name);
  const [yes, ...others] = known.filter((value) => ANSWERS[0]?.includes(nameKey(value)));
  if (yes === undefined || others.length > 0 || !known.every(isYesOrNo)) return null;
  if (said.some((text) => plain(text) !== wanted && NEGATED.test(text))) return null;
  return given.some((text) => plain(text) === wanted) ? yes : null;
}

/** Those that the word is a part of come first: "Oak bark" for "oak". Somebody else can have the same name, so the person still chooses. */
function likelyFirst(said: string, known: readonly string[]): string[] {
  const wordsOf = (text: string) => (keyOf(text).match(/[\p{L}\p{N}]+/gu) ?? []).map(nameKey);
  const wanted = wordsOf(said);
  const isLikely = (value: string) => {
    const all = wordsOf(value);
    return wanted.some((word) => word.length >= 3 && all.includes(word));
  };
  return [...known.filter(isLikely), ...known.filter((value) => !isLikely(value))];
}

/**
 * Finds the values that the person meant in the fields whose values the model has not seen. `asides` are what the model says about each
 * condition, in their order: the person's words for it, and other names. Those for one value stand together, with "|" between them.
 */
export function resolveValues(
  plan: Plan,
  profile: DatasetProfile,
  policy: Policy,
  chosen: readonly ChosenValue[],
  asides: readonly { said?: string | undefined; names?: readonly string[] | undefined }[] = [],
): Resolution {
  const matched: MatchedValue[] = [];
  const where: Plan["where"] = [];
  for (const [index, filter] of plan.where.entries()) {
    const field = profile.fields.find(({ name }) => name === filter.field);
    const isExact = filter.op === "equals" || filter.op === "not_equals" || filter.op === "in";
    if (!isExact || !field?.values || isSharedWithModel(field, policy)) {
      where.push(filter);
      continue;
    }
    const known = field.values;
    const found: string[] = [];
    const wantedValues = filter.op === "in" ? filter.values : [filter.value];
    const others = (asides[index]?.names ?? []).map((text) => text.split("|"));
    /** The person's word, if the model has put another one in the condition. */
    const quote = wantedValues.length === 1 ? asides[index]?.said : undefined;
    for (const [place, one] of wantedValues.entries()) {
      const said = String(one);
      const picked = chosen.find(
        (choice) =>
          choice.field === field.name &&
          [said, quote ?? said].some((text) => keyOf(choice.said) === keyOf(text)),
      );
      const wanted = keyOf(picked?.value ?? said);
      let value = known.find((candidate) => keyOf(candidate) === wanted);
      // The model has put its translation where the person's word belongs. They are told of that as of any other.
      if (value !== undefined && !picked && quote !== undefined && isElsewhere(quote, value)) {
        const by = soundsAlike(quote, value) ? "sound" : "meaning";
        matched.push({ field: field.name, said: quote, value, by });
      }
      const fieldClass = classOf(policy, field.name);
      // Two people can have names that sound alike, so for them somebody has to say which.
      if (value === undefined && fieldClass === "internal") {
        const similar = known.filter((candidate) => soundsAlike(candidate, said));
        if (similar.length === 1 && similar[0] !== undefined) {
          value = similar[0];
          matched.push({ field: field.name, said, value, by: "sound" });
        }
      }
      if (value === undefined) {
        const isPersonal = fieldClass === "personal";
        // For several values there has to be one entry for each. Otherwise nobody can tell whose names they are.
        const own =
          wantedValues.length === 1
            ? others.flat()
            : others.length === wantedValues.length
              ? (others[place] ?? [])
              : [];
        const words = [said, ...(quote === undefined ? [] : [quote])];
        const other =
          namedOtherwise(said, own, known, isPersonal) ??
          yesOf(field.name, known, [said, ...own], words);
        if (other !== null) {
          value = other;
          matched.push({ field: field.name, said, value, by: "meaning" });
        }
      }
      if (value === undefined)
        return { unknown: { field: field.name, said, choices: likelyFirst(said, known) } };
      // They have written one value, and the model has taken another.
      const written = known.find((candidate) => quote && nameKey(candidate) === nameKey(quote));
      if (!picked && quote !== undefined && written !== undefined && written !== value) {
        return { unknown: { field: field.name, said: quote, choices: known } };
      }
      found.push(value);
    }
    where.push(
      filter.op === "in" ? { ...filter, values: found } : { ...filter, value: found[0] ?? "" },
    );
  }
  return { plan: { ...plan, where }, matched };
}

/** How Arabic letters are written in Latin ones, also in Arabizi. An empty text means that it can be left out. */
const SOUNDS: Readonly<Record<string, readonly string[]>> = {
  ا: ["a", "e", "i", "o", "2"],
  أ: ["a", "e", "i", "o", "u", "2"],
  إ: ["i", "e", "2"],
  آ: ["a", "2"],
  ب: ["b", "p"],
  ت: ["t"],
  ث: ["th", "t", "s"],
  ج: ["g", "j"],
  ح: ["h", "7"],
  خ: ["kh", "5", "x"],
  د: ["d"],
  ذ: ["th", "dh", "z", "d"],
  ر: ["r"],
  ز: ["z"],
  س: ["s", "c"],
  ش: ["sh", "ch"],
  ص: ["s", "9"],
  ض: ["d", "9"],
  ط: ["t", "6"],
  ظ: ["z"],
  ع: ["3", "a", "e", "i", "o", ""],
  غ: ["gh", "g", "8"],
  ف: ["f", "v", "ph"],
  ق: ["q", "k", "g", "c", "2"],
  ك: ["k", "c"],
  ل: ["l"],
  م: ["m"],
  ن: ["n"],
  ه: ["h", "a"],
  و: ["w", "o", "u"],
  ي: ["y", "i", "e"],
  ى: ["a", "y", "i"],
  ة: ["a", "ah", "eh", "e", "t"],
  ء: ["2", "'", ""],
  ئ: ["2", "e", "i", "y"],
  ؤ: ["2", "o", "w"],
  " ": [" ", "-"],
};
const once = (text: string) => text.replace(/(.)\1+/gu, "$1");
const LONGEST = 60;

/**
 * Whether one is Arabic and the other the same name in Latin letters, such as "الزمالك" and "Zamalek". Vowels that
 * Arabic writes must be there. Of the others only a and e can be added: "منى" could be Mona or Mina, so neither is taken.
 */
export function soundsAlike(one: string, other: string): boolean {
  const isArabic = (text: string) => /\p{Script=Arabic}/u.test(text);
  if (isArabic(one) === isArabic(other)) return false;
  const [arabicText, latinText] = isArabic(one) ? [one, other] : [other, one];
  const arabic = once(keyOf(arabicText).replace(/^ال/u, ""));
  const latin = once(keyOf(latinText).replace(/^(?:el|al|il)[ -]/, ""));
  if (arabic.length > LONGEST || latin.length > LONGEST) return false;

  // Every place in the Latin text that the Arabic letters so far can reach.
  const skip = (places: Set<number>) => {
    for (const place of places) if (/[ae]/.test(latin[place] ?? "")) places.add(place + 1);
    return places;
  };
  let places = new Set([0]);
  for (const letter of arabic) {
    const next = new Set<number>();
    // Not after the last letter: "Karima" is not "كريم".
    for (const place of skip(places)) {
      for (const sound of SOUNDS[letter] ?? []) {
        if (latin.startsWith(sound, place)) next.add(place + sound.length);
      }
    }
    places = next;
  }
  return places.has(latin.length);
}
