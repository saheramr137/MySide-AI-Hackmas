import type {
  FocusContent,
  FocusMeasure,
  FocusPeriod,
  FocusView,
  GoalPeriod,
  Phrase,
} from "@myside/contracts";
import { isolated } from "../dataset-api/answer-words.js";
import { isWordFor, placeOf, spoken } from "../datasets/grounding.js";
import type { DatasetProfile, FieldProfile } from "../datasets/profile.js";
import { flat, wordsIn } from "../datasets/readings.js";
import { mentionsIn, tokensOf } from "../datasets/said.js";
import { publicWordsIn } from "../memory/public-words.js";
import {
  breakdownsIn,
  COUNT,
  aboutOf,
  dateIn,
  describeFocus,
  flagsIn,
  isSame,
  measureOf,
  measuresIn,
  shortName,
  unitOf,
} from "./measures.js";
import {
  changedBy,
  CODES,
  coverageSaid,
  END,
  isByHowMuch,
  isFlagging,
  limitIn,
  layoutSaid,
  LIMIT,
  mainPeriod,
  MONEY,
  opSaid,
  PERIODS,
  placeOfOp,
  periodsSaidIn,
  rule,
  TARGET,
  VIEW_WORDS,
  viewSaid,
  WATCH_THIS,
  whatIfSaid,
  WHOLE,
  withoutFlags,
  withoutOps,
  withoutPeriods,
} from "./words.js";

/*
 * What somebody says about themselves, in English: what matters to them, a target, how they like their answers, and the few things that they can ask
 * about it. It knows the words for caring, aiming and forgetting, and finds everything else among the names of their own columns. So it costs no
 * request to a model, works without one, and is the same every time. What it does not understand, it says so, or leaves to the model.
 */

export type ForgetWhat = FocusContent["kind"] | "all";

/** What a text asks for. Nothing in it is done before the person has confirmed it. */
export type Statement =
  | {
      kind: "remember";
      contents: FocusContent[];
      notes: Phrase[];
      /** Their own words that nobody has understood, or that are about something else. They are told, so that nothing is lost in silence. */
      left?: string[];
    }
  | { kind: "forget"; what: ForgetWhat[]; left?: string[] }
  /** Keep the answer that they see as the first one. */
  | { kind: "pin"; left?: string[] }
  /** Calculate it again with every new file. */
  | { kind: "watch" }
  /** Begin with this composition from now on. */
  | { kind: "layout"; view: FocusView }
  /** Show another composition now. Nothing is remembered. */
  | { kind: "view"; view: FocusView; whatIf: string | null; left?: string[] }
  | { kind: "show"; what: "goal" | "attention" | "memory"; left?: string[] }
  /** A word that fits several columns, with the whole text for each. */
  | { kind: "ask"; word: string; choices: { name: string; text: string }[] };

export interface Known {
  contents: readonly FocusContent[];
  /** Whether an answer is on the page that "this" can mean. */
  hasAnswer: boolean;
  /** The composition that they see. */
  view?: FocusView | null;
}

const SHOW_GOAL = rule(
  `how (?:am i|are we|is it|did i|did we) (?:doing|going|do)(?: \\S+){0,4}? (?:against|with|on|towards?|compared (?:to|with)|versus|vs)(?: \\S+){0,3}? (?:${TARGET}|${LIMIT})|(?:am i|are we) (?:on (?:track|target|pace)|going to (?:make|hit|reach) (?:my|our|the)(?: \\S+){0,2} (?:${TARGET}))|(?:did|have) (?:i|we) (?:hit|reach(?:ed)?|ma[dk]e|meet|met)(?: \\S+){0,3} (?:${TARGET})|how (?:far|close)(?: \\S+){0,6} (?:${TARGET})|(?:show|check)(?: me)?(?: \\S+){0,2} (?:${TARGET})(?: progress)?|(?:${TARGET}) progress`,
);
const SHOW_ATTENTION = rule(
  "what (?:should|do|must) (?:i|we) (?:need to )?(?:pay attention to|focus on|look (?:at|into)|watch(?: out for)?|know(?: about)?(?: today| now)?|worry about|do next)|what needs (?:my|our) attention|what matters (?:most )?(?:today|now|right now|this (?:week|month))|(?:brief|update) me|(?:my|show me (?:my|the)) briefing|what(?:'| i)?s (?:new|changed)(?: today)?|what did i miss|anything (?:i should|to) (?:know|watch)",
);
const SHOW_MEMORY = rule(
  "what do you (?:know|remember)(?: about (?:me|us))?|what have you (?:learned|learnt|remembered)(?: about (?:me|us))?|(?:show|list|see)(?: me)? (?:my|your|the) (?:memor(?:y|ies)|preferences|priorities)|my (?:preferences|memories)",
);
/*
 * Somebody who wants something forgotten asks for it: "forget my target", "please clear my preferences". In "show me clear charts", "where did sales drop
 * below the limit" and "reset my target to 350" the same words say something else. So the word has to begin a request, and what it is about has to follow.
 */
const ASKING =
  "(?:(?:please|now|just|also|then|and|but|so|no|ok(?:ay)?|actually|well|you can|let's|(?:can|could|would|will) you(?: please)?|(?:i|we)(?:'d| would)? (?:want|like|need)(?: you)? to)[\\s,]+)*";
const FORGET = new RegExp(
  `^${ASKING}(?:(?<sure>forget|delete|remove|erase|stop remembering)|(?<open>clear|drop|reset))\\s+(?<what>.+)$`,
  "iu",
);
/** "Clear my charts" asks for something, and "clear charts" says how charts should be. */
const OWNED =
  /^(?:about\s+)?(?:all|everything|my|our|the|this|that|these|those|what|your)(?![\p{L}\p{N}])/iu;
/** Where the thing that is meant ends: "the records over my limit" are records. */
const AFTER_IT =
  /(?<![\p{L}\p{N}])(?:over|under|above|below|beyond|from|in|on|by|with|without|than|where|when|against|to|into|at|across|between|past|outside|for|whose|who)(?![\p{L}\p{N}]).*$/iu;
const PIN = rule(
  "(?:make|set|keep|save|use|remember) (?:this|that|it)(?: (?:view|answer|chart|table|one|result))?(?: as)?(?: (?:my|the))?(?: (?:default|first|home|start(?:ing)?|main))(?: (?:view|page|screen|answer))?|(?:always )?(?:open|start) with (?:this|that|it)(?: (?:view|answer|one))?|pin (?:this|that|it)(?: (?:view|answer|chart|one))?|show (?:this|that|it)(?: \\S+)? first",
);
const REMEMBER_THIS =
  /^\s*(?:please\s+)?(?:remember|keep|save|note)\s+(?:this|that|it)(?:\s+(?:for (?:me|later|next time)|please))?\s*[.!]*\s*$/iu;

const PREFER =
  "i(?:'d| would)? (?:really |always )?(?:prefer|like|love|rather (?:have|see|get))|prefer|i (?:want|need)|(?:please )?(?:always )?(?:give|show|send) me|(?:please )?(?:always|keep)|my preference is";
const SHORT = rule(
  "(?:short|brief|concise|quick|crisp|terse|to the point|simple)(?:er)?(?:,? (?:and )?\\S+)? (?:answers?|replies|responses?|summar(?:y|ies)|sentences)|(?:answers?|replies|responses?) (?:short|brief|concise)|keep it (?:short|brief)",
);
const FULL = rule(
  "(?:long|full|detailed|complete|thorough)(?:er)? (?:answers?|replies|responses?|explanations?)|(?:more|all the) details?",
);
const CHARTS = rule("charts?|graphs?|visuals?|visuali[sz]ations?|pictures|plots?|diagrams?");
const TABLES = rule(
  "tables?|exact (?:numbers|figures)|plain numbers|raw numbers|spreadsheets?|lists of numbers",
);

/** The rules read no Arabic. They only know these words again, so that a wish with one of them is not passed over. */
const CHARTS_ARABIC =
  /(?<!\p{L})(?:ال|بال|ب|و)*(?:رسوم|رسومات|رسم|شارت|تشارت|جراف)\p{L}*(?:\s+(?:ال)?بياني\p{L}*)?/u;
const TABLES_ARABIC = /(?<!\p{L})(?:ال|بال|ب|و)*(?:جدول|جداول)\p{L}*/u;
const LENGTHS_ARABIC =
  /(?<!\p{L})(?:(?:ال|ب|و)*(?:إجابات|اجابات|ردود|كلام)\s+)?(?:ال|بال|ب|و)*(?:مختصر|قصير|موجز|مفصل|تفصيل|اختصار)\p{L}*/u;
/** What turns a way to see things around: "no charts", "easier than tables", "من غير جداول". */
const DENYING =
  /(?<!\p{L})(?:no|not(?!\s+(?:only|just))|without|never|instead\s+of|rather\s+than|than|over|hate|dislike|(?:don't|do\s+not|doesn't)(?:\s+\p{L}+)?|مش|من\s+غير|بدون|بلاش|بدل)\s+(?:\p{L}+\s+){0,2}$/iu;
/** Whether somebody does not want this, where their words stand in the text. A model can have quoted them without the "no" before them. */
export function isDenied(what: "charts" | "tables", said: string, text: string): boolean {
  const words = what === "charts" ? [CHARTS, CHARTS_ARABIC] : [TABLES, TABLES_ARABIC];
  const plain = text.replace(/[’‘]/g, "'");
  const from = Math.max(0, plain.toLowerCase().indexOf(said.replace(/[’‘]/g, "'").toLowerCase()));
  const places = words.flatMap((pattern) => {
    const match = pattern.exec(plain.slice(from));
    return match ? [from + match.index] : [];
  });
  return places.length > 0 && DENYING.test(plain.slice(0, Math.min(...places)));
}

/** Who cares about what. The first group is what matters, and the second what matters less. */
const CARES: readonly RegExp[] = [
  /(?:^|[^\p{L}])(?:i|we)(?:'m| am| are|'re)?\s+(?:really |mostly |mainly |only |always |usually )*(?:care|focus|worry|think|concentrate|look|interested|focused)(?:\s+(?:most|mostly|more|mainly|only|a lot|above all))?\s+(?:about|on|at|in|for)\s+(?<most>.+?)(?:\s*,?\s+(?:more than|rather than|over|than|before|ahead of|instead of|not so much)\s+(?<less>.+))?$/iu,
  /(?:^|[^\p{L}])(?:i|we)\s+(?:mostly |mainly |always |usually )*(?:track|follow|watch|monitor|prioriti[sz]e|value)\s+(?<most>.+?)(?:\s*,?\s+(?:more than|rather than|over|above|than|before)\s+(?<less>.+))?$/iu,
  /^(?:for me,?\s+|to me,?\s+)?(?<most>.+?)\s+(?:matters?|counts?)(?:\s+(?:the )?(?:most|more))?(?:\s+(?:to|for) (?:me|us))?(?:\s+(?:more )?than\s+(?<less>.+?))?(?:\s+(?:to|for) (?:me|us))?$/iu,
  /^(?:for me,?\s+|to me,?\s+)?(?<most>.+?)\s+(?:is|are)\s+(?:more|most|the most)\s+(?:important|valuable)(?:\s+(?:to|for) (?:me|us))?(?:\s+than\s+(?<less>.+?))?(?:\s+(?:to|for) (?:me|us))?$/iu,
  /^(?:my|our)\s+(?:main|key|top|first|biggest|most important|number one)?\s*(?:metrics?|numbers?|figures?|kpis?|priorit(?:y|ies)|focus)\s+(?:is|are)\s+(?<most>.+?)(?:\s*,?\s+(?:then|and then|followed by|before|over)\s+(?<less>.+))?$/iu,
  /^(?:please\s+)?(?:prioriti[sz]e|put)\s+(?<most>.+?)(?:\s+(?:first|over|above|before)(?:\s+(?<less>.+))?)?$/iu,
];
const BY =
  /\s*,?\s+(?:and\s+)?(?:(?:split|broken down|grouped|divided)\s+)?(?:by|per|for each|for every|across|in each)\s+(?<by>[^,]+?)$/iu;
const LOOKS_BY =
  /(?:^|[^\p{L}])(?:(?:i|we)\s+(?:\S+\s+){0,3}?(?:look at|see|view|compare|think in|break|split|want)(?:\s+(?:it|them|everything|things|data|numbers|down))*|(?:please\s+)?(?:always\s+)?(?:show|split|break|group)(?:\s+(?:me|it|them|everything|things|down|the (?:data|numbers)))*)\s+(?:by|per|for each|across)\s+(?<by>.+)$/iu;

const PERSONAL =
  /(?<![\p{L}\p{N}])(?:i|i'd|we|my|our|me|us|forget|delete|remove|clear|drop|erase|reset|remember|pin|brief|briefing|matters?|counts?|prioriti[sz]e|important|targets?|goals?|limits?|budgets?|keep|hold|stay|always|answers?|replies|charts?|tables?|attention|flag|highlight|mark|track|watch|follow|treat|means?|compare|complete|closed|final|finished|what if|suppose|imagine|changed?|changes|records|rows|timeline|trend|exceptions?|outliers|default|behind|difference|prefer|too|problem|what's|what is|anything|open|start|show)(?![\p{L}\p{N}])/iu;
/** Whether it is worth looking at the table to read this. Most questions about data are not about the person. */
export const mayBePersonal = (text: string) => PERSONAL.test(text.replace(/[’‘]/g, "'"));

const trimmed = (text: string) =>
  text
    .trim()
    .replace(
      /^(?:and|also|but|so|then|plus|hi|hello|hey|please|ok(?:ay)?|well|oh|by the way|remember(?: that)?|note that|know that|keep in mind(?: that)?)[\s,:]+/iu,
      "",
    )
    .replace(/[\s.!,;:]+$/u, "")
    .trim();
/** Sentences, and what "and" joins where a new thought begins. A point inside a number ends nothing. */
export const clausesOf = (text: string) =>
  text
    .replace(/[’‘]/g, "'")
    .split(
      /(?<=[^\d])[.!?;؟؛\n]+|[.!?;؟؛\n]+(?=\s|$)|,?\s+(?:and|but|then|so)\s+(?=(?:i|we|my|our|please|show|keep|always|the|prefer|want|need|like|tell|warn|alert|flag|highlight|track|compare|treat|use|split|group)\b)|\s*;\s*/iu,
    )
    .map(trimmed)
    .filter((one) => one !== "");

type Found =
  | { kind: "measure"; measure: FocusMeasure }
  | { kind: "several"; names: string[] }
  | { kind: "nothing" };

/** Words that stand for whatever was spoken of. */
const POINTING =
  /^(?:it|them|this|that|these|those|things?|stuff|everything|all|data|(?:the |my |our )?(?:data|numbers|figures|orders list|table))$/iu;
const FILLING = new Set(
  "the my our a an of in on total overall all most mostly mainly really much both also just numbers number figures figure amount amounts value values first second then level levels".split(
    " ",
  ),
);
/** A column with such a name cannot be told from a time that somebody speaks of. */
const TIME = new Set(
  "date dates day days week weeks month months quarter quarters year years time today end start".split(
    " ",
  ),
);
const COUNTS =
  /^(?:how many|(?:the )?(?:number|count|volume|amount) of)\b|\b(?:count|counts|volume)$/iu;

/** The column that a few words name: all of its name, or a word that is in no other. */
function measureNamed(words: string, profile: DatasetProfile): Found {
  const whole = wordsIn(flat(words));
  const said = whole.filter((word) => !FILLING.has(word));
  const own = profile.fields.filter((field) => measureOf(field) !== null);
  const telling = own.filter(({ name }) => placeOf(spoken(name), said) !== -1);
  // A column can be called "Amount". It is meant if nothing else is said.
  const all =
    telling.length > 0 || said.length > 0
      ? telling
      : own.filter(({ name }) => placeOf(spoken(name), whole) !== -1);
  const longest = Math.max(0, ...all.map(({ name }) => spoken(name).length));
  const exact = all.filter(({ name }) => spoken(name).length === longest);
  const part = own.filter(
    ({ name }) =>
      said.length > 0 && said.every((word) => spoken(name).some((one) => isWordFor(one, word))),
  );
  const found = exact.length > 0 ? exact : part;
  const [only, ...others] = found;
  if (only && others.length === 0) {
    const measure = measureOf(only);
    if (measure) return { kind: "measure", measure };
  }
  if (found.length > 1) {
    // "Sales" is in "Net Sales" and "Gross Sales". Whether it is one of them, only the person knows.
    return { kind: "several", names: found.map(({ name }) => name).slice(0, 4) };
  }
  if (COUNTS.test(words.trim()) || /^(?:records?|rows?|entries)$/iu.test(said.join(" ")))
    return { kind: "measure", measure: COUNT };
  return { kind: "nothing" };
}
function breakdownNamed(words: string, profile: DatasetProfile): FieldProfile | null {
  const said = wordsIn(flat(words)).filter(
    (word) => !FILLING.has(word) && word !== "each" && word !== "every",
  );
  if (said.length === 0) return null;
  const all = breakdownsIn(profile);
  const exact = all.filter(({ name }) => placeOf(spoken(name), said) !== -1);
  const part = all.filter(({ name }) =>
    said.every((word) => spoken(name).some((one) => isWordFor(one, word))),
  );
  const found = exact.length > 0 ? exact : part;
  return found.length === 1 ? (found[0] ?? null) : null;
}

/** "Profit, orders and margin". */
const listed = (text: string) =>
  text
    .split(/\s*(?:,|&|\+|\/|\band then\b|\bthen\b|\band\b|\bor\b|\bas well as\b)\s*/iu)
    .map((one) => one.trim())
    .filter((one) => one !== "");

const notFound = (word: string): Phrase => ({
  en: `I found no column for “${isolated(word)}”, so I left it out.`,
  ar: `مالقيتش عمود اسمه «${isolated(word)}»، فسبته.`,
});

/** "2026" alone is a year. "2,000" and "2000 EGP" are amounts, as nobody writes a year like that. */
function isYear(number: string, text: string): boolean {
  if (!/^(?:19|20)\d{2}$/.test(number)) return false;
  const [first, rest] = [number.slice(0, 1), number.slice(1)];
  return !new RegExp(
    `(?<!\\d)${first}[,٬]${rest}(?!\\d)|(?<!\\d)${number}\\s*${MONEY}|${MONEY}\\s*${number}(?!\\d)`,
    "iu",
  ).test(flat(text));
}

/** The amount in a sentence, without years and the numbers of columns. Null if there is none, or several. */
export function amountIn(text: string): string | null {
  // "150k a month" is an amount, and no length of time. Neither are "Q3" and "2026-09".
  const plain = PERIODS.reduce(
    (rest, [, words]) => rest.replace(rule(words), " "),
    withoutPeriods(text, undefined),
  );
  const tokens = tokensOf(flat(plain));
  const amounts = mentionsIn(tokens).flatMap(({ start, end, values }) => {
    if (isYear(tokens.slice(start, end).join(" "), text)) return [];
    // "5 million" is there as 5 as well. The largest is what was meant.
    const [largest] = [...values].toSorted((one, other) => Number(other) - Number(one));
    return largest !== undefined && Number(largest) > 0 ? [largest] : [];
  });
  const [only, ...others] = [...new Set(amounts)];
  return only !== undefined && others.length === 0 ? only : null;
}

/**
 * Reads a text. Null if it is no statement about the person, so that it is a question about the data, and if the model should read it: because it
 * is in another language, or because something in it was not understood and there is a model that could.
 */
export function readStatement(
  text: string,
  profile: DatasetProfile,
  known: Known,
  hasModel: boolean,
): Statement | null {
  const spoken_ = situationsIn(text, profile);
  if (spoken_.contents.length > 0) {
    const rest = spoken_.rest === "" ? null : readStatement(spoken_.rest, profile, known, false);
    const more = rest?.kind === "remember" ? rest : null;
    const left = more ? more.left : spoken_.rest === "" ? undefined : [spoken_.rest];
    return {
      ...{ kind: "remember", notes: more?.notes ?? [] },
      contents: onePerKind([...(more?.contents ?? []), ...spoken_.contents]),
      ...(left && left.length > 0 && { left }),
    };
  }
  // Names of columns can be in any language. The sentence around them has to be English.
  const around = profile.fields.reduce((rest, { name }) => rest.replaceAll(name, " "), text);
  if (/\p{Script=Arabic}/u.test(around)) return null;
  const whole = text.replace(/[’‘]/g, "'").trim();
  const plain = trimmed(whole).replace(/[?\s]+$/u, "");
  const layout = layoutSaid(plain);
  const own = layout && (layout.view ?? (known.hasAnswer ? null : known.view));
  if (own) return { kind: "layout", view: own };
  if (known.hasAnswer && WATCH_THIS.test(plain)) return { kind: "watch" };
  const ruleFor = (kind: "goal" | "flag") => {
    const one = known.contents.find((content) => content.kind === kind);
    return one?.kind === "goal" ? one.target : one?.kind === "flag" ? one.value : null;
  };
  const whatIf = whatIfSaid(whole.replace(/[?\s.!]+$/u, ""), amountIn, {
    goal: ruleFor("goal"),
    flag: ruleFor("flag"),
  });
  if (whatIf) return { kind: "view", view: whatIf.view, whatIf: whatIf.value };
  const view = viewSaid(plain);
  if (view) return { kind: "view", view, whatIf: null };
  /** What they say besides, which waits until this is settled. */
  const besides = (isMeant: (clause: string) => boolean) => {
    const left = clausesOf(whole).filter((clause) => !isMeant(clause));
    return left.length > 0 ? { left } : {};
  };
  const what = forgotten(whole);
  if (what.length > 0) {
    const isMeant = (clause: string) => forgotten(clause).length > 0 || goesOn(clause).length > 0;
    return { kind: "forget", what, ...besides(isMeant) };
  }
  if (known.hasAnswer && (PIN.test(whole) || REMEMBER_THIS.test(whole)))
    return { kind: "pin", ...besides((clause) => PIN.test(clause) || POINTING.test(clause)) };
  if (SHOW_MEMORY.test(whole)) return { kind: "show", what: "memory" };

  const read = gather(whole, profile, known, hasModel);
  if ("ask" in read) return read.ask;
  const { contents, notes, left, isEmpty } = read;
  if (isEmpty) {
    if (SHOW_GOAL.test(whole)) return { kind: "show", what: "goal" };
    if (SHOW_ATTENTION.test(whole)) return { kind: "show", what: "attention" };
    return null;
  }
  // A question, or something that nobody here understood. With a model, all of it is for the model.
  if (left.length > 0 && (hasModel || /\?\s*$/u.test(whole))) return null;
  return contents.length > 0
    ? {
        ...{ kind: "remember", contents: onePerKind(contents) },
        notes: [...notes, ...replacedIn(contents, profile)],
        ...(left.length > 0 && { left }),
      }
    : null;
}

/* What holds only in a situation */

const WHEN =
  "when(?:ever)?|if|before|after|while|during|ahead of|at the (?:end|start|beginning) of|(?:on|for)(?=\\s+(?:the|an?|my|our)(?!\\p{L}))";
const WHEN_FIRST = new RegExp(
  `^(?:please\\s+)?(?<when>(?:${WHEN})\\s+[^,]+?)\\s*(?:,\\s*|\\s+(?=(?:i (?:prefer|want|like|need)|use|show|give|open|keep|start|prefer|always)(?!\\p{L})))(?<wish>.+)$`,
  "iu",
);
const WHEN_LAST = new RegExp(`^(?<wish>.+?),?\\s+(?<when>(?:${WHEN})\\s+[^,]+)$`, "iu");
const WHEN_ARABIC =
  /^(?<when>(?:لما|قبل|بعد|أثناء|اثناء|خلال|لو|عند|وقت)\s+[^،,]+?)\s*[،,]\s*(?<wish>.+)$/u;
/** Words of a wish that say nothing more. */
const WISHING =
  /(?<!\p{L})(?:i|me|my|we|prefer|want|like|need|would|please|always|just|only|use|show|give|open|keep|start|begin|make|see|go|to|with|the|a|an|and|then|first|it|them|everything|answers?|numbers|figures|page|view|instead|of|in|be|و?(?:استخدم|وريني|عايز|عايزة|افتح|خلي|خليها|الإجابات|اجابات|إجابات)|و)(?!\p{L})/giu;
const SHORT_ARABIC = /(?<!\p{L})(?:ال|بال|ب|و)*(?:مختصر|قصير|موجز|اختصار)\p{L}*/u;
const FULL_ARABIC = /(?<!\p{L})(?:ال|بال|ب|و)*(?:مفصل|تفصيل|تفاصيل)\p{L}*/u;

/** "When I present to the board, use charts and short answers." What is no such sentence is left as it was said. */
function situationsIn(
  text: string,
  profile: DatasetProfile,
): { contents: Extract<FocusContent, { kind: "situation" }>[]; rest: string } {
  const contents: Extract<FocusContent, { kind: "situation" }>[] = [];
  const others: string[] = [];
  const sentences = text
    .replace(/[’‘]/g, "'")
    .split(/(?<=[^\d])[.!;؛\n]+|[.!;؛\n]+(?=\s|$)/u)
    .map((one) => trimmed(one))
    .filter((one) => one !== "");
  for (const sentence of sentences) {
    const found = /\?\s*$/u.test(sentence) ? null : situationOf(sentence);
    if (found) contents.push(found);
    else others.push(sentence);
  }
  return { contents, rest: others.join(". ") };

  function situationOf(sentence: string) {
    for (const pattern of [WHEN_FIRST, WHEN_LAST, WHEN_ARABIC]) {
      const { when = "", wish = "" } = pattern.exec(sentence)?.groups ?? {};
      if (when === "" || !isAboutThem(when)) continue;
      const then = wishedIn(wish);
      if (then && when.length >= 4 && when.length <= 120) {
        const said = when.charAt(0).toLowerCase() + when.slice(1);
        return { kind: "situation" as const, when: said, then };
      }
    }
    return null;
  }
  /** "When the delay is over an hour" is about records, and "before September" about a period. */
  function isAboutThem(when: string): boolean {
    if (amountIn(when) !== null || periodsSaidIn(when, dateIn(profile)?.range).length > 0)
      return false;
    // Another wish in it is another thought, and not a part of the situation.
    if ([CHARTS, TABLES, SHORT, FULL].some((one) => one.test(when))) return false;
    return (
      /(?<!\p{L})(?:i|i'm|we|we're|my|our)(?!\p{L})/iu.test(when) ||
      (/\p{Script=Arabic}/u.test(when) && /^(?:لما|لو)\s+(?:أ|ا|ن|ب|ه)/u.test(when)) ||
      publicWordsIn(when).length > 0
    );
  }
  /** All of the wish has to be understood. Otherwise somebody would believe that the rest holds as well. */
  function wishedIn(wish: string): Extract<FocusContent, { kind: "situation" }>["then"] | null {
    let rest = wish;
    const take = (pattern: RegExp) => {
      const match = pattern.exec(rest);
      if (match) rest = rest.replace(match[0], " ");
      return match !== null;
    };
    const [main, place] = withoutBy(rest);
    const named = place === null ? null : breakdownNamed(place, profile);
    // "By bed and I track income" is more than a division.
    const isAll = named && wordsIn(flat(place ?? "")).length <= spoken(named.name).length;
    const by = isAll ? named : null;
    if (by) rest = main;
    const isShort = take(SHORT) || take(SHORT_ARABIC);
    const isFull = !isShort && (take(FULL) || take(FULL_ARABIC));
    const [charts, tables] = [
      [CHARTS, CHARTS_ARABIC],
      [TABLES, TABLES_ARABIC],
    ].map((patterns) => patterns.some((one) => one.test(rest)));
    // "Tables instead of charts" names both, and only one of them is meant.
    if (charts && tables) return null;
    if (charts && isDenied("charts", rest, rest)) return null;
    if (tables && isDenied("tables", rest, rest)) return null;
    for (const one of [CHARTS, CHARTS_ARABIC, TABLES, TABLES_ARABIC]) while (take(one));
    const view = VIEW_WORDS.find(([, words]) => rule(words).test(rest));
    if (view) take(rule(view[1]));
    if (/[\p{L}\p{N}]/u.test(rest.replace(WISHING, " ").replace(WISHING, " "))) return null;
    const then = {
      ...(view && { view: view[0] }),
      ...(charts && { prefer: "charts" as const }),
      ...(tables && { prefer: "tables" as const }),
      ...(isShort && { length: "short" as const }),
      ...(isFull && { length: "full" as const }),
      ...(by && { by: by.name }),
    };
    return Object.keys(then).length > 0 ? then : null;
  }
}

/** What the rules have read of a text, thought by thought. */
export interface Thoughts {
  contents: FocusContent[];
  notes: Phrase[];
  /** The thoughts that they have read completely, and those that are left for somebody else. */
  read: string[];
  left: string[];
  /** Of a thought that is left, the words for which there is no column. */
  unknown: ReadonlyMap<string, readonly string[]>;
  /** Of those that are left: "compare performance by room". It says how they look at things, if the rest of the text is about them. */
  habits: readonly { clause: string; field: string }[];
  /** They have found nothing about the person. */
  isEmpty: boolean;
}

/**
 * The same reading beside a model: what the rules read completely, they read right, and the same every time. Only the rest is taken from the model.
 * Null for a text that they cannot read at all.
 */
export function readThoughts(text: string, profile: DatasetProfile, known: Known): Thoughts | null {
  const around = profile.fields.reduce((rest, { name }) => rest.replaceAll(name, " "), text);
  if (/\p{Script=Arabic}/u.test(around)) return null;
  const read = gather(text.replace(/[’‘]/g, "'").trim(), profile, known, true);
  return "ask" in read ? null : read;
}

function gather(
  whole: string,
  profile: DatasetProfile,
  known: Known,
  /** Somebody else can read what is not understood here. So a thought counts only if all of it was. */
  hasModel: boolean,
): Thoughts | { ask: Extract<Statement, { kind: "ask" }> } {
  const range = dateIn(profile)?.range;
  const contents: FocusContent[] = [];
  const notes: Phrase[] = [];
  const unknown: string[] = [];
  const measures: FocusMeasure[] = [];
  const goals: { clause: string; measure: FocusMeasure | null }[] = [];
  const done: string[] = [];
  const left: string[] = [];
  const open = new Map<string, readonly string[]>();
  /** "Compare performance by room" can be a question for now, or how they look at things. What they say besides tells which. */
  const habits: { clause: string; field: string }[] = [];
  /** The rule of the thought right before. "… and group them by room" is about its records. */
  let rule_: FocusContent | undefined;
  const placed: { rule: FocusContent; field: string; clause: string }[] = [];
  /** What they call a column, said before or in this text: "delivery duration" for "Days". */
  const meanings = known.contents.flatMap((one) => (one.kind === "meaning" ? [one] : []));

  const clauses = clausesOf(whole);
  for (const clause of clauses) {
    const meaning = meaningIn(clause);
    if (meaning) meanings.push(meaning);
  }
  for (const clause of clauses) {
    const habit = habitIn(clause);
    if (habit) {
      if (rule_?.kind === "flag" && rule_.by === null && THEM.test(clause))
        placed.push({ rule: rule_, field: habit, clause });
      else habits.push({ clause, field: habit });
      continue;
    }
    rule_ = undefined;
    const before = [contents, measures, goals, unknown].map((list) => list.length);
    const read = readClause(clause);
    if (read !== null && read !== true) return read;
    const lost = read === true ? lostIn(clause, before) : [];
    const isWhole =
      read === true && (!hasModel || (unknown.length === before[3] && lost.length === 0));
    if (isWhole) {
      done.push(clause);
      rule_ = contents.slice(before[0]).find(({ kind }) => kind === "flag");
    }
    // A note already names the word that no column stands for.
    else if (hasModel || unknown.length === before[3]) left.push(clause);
    if (!hasModel) left.push(...lost);
    if (isWhole || !hasModel) continue;
    open.set(clause, unknown.slice(before[3]));
    [contents, measures, goals, unknown].forEach((list, index) => {
      list.length = before[index] ?? 0;
    });
  }
  const isEmpty = contents.length === 0 && measures.length === 0 && goals.length === 0;
  for (const { rule: own, field, clause } of placed) {
    const at = contents.indexOf(own);
    if (own.kind === "flag" && at !== -1) contents[at] = { ...own, by: field };
    done.push(clause);
  }
  for (const { clause, field } of habits) {
    (isEmpty ? left : done).push(clause);
    if (!isEmpty) contents.push({ kind: "breakdown", field });
  }

  if (measures.length > 0) {
    contents.unshift({ kind: "metrics", measures: measures.slice(0, MOST_MEASURES) });
    notes.push(...tooMany(measures, profile));
  }
  for (const { clause, measure } of goals) {
    const earlier = known.contents.flatMap((one) => (one.kind === "goal" ? [one] : []));
    const about =
      measure ??
      measures[0] ??
      earlier[0]?.measure ??
      known.contents.flatMap((one) => (one.kind === "metrics" ? one.measures : []))[0];
    const before = earlier.find((one) => about && isSame(one.measure, about));
    const target = isByHowMuch(clause)
      ? changedBy(clause, before?.target ?? null, amountIn)
      : amountIn(clause);
    if (hasModel && (!about || target === null)) {
      // They have said how much and not of what, or the other way round. A model may know what they call it.
      done.splice(done.indexOf(clause), 1);
      left.push(clause);
      continue;
    }
    if (!about && target !== null) {
      // Without a model they can choose.
      const names = measuresIn(profile).flatMap(({ field }) => (field === null ? [] : [field]));
      const aim = rule(`${TARGET}|${LIMIT}`).exec(clause)?.[0];
      if (names.length > 0 && aim) {
        const choices = names.slice(0, 4).map((name) => ({
          name,
          text: whole.replace(clause, () =>
            clause.replace(aim, () => `${spokenName(name)} ${aim}`),
          ),
        }));
        return { ask: { kind: "ask", word: aim, choices } };
      }
    }
    if (!about || target === null) {
      notes.push({
        en: about
          ? "I did not understand the amount of the target."
          : "I do not know yet what the target is for.",
        ar: about ? "مافهمتش رقم الهدف." : "مش عارف الهدف ده بتاع إيه.",
      });
      continue;
    }
    const said = mainPeriod(clause, range);
    const length = PERIODS.find(([, words]) => rule(words).test(clause))?.[0];
    const every = length ?? said?.every ?? before?.every ?? "month";
    // "A monthly target for 2026" names no month. Which one is asked on the card, and not guessed.
    const period: FocusPeriod | undefined =
      said && (said.period.kind !== "fixed" || said.every === every)
        ? said.period
        : // Another amount does not let go of a month that they have chosen.
          before?.every === every
          ? before.period
          : undefined;
    if (said && !period && said.period.kind === "fixed") {
      notes.push(withTheLatest(every));
    }
    const isLimit =
      rule(`${LIMIT}|at most|no more than|not more than|under|below|less than|max(?:imum)?`).test(
        clause,
      ) ||
      (before?.isLimit === true && !rule("at least|more than|above|over").test(clause));
    const wrong = otherCurrency(clause, unitOf(profile, about));
    if (wrong) notes.push(wrong);
    contents.push({
      ...{ kind: "goal", measure: about, target, every, isLimit },
      ...(period && { period }),
    });
  }
  notes.push(...unknown.map(notFound));
  return {
    contents,
    notes,
    read: done,
    left,
    unknown: open,
    habits: isEmpty ? habits : [],
    isEmpty,
  };

  /** What a thought names and nothing that was read is about. */
  function lostIn(
    clause: string,
    [firstContent = 0, , firstGoal = 0]: readonly number[],
  ): string[] {
    const all = [...measures, ...goals.flatMap(({ measure }) => measure ?? [])];
    const hasAmount = contents
      .slice(firstContent)
      .some(({ kind }) => ["flag", "meaning", "coverage"].includes(kind));
    const isAmountLost = goals.length === firstGoal && !hasAmount && amountIn(clause) !== null;
    return [
      ...passedOver(clause, [...contents, { kind: "metrics", measures: all }], profile),
      ...(isAmountLost ? [clause] : []),
    ];
  }

  /** The division in "compare monthly performance by room". Null if it names an amount, a number or a period, because then it asks for that one. */
  function habitIn(clause: string): string | null {
    const { what = "", by = "" } = HABIT.exec(clause)?.groups ?? {};
    const isOpenTalk =
      what !== "" &&
      amountIn(clause) === null &&
      periodsSaidIn(clause, range).length === 0 &&
      measureIn(what).kind === "nothing";
    return isOpenTalk ? (breakdownNamed(by, profile)?.name ?? null) : null;
  }

  /** What one part of the text says. Null if it says nothing about the person. */
  function readClause(clause: string): true | { ask: Extract<Statement, { kind: "ask" }> } | null {
    let isRead = false;
    const meaning = meaningIn(clause);
    if (meaning) return Boolean(contents.push(meaning)) || null;
    const coverage = coverageIn(clause);
    if (coverage) return Boolean(contents.push(coverage)) || null;
    if (isFlagging(clause)) return readFlag(clause);
    const against = COMPARES_BY.exec(clause)?.groups;
    if (against) {
      const isPlaced = against.by === undefined || breakdownOf(against.by);
      if (isPlaced) return true;
    }
    if (isGoal(clause)) {
      const about = withoutPeriods(renamed(clause), range)
        .replace(/\d[\d.,]*\s*(?:k|m|thousand|million)?/giu, " ")
        .replace(rule(`${TARGET}|${LIMIT}|monthly|quarterly|yearly|annual(?:ly)?`), " ");
      const found = measureIn(about);
      if (found.kind === "several") return asking(found.names, clause);
      goals.push({ clause, measure: found.kind === "measure" ? found.measure : null });
      // "…, split by bed".
      const [, place] = withoutBy(clause);
      divideBy(place);
      return true;
    }
    if (
      new RegExp(`^(?:${PREFER})`, "iu").test(clause) ||
      /^(?:short|brief|concise|quick|detailed|full|long|charts?|tables?)/iu.test(clause)
    ) {
      if (SHORT.test(clause)) isRead = Boolean(contents.push({ kind: "answers", length: "short" }));
      else if (FULL.test(clause))
        isRead = Boolean(contents.push({ kind: "answers", length: "full" }));
      const isPlain =
        /^(?:i(?:'d| would)? (?:really |always )?(?:prefer|like|love|rather)|(?:please )?always|my preference)/iu.test(
          clause,
        );
      // "I want charts" can be a wish for now. Beside another preference, or said as one, it is for always.
      if (isRead || isPlain) {
        const rest = clause.replace(SHORT, " ").replace(FULL, " ");
        const [charts, tables] = [rest.search(CHARTS), rest.search(TABLES)];
        if (charts !== -1 || tables !== -1) {
          const isFirst = tables === -1 || (charts !== -1 && charts < tables);
          const [first, other] = isFirst
            ? (["charts", "tables"] as const)
            : (["tables", "charts"] as const);
          contents.push({ kind: "look", prefer: isDenied(first, rest, rest) ? other : first });
          isRead = true;
        }
      }
      // "I prefer charts by room" says by what as well.
      const [, place] = withoutBy(clause);
      if (isRead) divideBy(place);
      if (isRead) return true;
    }
    const cares = CARES.map((one) => one.exec(clause)).find((match) => match !== null);
    if (cares?.groups) {
      const { most = "", less = "" } = cares.groups;
      // "I look at profit before December" compares nothing.
      if (less !== "" && periodsSaidIn(less, range).length > 0) return null;
      const [main, place] = withoutBy(most);
      const [rest, second] = withoutBy(less);
      const wanted: FocusMeasure[] = [];
      const missing: string[] = [];
      for (const words of [...listed(main), ...listed(rest)]) {
        if (POINTING.test(words)) continue;
        const found = measureNamed(words, profile);
        if (found.kind === "several") return asking(found.names, words);
        if (found.kind === "measure") wanted.push(found.measure);
        // "I care about branches" says by what somebody looks at things. "Sales" in "Sales Channel" does not.
        else if (!isWholeBreakdown(words) || !breakdownOf(words)) missing.push(words);
      }
      const isPlaced = [place, second].map(divideBy).some(Boolean);
      if (wanted.length > 0) {
        measures.push(...wanted.filter((one) => !measures.some((other) => isSame(one, other))));
        unknown.push(...missing);
        return true;
      }
      const [first] = missing;
      if (first !== undefined && isAboutSelf(clause)) {
        // A model may know what they call it. Without one they can pick what there is.
        if (hasModel) return null;
        const names = measuresIn(profile).flatMap(({ field }) => (field === null ? [] : [field]));
        return names.length > 0 ? asking(names.slice(0, 4), first) : null;
      }
      if (isPlaced) return true;
    }
    const looks = LOOKS_BY.exec(clause)?.groups?.by;
    const isPlaced = looks !== undefined && isAboutSelf(clause) && breakdownOf(looks);
    // An amount that nobody here has understood must not disappear behind what was.
    return isPlaced && amountIn(clause) === null ? true : null;
  }

  /** The words that stand for a column, as the table writes it. */
  function renamed(text: string): string {
    return meanings.reduce((rest, { field, means }) => {
      const words = wordsIn(means);
      const last = words.at(-1) ?? means;
      const isOwn = profile.fields.some(({ name }) => placeOf([flat(last)], spoken(name)) !== -1);
      const whole_ = words.map(escaped).join("\\s+");
      const patterns = isOwn || words.length < 2 ? [whole_] : [whole_, escaped(last)];
      return patterns.reduce(
        (all, one) => all.replace(new RegExp(`${WHOLE}${one}(?:s|es)?${END}`, "giu"), () => field),
        rest,
      );
    }, text);
  }

  /** "Treat Days as delivery duration", "by duration I mean Days". */
  function meaningIn(clause: string): Extract<FocusContent, { kind: "meaning" }> | null {
    const { field: first, means: second } =
      MEANS.map((one) => one.exec(clause)?.groups).find((groups) => groups !== undefined) ?? {};
    if (!first || !second || periodsSaidIn(first, range).length > 0) return null;
    const named = (words: string) => columnNamed(words, profile);
    const [field, other] = [named(first), named(second)];
    const means = (field ? second : first).replace(/^(?:the|a|an|our|my)\s+/iu, "").trim();
    const name = field ?? other;
    return name && means.length > 0 && means.length <= 60 && !(field && other)
      ? { kind: "meaning", field: name, means }
      : null;
  }

  function coverageIn(clause: string): Extract<FocusContent, { kind: "coverage" }> | null {
    const said = coverageSaid(clause);
    const periods = said ? periodsSaidIn(clause, range) : [];
    const ends = periods.flatMap(({ period }) => (period.kind === "fixed" ? [period.to] : []));
    const last = ends.toSorted().at(-1);
    if (!said || !last) return null;
    return said.isComplete
      ? { kind: "coverage", through: last, open: null }
      : { kind: "coverage", through: null, open: last };
  }

  /** "Flag September durations over four days by source". */
  function readFlag(clause: string): true | { ask: Extract<Statement, { kind: "ask" }> } | null {
    const own = renamed(clause);
    const op = opSaid(own);
    if (!op || limitIn(own, "", amountIn) === null) return null;
    const [about, place] = withoutBy(own.replace(/[.!]+$/u, ""));
    const words = withoutOps(withoutFlags(withoutPeriods(about, range)));
    const candidates = flagsIn(profile).map(({ name }) => name);
    const said = wordsIn(flat(words));
    const named = candidates.filter((name) => placeOf(spoken(name), said) !== -1);
    const partly = candidates.filter((name) =>
      said.some(
        (word) =>
          word.length >= 3 &&
          !FILLING.has(word) &&
          spoken(name).some((one) => isWordFor(one, word)),
      ),
    );
    const longest = Math.max(0, ...named.map((name) => spoken(name).length));
    const exact = named.filter((name) => spoken(name).length === longest);
    // In "passengers by gate and delays over 30" the limit is for the delays: the word right before it says what it is for.
    const before = wordsIn(flat(own.slice(0, placeOfOp(own)))).filter(
      (word) => !FILLING.has(word) && !["is", "are", "was", "were", "that", "with"].includes(word),
    );
    const last = before.at(-1) ?? "";
    const isLast = (name: string) =>
      last.length >= 3 && spoken(name).some((one) => one.length >= 3 && isWordFor(one, last));
    const nearest = [...new Set([...named, ...partly])].filter(isLast);
    const found =
      nearest.length > 0
        ? nearest.filter(
            (name) => exact.includes(name) || !nearest.some((one) => exact.includes(one)),
          )
        : exact.length > 0
          ? exact
          : partly.length > 0
            ? partly
            : candidates;
    const [field, ...others] = found;
    if (!field) return null;
    if (others.length > 0)
      return hasModel && partly.length === 0 ? null : askingFor(found.slice(0, 4), clause);
    const value = limitIn(own, field, amountIn);
    if (value === null) return null;
    const by = place === null ? null : breakdownNamed(place, profile);
    if (place !== null && !by) unknown.push(place);
    const period = mainPeriod(own, range);
    const wrong = otherCurrency(clause, unitOf(profile, { op: "sum", field }));
    if (wrong) notes.push(wrong);
    contents.push({
      ...{ kind: "flag", field, op, value, by: by?.name ?? null },
      every: period?.every ?? "month",
      period: period?.period ?? { kind: "latest" },
    });
    return true;
  }
  /** Which column the limit is for. Each choice is the whole sentence with its name in it. */
  function askingFor(
    names: string[],
    clause: string,
  ): { ask: Extract<Statement, { kind: "ask" }> } {
    const verb = /^\s*(?:\p{L}+\s+(?:me\s+(?:about|when|if|to|of)\s+)?)/u.exec(clause)?.[0] ?? "";
    const rest = clause
      .slice(verb.length)
      .replace(/^(?:anything|everything|any|all|the|records?|rows?|values?)\s+/iu, "");
    const choices = names.map((name) => ({
      name,
      text: whole.replace(clause, () => `${verb}${spokenName(name)} ${rest}`),
    }));
    return { ask: { kind: "ask", word: rest.slice(0, 60), choices } };
  }

  /** The division of a thought that is about something else as well. One that no column stands for is told. In "by month" it is a time. */
  function divideBy(words: string | null): boolean {
    if (words === null) return false;
    const isTime = (said: string) =>
      /\d/.test(said) ||
      wordsIn(flat(withoutPeriods(said, range))).every(
        (word) => FILLING.has(word) || TIME.has(word),
      );
    const field = breakdownNamed(words, profile);
    if (field && breakdownOf(words)) {
      // Of "by city and by planet", the planet.
      const others = listed(words)
        .map((one) => one.replace(/^(?:by|per|for each|for every|across)\s+/iu, ""))
        .filter((one) => !breakdownNamed(one, profile) && !isTime(one))
        .filter((one) => placeOf(wordsIn(flat(one)), spoken(field.name)) === -1);
      unknown.push(...others);
      return true;
    }
    if (!isTime(words)) unknown.push(words);
    return false;
  }
  function breakdownOf(words: string): boolean {
    const field = breakdownNamed(words, profile);
    if (field) contents.push({ kind: "breakdown", field: field.name });
    return field !== null;
  }
  function isWholeBreakdown(words: string): boolean {
    const said = wordsIn(flat(words)).filter((word) => !FILLING.has(word));
    return breakdownsIn(profile).some(({ name }) => placeOf(spoken(name), said) !== -1);
  }
  /** A name somewhere in a longer text, the longest first. */
  function measureIn(words: string): Found {
    const said = wordsIn(flat(words));
    const all = measuresIn(profile).flatMap(({ field }) => (field === null ? [] : [field]));
    const isTelling = (name: string) => !spoken(name).every((word) => FILLING.has(word));
    const there = all.filter((name) => placeOf(spoken(name), said) !== -1);
    const telling = there.filter(isTelling);
    const named = telling.length > 0 ? telling : there;
    const longest = Math.max(0, ...named.map((name) => spoken(name).length));
    const [only, ...others] = named.filter((name) => spoken(name).length === longest);
    const field = profile.fields.find(({ name }) => name === only);
    const own = field && others.length === 0 ? measureOf(field) : null;
    if (own) return { kind: "measure", measure: own };
    const parts = said
      .filter((word) => word.length >= 3 && !FILLING.has(word) && !AIMING.has(word))
      .map((word) => measureNamed(word, profile));
    return (
      parts.find(({ kind }) => kind === "measure") ??
      parts.find(({ kind }) => kind === "several") ?? { kind: "nothing" }
    );
  }
  function asking(names: string[], words: string): { ask: Extract<Statement, { kind: "ask" }> } {
    const shared =
      wordsIn(words).find((word) =>
        names.every((name) => spoken(name).some((one) => isWordFor(one, flat(word)))),
      ) ?? words;
    const choices = names.map((name) => ({
      name,
      text: whole.replace(
        new RegExp(`${WHOLE}${shared.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")}${END}`, "iu"),
        () => spokenName(name),
      ),
    }));
    return { ask: { kind: "ask", word: shared, choices } };
  }
}

const EVERY_WORD: Record<GoalPeriod, string> = {
  month: "monthly",
  quarter: "quarterly",
  year: "yearly",
};
/** "A quarterly target for May" is about a quarter. */
export const withTheLatest = (every: GoalPeriod): Phrase => ({
  en: `A ${EVERY_WORD[every]} target is about one ${every}, so it goes with the latest one. You can pick another under Edit.`,
  ar: "الهدف ده عن فترة واحدة، فهيمشي مع آخر واحدة. ممكن تختار غيرها من «تعديل».",
});

/** As many as a page can follow. */
export const MOST_MEASURES = 4;
export function tooMany(measures: readonly FocusMeasure[], profile: DatasetProfile): Phrase[] {
  const rest = measures.slice(MOST_MEASURES);
  if (rest.length === 0) return [];
  const names = rest.map((measure) => shortName(measure, profile));
  return [
    {
      en: `I can follow ${MOST_MEASURES} amounts at once, so I left out ${names.map(({ en }) => en).join(", ")}.`,
      ar: `أقدر أتابع ${MOST_MEASURES} أرقام بس مع بعض، فسبت ${names.map(({ ar }) => ar).join("، ")}.`,
    },
  ];
}

const MEANS: readonly RegExp[] = [
  /^(?:by|when i say|when we say)\s+(?<means>.+?),?\s+(?:i|we)\s+mean\s+(?<field>.+)$/iu,
  /^(?:please\s+)?(?:treat|read|interpret|understand|count|consider|think of|use)\s+(?<field>.+?)\s+as\s+(?:the\s+|our\s+|my\s+)?(?<means>\p{L}.*)$/iu,
  /^(?:the\s+)?(?<field>.+?)\s+(?:means?|stands? for|refers? to)\s+(?:the\s+|our\s+|my\s+)?(?<means>\p{L}.*)$/iu,
  /^(?:we|i)\s+call\s+(?:the\s+)?(?<field>.+?)\s+(?:our\s+|the\s+)?(?<means>\p{L}+(?:\s\p{L}+){0,3})$/iu,
];
/** "Compare with August by source" says only by what, because the page compares anyway. */
const COMPARES_BY =
  /^(?:please\s+)?compare(?:\s+(?:it|that|this|them|everything))?(?:\s+(?:with|to|against)\s+(?:the\s+)?(?<when>[^,]+?))?(?:\s*,?\s+(?:by|per|for each|across)\s+(?<by>[^,]+))?$/iu;
/** What was spoken of right before. */
export const THEM = /(?<!\p{L})(?:them|those|these|it)(?!\p{L})/iu;
/** "Compare monthly performance by room". */
const HABIT =
  /^(?:please\s+)?(?:always\s+)?(?:compare|split|break down|group|look at|count(?=\s+(?:them|those|these)\s))\s+(?<what>.+?)\s*,?\s+(?:by|per|for each|across)\s+(?<by>[^,]+)$/iu;
const escaped = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");

/** The one column whose name these words are, whatever it holds. */
function columnNamed(words: string, { fields }: DatasetProfile): string | null {
  const said = wordsIn(flat(words)).filter((word) => !["the", "column", "field"].includes(word));
  const exact = fields.filter(
    ({ name }) => spoken(name).length === said.length && placeOf(spoken(name), said) === 0,
  );
  return exact.length === 1 ? (exact[0]?.name ?? null) : null;
}

/** Without a unit in brackets, which nobody says. */
const spokenName = (name: string) => name.replace(/\s*[([][^)\]]*[)\]]\s*$/u, "") || name;
const AIMING = new Set(
  "want need reach hit make get earn keep stay track follow watch monitor against target goal month quarter year egp usd per every each least more than most under below above".split(
    " ",
  ),
);
const isAboutSelf = (clause: string) =>
  /(?:^|[^\p{L}])(?:i|we|my|our|me|us|always|matters?)(?![\p{L}])/iu.test(clause);

function isGoal(clause: string): boolean {
  if (amountIn(clause) === null) return false;
  return (
    rule(`${TARGET}|${LIMIT}`).test(clause) ||
    /(?:^|[^\p{L}])(?:i|we)\s+(?:want|need|have|plan|hope|aim|would like|'d like)\s+(?:to\s+)?(?:reach|hit|make|get|earn|have|keep|stay|sell|bring|achieve|do)(?![\p{L}])/iu.test(
      clause,
    ) ||
    // "I need September's contribution to reach 300".
    /(?:^|[^\p{L}])(?:i|we)(?:\s+(?:want|need|expect|would like)|'d like)\s.+\s(?:to\s+(?:reach|hit|be|get to|come to|make|exceed|stay|total)|at least|at most|under|below)(?![\p{L}])/iu.test(
      clause,
    ) ||
    /^(?:(?:i|we) (?:want|need) to )?(?:keep|hold|stay|limit)\s.*(?:under|below|within|at most|no more than|to)\s/iu.test(
      clause,
    )
  );
}

function withoutBy(text: string): [rest: string, by: string | null] {
  const by = BY.exec(text)?.groups?.by ?? null;
  return by === null ? [text, null] : [text.replace(BY, ""), by];
}

/** What stands behind "more than", "before" and the like. Whoever names two things has said something about both. */
const THAN =
  /(?<!\p{L})(?:more(?:\s+\p{L}+)?|rather|other|important)\s+(?:\p{L}+\s+){0,4}?than\s+(?<en>.+)$|(?<!\p{L})(?:before|ahead of|over|above)\s+(?<first>.+)$|(?<!\p{L})(?:[أا]هم|[أا]كتر|[أا]كثر|[أا]غلى)(?!\p{L}).*?(?<!\p{L})من\s+(?<ar>.+)$|(?<!\p{L})قبل\s+(?<before>.+)$/iu;
export function comparedWith(text: string): string | null {
  const { en, first, ar, before } = THAN.exec(text)?.groups ?? {};
  const words = (en ?? first ?? ar ?? before)?.split(/[,;:،؛.]/u)[0];
  return words?.replace(/\s+(?:to|for) (?:me|us)$/iu, "").trim() || null;
}

/** The columns that a part of a statement is about. */
function columnsOf(content: FocusContent): (string | null)[] {
  switch (content.kind) {
    case "metrics":
      return content.measures.map(({ field }) => field);
    case "goal":
      return [content.measure.field];
    case "flag":
      return [content.field, content.by];
    case "breakdown":
    case "meaning":
      return [content.field];
    default:
      return [];
  }
}

/**
 * What these words name, although nothing of a statement is about it: a column, or a way to see things. So "charts by room" is not taken for "charts".
 */
export function passedOver(
  text: string,
  contents: readonly FocusContent[],
  { fields }: DatasetProfile,
): string[] {
  const has = (kind: FocusContent["kind"]) => contents.some((one) => one.kind === kind);
  const used = new Set(contents.flatMap(columnsOf));
  const words = wordsIn(flat(text));
  const named = fields
    .map(({ name }) => name)
    .filter(
      (name) =>
        placeOf(spoken(name), words) !== -1 &&
        !spoken(name).every((word) => FILLING.has(word) || TIME.has(word)),
    );
  // "Sales" inside of "Net Sales" is not another column.
  const own = named.filter(
    (name) => !named.some((other) => other !== name && placeOf(spoken(name), spoken(other)) !== -1),
  );
  const likings = [
    ...(has("look") ? [] : [CHARTS, TABLES, CHARTS_ARABIC, TABLES_ARABIC]),
    ...(has("answers") ? [] : [SHORT, FULL, LENGTHS_ARABIC]),
  ].flatMap((pattern) => pattern.exec(text)?.[0]?.trim() ?? []);
  return [...own.filter((name) => !used.has(name)).map(spokenName), ...likings];
}

/** The numbers in these words, without years and other periods. Each has everything that it can mean: "15 minutes" is a quarter of an hour as well. */
export function amountsSaid(
  text: string,
  profile: DatasetProfile,
): { words: string; values: ReadonlySet<string> }[] {
  const tokens = tokensOf(flat(withoutPeriods(text, dateIn(profile)?.range)));
  return mentionsIn(tokens).flatMap(({ start, end, values }) => {
    const words = tokens.slice(start, end).join(" ");
    return isYear(words, text) ? [] : [{ words, values: new Set(values) }];
  });
}

/** The last one of each kind counts, and every goal. */
export function onePerKind(contents: readonly FocusContent[]): FocusContent[] {
  const byKind = new Map<string, FocusContent>();
  for (const one of contents) {
    byKind.set(
      ["goal", "flag", "meaning", "situation"].includes(one.kind) ? aboutOf(one) : one.kind,
      one,
    );
  }
  return [...byKind.values()];
}

/** What they have said in two ways. Only one can count, so the other one is told. */
export function replacedIn(contents: readonly FocusContent[], profile: DatasetProfile): Phrase[] {
  const kept = onePerKind(contents).map((one) => describeFocus(one, profile));
  const told = contents.map((one) => describeFocus(one, profile));
  return told
    .filter(({ en }, index) => told.findIndex((one) => one.en === en) === index)
    .filter(({ en }) => !kept.some((one) => one.en === en))
    .map(({ en, ar }) => ({
      en: `You said this in two ways, and the last one counts. Not included: ${en}.`,
      ar: `قلت ده بطريقتين، وآخر واحدة هي اللي بتتحسب. اللي مش داخل: ${ar}.`,
    }));
}

const WHAT: readonly (readonly [ForgetWhat, string])[] = [
  ["goal", `${TARGET}|${LIMIT}`],
  ["look", "charts?|tables?|graphs?|visuals?"],
  ["answers", "short answers?|long answers?|detailed answers?|answer (?:length|style)"],
  [
    "first_view",
    "default(?: view| layout)?|first view|pinned?(?: view| answer)?|start(?:ing)? (?:view|page)",
  ],
  ["layout", "default(?: view| layout| page)?|layouts?|original (?:view|layout|page)"],
  ["flag", "flags?|flagged|exceptions?|rules?|thresholds?"],
  ["meaning", "meanings?|what \\S+ means"],
  ["situation", "situations?|occasions?"],
  ["watch", "watch(?:ing|ed|es)?"],
  ["metrics", "priorit(?:y|ies)|metrics?|what matters(?: most)?(?: to me)?"],
  ["breakdown", "breakdowns?|grouping"],
];
const ALL =
  /^(?:about\s+)?(?:(?:all|everything)(?:\s+(?:of\s+(?:it|that|this|them)|(?:that\s+)?(?:you|i)\s.*|about\s+(?:me|us).*))?|(?:all\s+)?(?:of\s+)?(?:my|our|the|your)\s+(?:preferences|memor(?:y|ies))|me|us|what\s+(?:you\s+(?:know|remember)|i\s+(?:said|told)).*)(?:\s+(?:please|now|again))?$/iu;

/** Words with which people give something up. "Clear" is none of them alone: it can also say how something should look. */
const GIVING_UP =
  /(?<!\p{L})(?:forget|delete|remove|erase|discard|undo|stop|cancel|without|never ?mind|get rid of|no longer|any ?more|don't|do not|not)(?!\p{L})|انس|امسح|مسح|شيل|احذف|حذف|الغ|إلغ|بطل|مش|بلاش/iu;
/** Whether somebody asks to forget something. Whoever has understood it, without such words nothing is ever offered to be forgotten. */
export const isForgetting = (said: string) =>
  forgotten(said).length > 0 || GIVING_UP.test(said.replace(/[’‘]/g, "'"));
/** What somebody asks to forget, one request after another. Nothing if they ask for something else. */
function forgotten(text: string): ForgetWhat[] {
  const asked = text
    .replace(/[’‘]/g, "'")
    .split(/[.!?;,\n]+|(?<![\p{L}\p{N}])(?:and|but|then)(?![\p{L}\p{N}])/iu)
    .map((part) => part.trim())
    .reduce<ForgetWhat[][]>((before, part) => {
      const own = forgottenIn(part);
      const isNext = own.length === 0 && (before.at(-1)?.length ?? 0) > 0;
      return [...before, isNext ? goesOn(part) : own];
    }, []);
  return [...new Set(asked.flat())];
}
/** "… and my charts", after something else that they want forgotten. */
const goesOn = (part: string) =>
  OWNED.test(part) ? forgottenIn(`forget ${part.replace(/[?!.\s]+$/u, "")}`) : [];
function forgottenIn(request: string): ForgetWhat[] {
  const { open, what: said = "" } = FORGET.exec(request)?.groups ?? {};
  if (said === "" || (open !== undefined && !OWNED.test(said))) return [];
  // "Reset my target to 350" sets one, "drop it by 10%" changes one, and "reset the chart to May" is about the chart.
  if (/(?<![\p{L}\p{N}])(?:to|by)\s+\S*\p{N}/iu.test(said)) return [];
  if (open !== undefined && /(?<![\p{L}\p{N}])to\s/iu.test(said)) return [];
  const named = (words: string) => {
    const thing = words.replace(AFTER_IT, "").trim();
    return WHAT.filter(([, one]) => ending(one).test(thing)).map(([what]) => what);
  };
  if (!ALL.test(said.trim())) return named(said);
  // "What I told you about my target" is the target, and never everything.
  const about = /(?<!^)(?<!\p{L})about\s+(?!(?:me|us|myself|ourselves)(?!\p{L}))(?<one>.+)$/iu;
  const one = about.exec(said.trim())?.groups?.one;
  return one === undefined || ALL.test(one) ? ["all"] : named(one);
}
/** What is meant stands at the end: "table rows" are rows. Only words that say nothing else can follow. */
const ending = (words: string) =>
  new RegExp(
    `${WHOLE}(?:${words})(?:\\s+(?:preferences?|settings?|rules?|things?|stuff|please|now|again|too|completely|entirely|altogether|(?:that|which|i|we|you)(?![\\p{L}\\p{N}]).*))*$`,
    "iu",
  );

/** An amount in another currency than the column cannot be compared with it. */
export function otherCurrency(clause: string, unit: string | null): Phrase | null {
  const signs: Readonly<Record<string, string>> = { $: "USD", "€": "EUR", "£": "GBP" };
  const said =
    CODES.find((code) => new RegExp(`${WHOLE}${code}${END}|\\d${code}${END}`, "iu").test(clause)) ??
    Object.entries(signs).find(([sign]) => clause.includes(sign))?.[1];
  if (said === undefined || said === unit || unit === "%") return null;
  return unit === null
    ? {
        en: `The column has no currency, so I compare the plain numbers.`,
        ar: "العمود مالوش عملة، فهقارن الأرقام زي ما هي.",
      }
    : {
        en: `The column is in ${unit}, and I can't convert ${said}. The target counts as ${unit}.`,
        ar: `العمود بـ ${unit} وأنا مابحوّلش ${said}. الهدف هيتحسب بـ ${unit}.`,
      };
}

/** Two things that somebody could say about this table. The names are its own, and the amount is theirs to fill in. */
export function startersFor(profile: DatasetProfile): string[] {
  const named = measuresIn(profile).flatMap(({ field }) =>
    field === null ? [] : [spokenName(field)],
  );
  const [first, second] = named;
  const [divider] = breakdownsIn(profile).filter(
    ({ values = [] }) => values.length >= 3 && values.length <= 12,
  );
  const by = divider ? ` by ${spokenName(divider.name)}` : "";
  if (!first) return by ? [`I care about the number of records${by}. I prefer charts.`] : [];
  return [
    `I care about ${first}${second ? ` more than ${second}` : ""}. I prefer short answers and charts.`,
    ...(second ? [`I look at ${second}${by}. I prefer tables.`] : []),
  ];
}

/** What a text asks about the person, before any data is open. */
export function asksAboutSelf(text: string): "goal" | "attention" | "memory" | null {
  const whole = text.replace(/[’‘]/g, "'").trim();
  if (SHOW_MEMORY.test(whole)) return "memory";
  if (SHOW_GOAL.test(whole)) return "goal";
  return SHOW_ATTENTION.test(whole) ? "attention" : null;
}
