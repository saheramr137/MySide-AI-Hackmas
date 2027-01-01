import type { FocusContent, Phrase } from "@myside/contracts";
import { isolated } from "../dataset-api/answer-words.js";
import { publicWordsIn } from "../memory/public-words.js";
import {
  isSameWord,
  namespaceOf,
  searchCopy,
  searchText,
  tellingWords,
  type MemoryIndex,
} from "../memory/recall.js";
import { plainWords } from "../memory/public-words.js";
import type { DatasetProfile } from "../datasets/profile.js";
import type { StoredFocus } from "./store.js";

/*
 * What holds only in a situation: "when I present to the board, use charts and short answers". Somebody who says that they are in one gets their page
 * and their answers that way, for now and with the reason. Which of their situations it is, is decided here. An index can point to one that is said in
 * other words, and where two come close the person is asked.
 */

export type Situation = StoredFocus & { content: Extract<FocusContent, { kind: "situation" }> };
export const isSituation = (one: StoredFocus): one is Situation => one.content.kind === "situation";

/* Where a text speaks of a situation */

/** Where a wish or a question begins. What stands before it can say what it is for. */
const ASKING =
  "show|give|tell|list|compare|rank|prepare|make|draw|plot|sort|split|group|break|check|explain|what|what's|how|which|who|where|why|can you|could you|please|open|find|count|calculate|summari[sz]e|let me see|i want|i need|i'd like|is there|are there|do i|should i|did|does|وريني|اعرض|قارن|احسب|كام|ايه|إيه|ازاي|إزاي|مين|فين|ليه|رتب|قولي|عايز|عايزة|عاوز|محتاج|محتاجة";
/** In "I have to show slides" nobody is asked for anything. */
const ASKS = new RegExp(
  `(?<![\\p{L}\\p{N}'])(?<!(?:\\bto|\\bi|\\bwe|'ll|\\bwill)\\s)(?:${ASKING})(?![\\p{L}\\p{N}'])`,
  "iu",
);
/** Somebody speaks of themselves. */
const SELF =
  /(?<!\p{L})(?:i'm|i am|i've got|i have|i've|i got|i'll be|i will be|we're|we are|we have|we've got|we'll be|we will be|my|our|عندي|عندنا|أنا|انا|إحنا|احنا|هقدم|بقدم|رايح|رايحة|مسافر|مسافرة|داخل|داخلة|اجازتي|إجازتي)(?!\p{L})/iu;
/** What something is for, or when. */
const FRAME =
  /(?<!\p{L})(?:before|after|while|during|when|whenever|ahead of|because of|in the middle of|for|in|at|on|it's|it is|today is|there's|there is|قبل|بعد|أثناء|اثناء|خلال|لما|عشان|علشان|في)(?!\p{L})/iu;
/** Said without anything else, these are no wish. */
const POLITE =
  /(?<!\p{L})(?:hi|hello|hey|hey there|thanks|thank you|please|ok|okay|so|and|well|now|by the way|just|from now|أهلا|اهلا|من فضلك|لو سمحت|شكرا|طيب)(?!\p{L})/giu;

export interface SaidSituation {
  /** What of the text speaks of it. */
  words: string;
  /** Nothing else is asked. */
  isAll: boolean;
}

/** Null for everything that is only about data, which most texts are. */
export function situationSaid(text: string, profile: DatasetProfile): SaidSituation | null {
  const plain = text.replace(/[’‘]/g, "'");
  const named = dataWords(profile);
  const parts = plain
    .split(
      /[.!?;,؟؛،\n]+|\s[-–—]\s|(?<!\p{L})(?:so|but|then|and)(?=\s+(?:show|give|what|how|i |we |my ))/iu,
    )
    .map((part) => part.trim())
    .filter((part) => part !== "");
  const own: string[] = [];
  let rest = "";
  const isAsking = ASKS.test(plain);
  for (const part of parts) {
    const at = [SELF, FRAME].flatMap((pattern) => pattern.exec(part)?.index ?? []);
    const begins = at.length > 0 ? Math.min(...at) : -1;
    const asked = ASKS.exec(part)?.index ?? -1;
    const whole = asked === -1 ? part : part.slice(Math.max(begins, 0));
    const until = ASKS.exec(whole.slice(1))?.index;
    const said = until === undefined ? whole : whole.slice(0, until + 1);
    const words = publicWordsIn(said).filter((word) => !word.said.some((one) => named.has(one)));
    // "Orders in the morning" are about the data. "I'm in a meeting" and "for the board" are about the person.
    const isOwn = SELF.test(said) || words.some(({ isAudience }) => isAudience);
    if (words.length > 0 && (isOwn || !isAsking) && (begins !== -1 || asked === -1)) {
      own.push(said);
      rest += ` ${part.replace(said, " ")}`;
    } else rest += ` ${part}`;
  }
  if (own.length === 0) return null;
  const isAll = !/[\p{L}\p{N}]/u.test(rest.replace(POLITE, " "));
  return { words: own.join(", "), isAll };
}

/** What names something in the table: its columns, and the values that it is divided by. Nothing of it is ever a situation, and none of it leaves. */
export function dataWords({ fields }: DatasetProfile): ReadonlySet<string> {
  return new Set(
    fields.flatMap(({ name, values = [] }) =>
      [name, ...values.map(String)].flatMap((one) => plainWords(one)),
    ),
  );
}
/** Whether a condition may be copied for searching: no number, no address, and nothing that the table holds. */
export const mayBeCopied = (when: string, profile: DatasetProfile): boolean => {
  const named = dataWords(profile);
  return (
    !/[\p{N}@/\\]|www\.|\.\p{L}{2,}/u.test(when) &&
    !tellingWords(when).some((one) => named.has(one))
  );
};

/* Which one it is */

/** Measured with the model of the index and made-up people, so that it rather finds nothing than the wrong one. See docs/ai/personal-memory.md. */
export const RULES = {
  /** How much of a condition has to be said for it to be the same words. */
  shared: 0.6,
  /** How far the best one has to be above the others, as the index sees it. */
  above: 0.045,
  /** And above the next one that wants something else. */
  apart: 0.01,
  /** Without enough others to compare with. */
  alone: 0.84,
  topK: 20,
} as const;

export type Fitting =
  | { kind: "one"; item: Situation; by: "words" | "meaning" }
  | { kind: "several"; items: Situation[] };

/** The one that the person speaks of. Null if it is none of them, or if nobody can tell. */
export async function fittingSituation(
  { words }: SaidSituation,
  items: readonly Situation[],
  person: { tenantId: string; userId: string },
  index: MemoryIndex | undefined,
): Promise<Fitting | null> {
  const said = plainWords(words);
  const rated = items
    .map((item) => {
      const own = tellingWords(item.content.when);
      const shared = own.filter((word) => said.some((other) => isSameWord(word, other)));
      return { item, share: own.length === 0 ? 0 : shared.length / own.length };
    })
    .toSorted((one, other) => other.share - one.share);
  const [best, next] = rated;
  if (!best) return null;
  if (best.share >= RULES.shared && best.share > (next?.share ?? 0))
    return { kind: "one", item: best.item, by: "words" };
  // What may not be copied is found by its own words alone.
  const copied = items.filter(({ isLocal }) => !isLocal);
  const text = searchText(
    words,
    copied.map(({ content }) => content.when),
  );
  if (!index || copied.length === 0 || text === "") return null;
  const hits = await searchCopy(index, {
    ...{ namespace: namespaceOf(person), scopes: ["data"], text, topK: RULES.topK },
  });
  // An ID that is unknown here, or an older version, was forgotten or corrected since it was copied.
  const found = (hits ?? []).flatMap(({ id, version, score }) => {
    const item = copied.find((one) => one.id === id && one.version === version);
    return item && typeof score === "number" ? [{ item, score }] : [];
  });
  return chosenBy(found);
}

/** What the scores say. They tell only which one is nearest, and every text is near to something: so the best one has to stand out. */
export function chosenBy(found: readonly { item: Situation; score: number }[]): Fitting | null {
  const [first, ...others] = found;
  if (!first) return null;
  const mean = others.reduce((sum, { score }) => sum + score, 0) / (others.length || 1);
  const standsOut =
    others.length >= 3 ? first.score - mean >= RULES.above : first.score >= RULES.alone;
  if (!standsOut) return null;
  const rival = others.find(({ item }) => !isSameWish(item, first.item));
  if (!rival || first.score - rival.score >= RULES.apart)
    return { kind: "one", item: first.item, by: "meaning" };
  return { kind: "several", items: [first.item, rival.item] };
}
const isSameWish = (one: Situation, other: Situation) =>
  JSON.stringify(one.content.then) === JSON.stringify(other.content.then);

/* What it changes */

/** Everything that is remembered, with what holds in this situation in the place of the usual. Nothing of it is stored. */
export function inSituation(known: readonly StoredFocus[], now: Situation | null): StoredFocus[] {
  if (!now) return [...known];
  const { view, prefer, length, by } = now.content.then;
  const own: FocusContent[] = [
    ...(view ? [{ kind: "layout" as const, view }] : []),
    ...(prefer ? [{ kind: "look" as const, prefer }] : []),
    ...(length ? [{ kind: "answers" as const, length }] : []),
    ...(by ? [{ kind: "breakdown" as const, field: by }] : []),
  ];
  return [
    ...known.filter(({ content }) => !own.some(({ kind }) => kind === content.kind)),
    ...own.map((content) => ({
      ...{ id: `${now.id}:${content.kind}`, version: now.version, datasetId: now.datasetId },
      ...{ content, said: null, confirmedAt: now.confirmedAt },
    })),
  ];
}

/** "Because you told me: when I present to the board". */
export const reasonOf = ({ content }: Situation): Phrase => ({
  en: `Because you told me: “${isolated(content.when)}”`,
  ar: `لأنك قلتلي: «${isolated(content.when)}»`,
});
