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
    ...(unclear && { unclear: unclear.options }),
  };
}

/** Whether the model has seen the values of this field. */
export const isSharedWithModel = (field: FieldProfile, policy: Policy) =>
  "values" in fieldForModel(field, classOf(policy, field.name));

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

export type Resolution =
  | { plan: Plan; /** A value was found by how it sounds. */ isBySound: boolean }
  | { unknown: { field: string; said: string; choices: readonly string[] } };

/** Finds the values that the person meant in the fields whose values the model has not seen. */
export function resolveValues(
  plan: Plan,
  profile: DatasetProfile,
  policy: Policy,
  chosen: readonly ChosenValue[],
): Resolution {
  let isBySound = false;
  const where: Plan["where"] = [];
  for (const filter of plan.where) {
    const field = profile.fields.find(({ name }) => name === filter.field);
    const isExact = filter.op === "equals" || filter.op === "not_equals" || filter.op === "in";
    if (!isExact || !field?.values || isSharedWithModel(field, policy)) {
      where.push(filter);
      continue;
    }
    const known = field.values;
    const found: string[] = [];
    for (const one of filter.op === "in" ? filter.values : [filter.value]) {
      const said = String(one);
      const picked = chosen.find(
        (choice) => choice.field === field.name && keyOf(choice.said) === keyOf(said),
      );
      const wanted = keyOf(picked?.value ?? said);
      let value = known.find((candidate) => keyOf(candidate) === wanted);
      // Two people can have names that sound alike, so for them somebody has to say which.
      if (value === undefined && classOf(policy, field.name) === "internal") {
        const similar = known.filter((candidate) => soundsAlike(candidate, said));
        if (similar.length === 1) {
          value = similar[0];
          isBySound = true;
        }
      }
      if (value === undefined) return { unknown: { field: field.name, said, choices: known } };
      found.push(value);
    }
    where.push(
      filter.op === "in" ? { ...filter, values: found } : { ...filter, value: found[0] ?? "" },
    );
  }
  return { plan: { ...plan, where }, isBySound };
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
