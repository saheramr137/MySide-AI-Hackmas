/*
 * MySide's first example was a bakery. No text that the product writes may still speak of one: not a page, an answer, a question, an
 * error, a voice or an instruction to a model. Names of that time stay in the contract and in databases, where nobody reads them.
 * What people write or import is theirs, and may hold any word.
 */

const inEnglish =
  /(?<![a-z])(?:baker(?:y|ies|s)?|(?:un)?bak(?:ed|es|e|ing)|cookies?|ovens?|trays?|pastr(?:y|ies)|dough|croissants?)(?![a-z])/gi;
const inArabic =
  /(?<!\p{L})[وفبلك]?(?:ال|لل)?(?:[يتنم]?خبز(?:ها|ه)?|مخبز|مخابز|خباز(?:ين)?|مخبوز(?:ة|ات)?|فرن(?:ك|ي|ه|ها|نا)?|أفران|صينية|صواني(?:ك|ي)?|صوان|كوكيز|بسكويت|كعك)(?!\p{L})/gu;

/** Every such word in a text, or in anything else as JSON, and also as a part of a name such as "ovenCapacity". */
export function bakeryWordsIn(value: unknown): string[] {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  const plain = text
    // Arabic letters can carry marks, which would hide a word.
    .replace(/[\u064b-\u0652\u0640]/g, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2");
  return [...(plain.match(inEnglish) ?? []), ...(plain.match(inArabic) ?? [])];
}
