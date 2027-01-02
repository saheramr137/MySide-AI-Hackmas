import { openExchange, type Turn } from "./evidence.js";
import type { Plan } from "./plan.js";
import { even as flat, whole, wordsIn } from "./readings.js";
import { ranksSomething } from "./thresholds.js";

/*
 * One text can ask several things: how much, what most of it was, and whether that is within a limit. What a plan can say is calculated, and what is
 * left must not disappear. This looks for what was asked and is in no part of an answer. It knows how people ask, and no word of any trade.
 */

/** Where a new question begins. */
const NEXT =
  /[?؟;\n]+|[.!](?=\s|$)|,?\s+(?:and|then|also)\s+(?=(?:what|which|how|where|who|when|did|do|does|have|has|am|is|are|was|were|can|should|show|tell|give|compare)(?!\p{L}))|[،,]?\s+و(?=(?:ايه|إيه|أيه|اي|أي|هل|كام|مين|فين|انهي|أنهي|ازاي|إزاي|ليه|امتى|إمتى|وريني|قوللي|قولي|كمان|بكام|ب?يمثل|ب?تمثل)(?!\p{L}))/u;
export const questionsIn = (text: string): string[] =>
  text
    .split(NEXT)
    .map((one) => one.trim())
    .filter((one) => wordsIn(one).length > 1);

const TARGET = whole(
  "targets?|goals?|budgets?|limits?|quotas?|caps?|(?:ال|ل|لل|ب|من|عن)?(?:ميزاني\\p{L}*|موازن\\p{L}*|هدف\\p{L}*|مستهدف|حد (?:الاقصي|اقصي)|ليميت|بادجت)|mezaneya\\p{L}*|hadaf\\p{L}*",
);
/** A first look, before the table is read: whether a text can be about a target at all. */
export const ASKS_TARGET = {
  test: (text: string) => TARGET.test(flat(text)),
};
/** Which of them, how far, or whether. A word such as "limit" alone can also be a condition or a column. */
const ABOUT_OWN = whole(
  "my|our|i|we|within|under|over|above|below|left|remaining|exceed\\p{L}*|stay\\p{L}*|hit|reach\\p{L}*|هل|انا|احنا|عديت\\p{L}*|تخطيت|تجاوزت|فاضل\\p{L}*|باقي\\p{L}*|حددت\\p{L}*|محدد\\p{L}*|وصلت|كام|ميزانيتي|هدفي|3adet|fadel\\p{L}*",
);
const asked = (turns: readonly Turn[]) =>
  openExchange(turns).flatMap(({ from, text }) => (from === "person" ? [text] : []));

/** Whether somebody asks how a result is beside what they have set for themselves. */
export const asksForTarget = (turns: readonly Turn[], columns: readonly string[]): boolean =>
  asked(turns).some((text) => {
    const own = flat(columns.reduce((rest, name) => rest.replaceAll(name, " "), text));
    return TARGET.test(own) && ABOUT_OWN.test(own);
  });

/** How much is left of it, or whether it was passed. Said after the target was named, it needs no name again. */
const REMAINS = whole(
  "left|remain\\p{L}*|exceed\\p{L}*|(?:over|under|within|above|below) (?:it|that)|و?(?:ال)?(?:فاضل|باقي|متبقي|اتبقي|تبقي)\\p{L}*|و?(?:عديت|عدينا|تخطيت|تجاوزت|اتخطيت|كسرت)\\p{L}*|fadel\\p{L}*|3adet\\p{L}*",
);
const ASKS = whole(
  "what|how|did|do|am|are|is|was|have|has|show|check|كام|قد ايه|ايه|هل|وريني|فاضل\\p{L}*|باقي\\p{L}*|عديت\\p{L}*|تخطيت|تجاوزت|وصلت|kam|eh",
);
/** What only the records can tell. */
const OF_DATA = whole(
  "by|per|each|compar\\p{L}*|trend|records?|list|average|(?:ب)?حسب|لكل|\\p{L}{0,3}قارن\\p{L}*|متوسط|سجلات|percent\\p{L}*|share|نسبه",
);
/** They tell or change something, and do not ask. */
const TELLS = whole(
  "if|suppose|forget|delete|remove|change|make|update|raise|lower|remember|لو|انس[يى]|امسح|الغي|غير|عدل|خلي|افتكر|احفظ",
);
const SET_BY_THEM = whole(
  "my|our|i|we|set|saved|told|حدد\\p{L}*|محدد\\p{L}*|قلت\\p{L}*|\\p{L}+تي|\\p{L}*هدفي|انا",
);

/**
 * Whether a text asks for nothing but what the person has set for themselves and how far it is. That is known here, so nobody has to understand it.
 * As soon as something else is in it, it is a question like any other.
 */
export function asksOnlyForTarget(text: string, columns: readonly string[]): boolean {
  const own = columns
    .toSorted((one, other) => other.length - one.length)
    .reduce((rest, name) => rest.replaceAll(name, " "), text);
  const plain = flat(own).replace(/(?<!\d)(?:19|20)\d{2}(?!\d)/g, " ");
  // With an amount in it, something is told or tried.
  if (/\d/.test(plain) || TELLS.test(plain) || !TARGET.test(plain)) return false;
  // Where the table has such a column itself, it has to be clear that theirs is meant.
  if (columns.some((name) => TARGET.test(flat(name))) && !SET_BY_THEM.test(plain)) return false;
  const questions = questionsIn(plain);
  return (questions.length > 0 ? questions : [plain]).every(isAboutTarget);
}
/** One question of several, in plain letters. */
function isAboutTarget(question: string): boolean {
  const rest = question.replace(new RegExp(TARGET.source, "gu"), " ");
  return (
    (TARGET.test(question) || REMAINS.test(question)) &&
    (ASKS.test(question) || REMAINS.test(question)) &&
    !OF_DATA.test(rest) &&
    !ranksSomething(rest)
  );
}
/** The other questions of a text that asks for a target as well. */
export const besidesTarget = (text: string): string[] =>
  questionsIn(text).filter((one) => !isAboutTarget(flat(one)));

const ADVICE = whole(
  "(?:what|which|where|how)(?: \\S+){0,4} (?:should|could|can) (?:i|we)(?: \\S+){0,4} (?:focus|reduc\\p{L}*|cut|save|improve|review|watch|change|do|lower|start)|(?:should|could|can) (?:i|we)(?: \\S+){0,3} (?:reduc\\p{L}*|cut|save|lower|improve|focus)|(?:any )?(?:advice|recommend\\p{L}*|suggest\\p{L}*)|" +
    "(?:اركز|نركز|اقلل|نقلل|اوفر|نوفر|اخفض|نخفض|احسن من|اراجع|نراجع)\\p{L}*|(?:تنصحني|تقترح|نصيحه|اقتراح)\\p{L}*|(?:اقدر|ممكن|المفروض|لازم) (?:اقلل|اوفر|اقل|اخفض|اركز|اراجع)\\p{L}*",
);
export const asksForAdvice = (turns: readonly Turn[]): boolean =>
  asked(turns).some((text) => ADVICE.test(flat(text)));

/** "Where did most of it go": one line of several has to be named. */
const MOST = whole(
  "most of|where did|biggest|largest|highest|lowest|smallest|(?:the )?(?:top|main)|و?(?:ايه|اي|انهي)? ?(?:اكتر|اكثر|اكبر|اعلي|اقل|اصغر) \\p{L}+",
);
/** Whether one text asks for the first of several beside something else. */
export const asksRankToo = (turns: readonly Turn[]): boolean =>
  asked(turns).some((text) => {
    const questions = questionsIn(text);
    return (
      questions.length > 1 && questions.some((one) => ranksSomething(one) && MOST.test(flat(one)))
    );
  });
/** The question of a text that asks for the first of several, while the plan has only one line. Null if it has an answer. */
export function rankLeftOut(plan: Plan, turns: readonly Turn[]): string | null {
  if (plan.kind !== "summary" || plan.groupBy.length > 0) return null;
  // The highest single amount is a line of its own.
  if (plan.measures.some(({ op }) => op === "max" || op === "min")) return null;
  for (const text of asked(turns)) {
    const questions = questionsIn(text);
    if (questions.length < 2) continue;
    const found = questions.find((one) => ranksSomething(one) && MOST.test(flat(one)));
    if (found) return found;
  }
  return null;
}

/** How much it was, as a question of its own beside another one. Then that comes first. */
const HOW_MUCH = whole(
  "how much|how many|what (?:is|was|were|s) (?:my |our |the )?(?:total|sum)|total|كام|قد ايه|(?:ال)?اجمالي|kam|2ad eh",
);
export function asksTotalFirst(turns: readonly Turn[]): boolean {
  return asked(turns).some((text) => {
    const [first = "", ...others] = questionsIn(text);
    return others.length > 0 && HOW_MUCH.test(flat(first)) && !ranksSomething(first);
  });
}

/** A question that gives somebody their own words back helps nobody. */
export function isEcho(question: string, turns: readonly Turn[]): boolean {
  const SMALL = new Set(
    "i you we me my your our should would could do did does is are the a an to of on in which what أنا انت انا".split(
      " ",
    ),
  );
  const wordsOf = (text: string) => wordsIn(flat(text)).filter((word) => !SMALL.has(word));
  const words = wordsOf(question);
  const said = new Set(asked(turns).flatMap(wordsOf));
  return words.length >= 2 && words.every((word) => said.has(word));
}
