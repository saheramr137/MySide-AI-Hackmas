import type { Plan } from "./plan.js";
import { isCurrencyCode, type FieldType } from "./read.js";
import { countsPeriods, flat, isMonthName, whole } from "./readings.js";
import {
  isPeriod,
  mentionsIn,
  plainNumber,
  RANGE,
  tokensOf,
  wordsOf,
  type Mention,
} from "./said.js";

/*
 * What a number in the person's words limits. "The top 50" says how many to show, "Parts above 50" limits another column, and "under
 * 50" is not "more than 50". In English, Arabic, also Egyptian, and Arabic in Latin letters. What is not known here is not
 * found, so the worst result is a question that was not needed.
 */

type Filter = Plan["where"][number];
/** "Above 50" gives the lowest value that somebody wants, and "under 50" the highest. */
type Bound = "lowest" | "highest";
const BOTH: readonly Bound[] = ["lowest", "highest"];

/** What a text says with one number. */
interface Said {
  values: ReadonlySet<string>;
  /** Empty for a number alone, such as "50 minutes". */
  bounds: readonly Bound[];
  /** "At least 50" includes 50, and "more than 50" does not. Null if that is open, as in "over 50". */
  includes: boolean | null;
  /** "Anything but 50". */
  isExcluded: boolean;
  /** "-50", and not only a loss of 50. */
  isNegative: boolean;
  isLoss: boolean;
  /** The columns whose names stand next to it. */
  columns: ReadonlySet<string>;
  /** It says how many records to show or to count. */
  isCount: boolean;
  isDate: boolean;
  /** A length of time. */
  isTime: boolean;
}

const atEnd = (...words: readonly string[]) =>
  new RegExp(`(?:^| )[وفبل]?(?:${words.join("|")})$`, "u");
const atStart = (...words: readonly string[]) => new RegExp(`^(?:${words.join("|")})(?= |$)`, "u");

/* Words before a number. The first list that fits counts, because "ما يقلش عن" also ends like "من" and others do. */

const MEN = "(?:men|mn|min)";
const NOT_LESS = atEnd("(?:ما ?|م)?[يت]قلش عن", "(?:ma ?|m)?[yt]e2el+e?sh 3an");
const NOT_MORE = atEnd(
  "(?:ما ?|م)?[يت]زيدش عن|(?:ما ?|م)?[يت]?ت?عد[يا]?ش|(?:ما ?|م)?[يت]تجاوزش|(?:ما ?|م)?[يت]وصلش",
  "(?:ma ?|m)?[yt]ezeedsh 3an|(?:ma ?|m)?[yt]?e?t?3ad+[aei]*sh",
);
const LESS = atEnd(
  "(?:less|fewer|lower|smaller|shorter|younger|cheaper|earlier|lighter|newer) than",
  "under|below|beneath|within|before|until|till|up to|at most|max|maximum|maximum of|< =|<|≤",
  "(?:اقل|اصغر|ادن[ىي]|اوط[ىي]|اقصر|ارخص|احدث|اخف|اقرب) من|تحت|دون|قبل|لحد|لغايه|حت[ىي]",
  "عل[ىي] الاك[تث]ر|(?:بحد|كحد|الحد) (?:ال)?اقص[ىي]|[يت]قل عن|قلت? عن",
  `(?:a2al+|asghar|as8ar|awta|arkhas|ar5as|a2sar) ${MEN}|ta7t|taht|2?abl|le?7ad|le?8ayet|leghayet`,
  "3ala? (?:el )?aktar|3al aktar|[yt]e2el+ 3an",
);
const MORE = atEnd(
  "(?:more|greater|higher|bigger|larger|longer|older|heavier|taller|later) than",
  "in excess|over|above|beyond|after|since|from|starting (?:at|from|with)|upwards of|at least|min|minimum|minimum of|> =|>|≥",
  "(?:exceed|surpass|reach|pass|cross)(?:es|s|ed|ing)?|topped|topping|hit|hits",
  "(?:اك[تث]ر|اكبر|اعل[ىي]|ازيد|اطول|اقدم|اغل[ىي]|اتقل|ابعد) من|فوق|بعد|منذ|من اول|ابتداء من|بدايه من",
  "عل[ىي] الاقل|(?:بحد|كحد|الحد) (?:ال)?ادن[ىي]|(?:زاي?ئ?ده?|[يت]زيد|زادت?) عن",
  "[يت]?ت?عد[ىيت]ت?|[يت]?تخط[ىيت]ت?|[يت]?تجاوزت?|[يت]وصل|وصلت?",
  `(?:akt[ae]?r|akbar|a3la|azyad|atwal|a8la|aghla) ${MEN}|foo?[2k]|ba3d|${MEN} awel`,
  "3ala? (?:el )?a2al+|3al a2al+|zay?da? 3an|[yt]ezeed 3an|[yt]?e?t?3ad+[aeit]*|we?slet|wesel|[yt]ewsal",
);
/** These say whether the number itself still belongs to it. "Over", "under" and "from" are used both ways. */
const THAN = / (?:than|من|عن|men|mn|min|3an)$|^[<>]$/;
const AT_LEAST = atEnd(
  "at least|at most|min|minimum|minimum of|max|maximum|maximum of|up to|[<>] =|[≤≥]",
  "عل[ىي] الاقل|عل[ىي] الاك[تث]ر|(?:بحد|كحد|الحد) (?:ال)?(?:ادن|اقص)[ىي]",
  "3ala? (?:el )?a2al+|3al a2al+|3ala? (?:el )?aktar|3al aktar",
);
const OR_EQUAL = / (?:or|او|aw) (?:equals?(?: to)?|[يت]ساو[ىي]|[yt]e?sawy)$/;
/** "Nicer than 50" compares, but does not say in which direction. */
const COMPARED = atEnd("\\p{L}{2,}er than", `ا\\p{L}{2,4} من`, `a\\p{L}{2,5} ${MEN}`);
const FROM = atEnd("من", MEN);
const BETWEEN = atEnd("between|from|بين|ما بين|من|bein|ben|mabein|mabin", MEN);
const NOT = atEnd(
  "(?:never|(?:did|does|do|has|have|had|was|were) ?n(?:o|ot| t)|ما) \\p{L}+",
  "no|not|never|nothing|none|without|cannot|cant|dont|doesnt|\\p{L}+n t|مش|مو|لا|ما|م[اف]+يش|بدون|من غير|mesh|msh|mish|la|ma|mafee?sh|bedoon",
);

/* Words after it. "Under 50 or more than 90" gives 50 no other direction, so these must not go on. */

const ALONE = "(?! (?:than|من|men|mn|min|\\d))";
const OR = "(?:or|and|aw|we?|او|و)";
const OR_MORE = atStart(
  `\\+|plus|at least|minimum|min|onwards?|عل[ىي] الاقل|كحد ادن[ىي]|3ala? (?:el )?a2al+|3al a2al+`,
  `${OR} (?:more|above|over|up|upwards?|higher|greater|longer|older|later|bigger|larger|beyond)${ALONE}`,
  `${OR} (?:اك[تث]ر|اعل[ىي]|اكبر|ازيد|فوق|طالع|akt[ae]?r|a3la|azyad|fo2|tale3)${ALONE}`,
  `[فو]اك[تث]ر${ALONE}|[فو]اعل[ىي]${ALONE}`,
);
const OR_LESS = atStart(
  `at most|maximum|max|tops|عل[ىي] الاك[تث]ر|كحد اقص[ىي]|3ala? (?:el )?aktar|3al aktar`,
  `${OR} (?:less|fewer|below|under|lower|down|shorter|younger|smaller|cheaper|earlier)${ALONE}`,
  `${OR} (?:اقل|اصغر|تحت|نازل|a2al+|asghar|ta7t|nazel)${ALONE}`,
  `[فو]اقل${ALONE}`,
);

/** "Leave out jobs above 50" wants the others. With "not" and "without" only right before it: "not from Giza, above 50" does not. */
const LEAVES_OUT = atEnd(
  "(?:exclud|ignor|hid|skip|remov|drop|leav|omit)\\p{L}*(?: out)?(?: \\S+){0,4}",
  "[اي]?(?:ستبع|ستثن)\\p{L}*(?: \\S+){0,4}|شيل\\p{L}*(?: \\S+){0,4}|(?:sheel|estab3|estasn)\\p{L}*(?: \\S+){0,4}",
  "(?:except|apart from|other than|aside from|(?:any(?:thing)?|all|everything) but|ما ?عدا|الا|ma ?3ada|ella)(?: \\S+){0,3}",
  "(?:not|without|غير|بدون|مش|mesh|msh|(?:men )?(?:gheir|8eir)|bedoon)(?: (?:the|those|ones|any|anything|that|which|are|is|with|have|has|a|اللي|اي|هي|elly|ay))*",
);
/** "And the others?" turns the answer before around. */
const OTHERS = whole(
  "the (?:rest|others?|opposite|reverse)|(?:و)?(?:الباقي|الباقيين|التانيين|العكس)|el (?:ba2y|ba2een|tanyeen|3aks)",
);

/* How many records, and not a limit on a column. */

const SUPERLATIVES =
  "most|least|(?!guest|test|request|west|rest|interest|forest|contest|invest|harvest)[a-z]{2,}est|" +
  "اعل[ىي]|اقل|اكبر|اصغر|افضل|احسن|اسوا|اك[تث]ر|احدث|اقدم|اطول|اقصر|ارخص|اغل[ىي]|اهم|" +
  "a3la|a2al+|akbar|asghar|akt[ae]?r|a7san|aswa2|atwal|a2sar|arkhas|a8la|aghla|ahamm?";
const RANKED = atEnd("top|first|last|next|previous|past|اول|اخر|2?awel|a5er|akher", SUPERLATIVES);
/** "The 50 longest". */
const RANKS = atStart(SUPERLATIVES);
const SHOWN = atEnd(
  "which|what|(?:show|give|get|send)(?: me)?|list|display|return|pick|sample|limit|limit to|limited to|limit it to",
  "هات|هاتلي|اعرض|اعرضلي|وريني|ادين[ىي]|عايز|عايزه",
  "hat|hatly|e3red|a3red|warr?ee?ny|warini|edeeny|edini|3ayez|3ayza",
);
const RECORDS = atStart(
  "(?:rows?|records?|results?|items?|entries|entry|lines?)",
  "سجل|سجلات|صف|صفوف|نتيجه|نتايج|نتائج",
  "sege?l+a?t?|sogoo?l+a?t?|soof|natayeg",
);
const ASKS_HOW_MANY = whole(
  "how many (?:rows?|records?|results?|items?|entries|lines?)|top|كام (?:سجل|صف|نتيجه)|kam (?:sege?l+|saf|row)|" +
    "how many(?: \\p{L}+){0,3} (?:should i|shall i|do you want|would you like)|كام (?:\\p{L}+ )?(?:تحب|عايز|اعرض)|kam (?:\\p{L}+ )?(?:te7eb|3ayez|a3red)",
);

/** Says nothing between a comparison and its number: "more than about the 50", "over EGP 50". */
const FILLER =
  /^(?:the|an?|of|about|around|roughly|some|only|just|ال|حوالي|تقريبا|ل|ب|el|al|il|7awaly|["“”«»(:'\u2068\u2069]|\p{Sc})$/u;
/** These codes are also words that mean something here. */
const isMoney = (word: string) =>
  /^\p{Sc}$/u.test(word) ||
  (isCurrencyCode(word.toUpperCase()) && !/^(?:top|all|try|cup)$/.test(word));
/** Links a name and a comparison: "Parts are above 50", "اللي Parts فيها فوق 50". */
const LINK =
  /^(?:is|are|was|were|be|being|been|with|that|which|has|have|had|having|values?|it|its|=|:|["“”«»)(\u2068\u2069]|اللي|هي|هو|فيه|فيها|فيهم|كان|كانت|يكون|تكون|بتاعه|بتاعها|بتاعتها|قيمته|قيمتها|elly|illi|heya|howa|feh|feeh|feha|feeha|kan|kanet|yekoon|tekoon)$/;

/** Joins two names, or two ends of a range. */
const JOINS = /^(?:and|or|,|،|&|و|او|w|we|aw)$/;
const UP_TO = /(?:^| )(?:to|-|–|l|le|ل|الى|لحد)(?: |$)/;
const MINUS = /^(?:-|−|minus|negative|سالب|ناقص|salib|sale[bp]|na2es)$/;
/** "A loss above 500" can be a value below -500. */
const LOSS = whole(
  "loss(?:es)?|lost|deficit|drop\\p{L}*|decline\\p{L}*|below zero|minus|negative|(?:ال)?(?:خساره|خساير|خسائر|خسر\\p{L}*|عجز|انخفاض|نقص)|5osara|khosara|khasa2er",
);
/** No phrase here has more words than this. */
const NEAR = 8;
const IS_UNIT = /^(?:(?=.*\p{L})[\p{L}\p{N}]{2,}|%|\p{Sc})$/u;
const isEnding = (tokens: readonly string[], index: number) => {
  const rest = tokens.slice(index, index + NEAR).join(" ");
  return OR_MORE.test(rest) || OR_LESS.test(rest) || JOINS.test(tokens[index] ?? "");
};

const isSame = (one: string, other: string) =>
  one === other ||
  (one.length > 2 && `${one}s` === other) ||
  (other.length > 2 && `${other}s` === one);

/** Words that say how to compare or what to show, also when they are a part of a name, such as "Top speed". */
const isOfRequest = (text: string) =>
  [LESS, MORE, NOT, RANKED, FROM, BETWEEN, SHOWN].some((list) => list.test(text)) ||
  [RECORDS, OR_MORE, OR_LESS, RANKS].some((list) => list.test(text)) ||
  [LINK, FILLER, JOINS].some((list) => list.test(text));

/**
 * The columns whose names each word belongs to. The longest name wins. Where no whole name stands, "rating" is a part of
 * "Customer rating".
 */
function ownersOf(tokens: readonly string[], names: readonly string[]): (readonly string[])[] {
  const owners = tokens.map((): readonly string[] => []);
  const known = names.map((name) => ({
    name,
    words: tokensOf(name).filter((word) => /[\p{L}\p{N}]/u.test(word)),
  }));
  for (const { name, words } of known.toSorted((a, b) => b.words.length - a.words.length)) {
    if (words.length === 0 || isOfRequest(words.join(" "))) continue;
    for (let start = 0; start + words.length <= tokens.length; start++) {
      const isHere = words.every(
        (word, offset) =>
          owners[start + offset]?.length === 0 && isSame(word, tokens[start + offset] ?? ""),
      );
      if (isHere) owners.fill([name], start, start + words.length);
    }
  }
  const parts = names.map((name) => ({ name, words: [...wordsOf(name)] }));
  return owners.map((own, index) => {
    const word = tokens[index] ?? "";
    if (own.length > 0 || !/^\p{L}{3,}$/u.test(word)) return own;
    const found = parts.filter(({ words }) => words.some((part) => isSame(part, word)));
    return found.length > 0 && isOfRequest(word) ? own : found.map(({ name }) => name);
  });
}

interface Comparison {
  bounds: readonly Bound[];
  includes: boolean | null;
  words: string;
}

/** What the last words before a number compare with it. */
function comparisonIn(lead: string): Comparison | null {
  const lists: readonly [RegExp, readonly Bound[]][] = [
    [NOT_LESS, ["lowest"]],
    [NOT_MORE, ["highest"]],
    [LESS, ["highest"]],
    [MORE, ["lowest"]],
    [COMPARED, BOTH],
    [FROM, ["lowest"]],
  ];
  const equal = OR_EQUAL.exec(lead)?.[0];
  if (equal !== undefined) {
    const found = comparisonIn(lead.slice(0, -equal.length));
    return found && { ...found, includes: true, words: `${found.words}${equal}` };
  }
  for (const [list, bounds] of lists) {
    const words = list.exec(lead)?.[0].trim();
    if (words === undefined) continue;
    const isDenied = list === NOT_LESS || list === NOT_MORE;
    const denial = isDenied ? undefined : NOT.exec(lead.slice(0, -words.length).trimEnd())?.[0];
    const includes = isDenied || AT_LEAST.test(words) ? true : THAN.test(words) ? false : null;
    if (denial === undefined) return { bounds, includes, words };
    return { ...opposite({ bounds, includes }), words: `${denial.trim()} ${words}` };
  }
  return null;
}

const opposite = ({ bounds, includes }: Pick<Comparison, "bounds" | "includes">) => ({
  bounds: bounds.length === 1 ? BOTH.filter((one) => !bounds.includes(one)) : bounds,
  includes: includes === null ? null : !includes,
});

/** Which numbers belong to a date, such as 5/3/2026, 2026-03-05 or 5 March 2026. */
function datesAmong(tokens: readonly string[], mentions: readonly Mention[]): Set<number> {
  const dates = new Set<number>();
  const at = (index: number) => tokens[index] ?? "";
  const isDigits = (index: number) => /^\d{1,4}$/.test(at(index));
  mentions.forEach(({ start, end }, index) => {
    const isSlashed = at(end) === "/" && isDigits(start) && isDigits(end + 1);
    const isIso =
      /^\d{4}-\d\d-\d\d$/.test(tokens.slice(start, start + 5).join("")) && isDigits(start);
    if (isSlashed || isIso) {
      const last = isIso || at(end + 2) === "/" ? start + 4 : start + 2;
      mentions.forEach((one, place) => {
        if (one.start >= start && one.start <= last) dates.add(place);
      });
    }
    const before = at(start - 1) === "of" ? at(start - 2) : at(start - 1);
    const after = at(end) === "of" ? at(end + 1) : at(end);
    const follows = dates.has(index - 1) && at(start - 1) === ",";
    if (isMonthName(before) || isMonthName(after) || follows) dates.add(index);
  });
  return dates;
}

interface Columns {
  names: readonly string[];
  /** Those of them that can have a lowest and a highest value. */
  limited: ReadonlySet<string>;
}

/** Each number in a sentence, with what it is said about. */
function saidIn(sentence: string, { names, limited }: Columns, percent: boolean): Said[] {
  const tokens = tokensOf(flat(sentence));
  const owners = ownersOf(tokens, names);
  const at = (index: number) => tokens[index] ?? "";
  // "Total Level 50" names a column, and says no number.
  const isTaken = (index: number) => /^\d/.test(at(index)) && !!owners[index]?.length;
  const mentions = mentionsIn(tokens, { percent, isTaken });
  const dates = datesAmong(tokens, mentions);
  const isAside = (index: number) => FILLER.test(at(index)) || isMoney(at(index));
  const isOwned = (index: number) => !!owners[index]?.length;
  const isLoss = LOSS.test(tokens.join(" "));

  /** "Between 10 and 50", "10 to 50": the first is the lowest, and the second the highest. */
  const isRange = (index: number) => {
    const [first, second] = [mentions[index], mentions[index + 1]];
    if (!first || !second || dates.has(index) || dates.has(index + 1)) return false;
    const between = tokens
      .slice(first.end, second.start)
      .filter(
        (word, place) =>
          RANGE.test(word) || !(isAside(first.end + place) || word === at(second.end)),
      );
    const from = Math.max(0, first.start - NEAR);
    const lead = tokens
      .slice(from, first.start)
      .filter((_, place) => !isAside(from + place) && !isOwned(from + place));
    const isPair = BETWEEN.test(lead.join(" ")) || UP_TO.test(between.join(" "));
    return isPair && between.length > 0 && between.every((word) => RANGE.test(word));
  };

  return mentions.map(({ start, end, values }, index) => {
    const isLowest = isRange(index);
    const isHighest = !isLowest && isRange(index - 1);
    const isNegative = MINUS.test(at(start - 1));
    // What stands before the first number of a range or a date is about all of it.
    let first = isHighest ? index - 1 : index;
    while (dates.has(first) && dates.has(first - 1)) first--;
    let place = mentions[first]?.start ?? start;
    while (place > 0 && (isAside(place - 1) || (isNegative && place === start))) place--;
    const lead = tokens.slice(Math.max(0, place - NEAR), place).join(" ");

    // After its unit: "50 minutes or more".
    let after = end;
    while (after < end + 3 && IS_UNIT.test(at(after)) && !isEnding(tokens, after)) after++;
    const ending = tokens.slice(after, after + NEAR).join(" ");
    const range = isLowest ? (["lowest"] as const) : isHighest ? (["highest"] as const) : null;
    const trailing = OR_MORE.test(ending)
      ? (["lowest"] as const)
      : OR_LESS.test(ending)
        ? (["highest"] as const)
        : null;
    const before = range ? null : comparisonIn(lead);
    const own: Comparison = before ?? {
      bounds: range ?? trailing ?? [],
      includes: !range && trailing ? true : null,
      words: "",
    };
    const clause = lead
      .slice(0, lead.length - own.words.length)
      .trimEnd()
      .split(/[,;،]/)
      .at(-1);
    const isExcluded = LEAVES_OUT.test(clause ?? "");

    const columns = new Set<string>();
    let right = (isLowest ? mentions[index + 1]?.end : undefined) ?? end;
    while (at(right) === "%" || isMoney(at(right))) right++;
    for (const name of owners[right] ?? []) columns.add(name);
    let left = place - 1 - (own.words === "" ? 0 : own.words.split(" ").length);
    const isLink = (index: number) =>
      LINK.test(at(index)) || isAside(index) || (range !== null && BETWEEN.test(at(index)));
    while (left >= 0 && !isOwned(left) && isLink(left)) left--;
    // "Minutes and Parts above 50" is about both.
    while (isOwned(left) || (columns.size > 0 && left > 0 && JOINS.test(at(left)))) {
      for (const name of owners[left--] ?? []) columns.add(name);
    }

    // "Pools above 50" is not about the names of the pools.
    if (own.bounds.length > 0) {
      for (const name of columns) if (!limited.has(name)) columns.delete(name);
    }

    const isRanked =
      (own.words === "" && !isOwned(place - 1) && RANKED.test(lead)) ||
      (!isOwned(end) && RANKS.test(at(end)));
    const isShown = own.words === "" && columns.size === 0 && SHOWN.test(lead);
    const isOfRecords = !isOwned(end) && RECORDS.test(at(end));
    return {
      values,
      ...(isExcluded ? opposite(own) : { bounds: own.bounds, includes: own.includes }),
      ...{ isExcluded, isNegative, isLoss, columns },
      isCount: isRanked || isShown || isOfRecords,
      isDate: dates.has(index),
      isTime: tokens.slice(start, end + 1).some(isPeriod),
    };
  });
}

/** The numbers that say how many lines somebody wants, and those that could mean it because they say nothing else. */
export function linesSaid(said: readonly Statement[], columns: Columns) {
  const all = numbersSaid(said, columns, false).filter(({ isDate }) => !isDate);
  const numbers = (some: typeof all) => new Set(some.flatMap(({ values }) => [...values]));
  return {
    certain: numbers(all.filter(({ isCount, isTime }) => isCount && !isTime)),
    possible: numbers(
      all.filter(({ isCount, isTime, bounds }) => isCount || (!isTime && bounds.length === 0)),
    ),
  };
}
/** "The highest", "اكبر". Whoever says it wants to see the first, and not necessarily only that. */
export const ranksSomething = (text: string) =>
  whole(`top|best|worst|${SUPERLATIVES}`).test(flat(text));

interface Need {
  value: string | number | boolean;
  /** Null for "exactly this". */
  bound: Bound | null;
  includes: boolean | null;
}
function needsOf(filter: Filter): Need[] {
  if ("from" in filter) {
    return [
      { value: filter.from, bound: "lowest", includes: null },
      { value: filter.to, bound: "highest", includes: null },
    ];
  }
  if ("values" in filter) {
    return filter.values.map((value) => ({ value, bound: null, includes: null }));
  }
  if (!("value" in filter)) return [];
  const { value, op } = filter;
  const isLowest = op === "more_than" || op === "at_least";
  const bound = isLowest ? "lowest" : op === "less_than" || op === "at_most" ? "highest" : null;
  return [{ value, bound, includes: bound && (op === "at_least" || op === "at_most") }];
}

/** Something that the person wrote, with the question that it answers. After a yes this is the question itself. */
export interface Statement {
  text: string;
  question: string | null;
}

/** Every number in what the person wrote. A reply is about what was asked. With `percent`, "half" is 50. */
function numbersSaid(said: readonly Statement[], columns: Columns, percent: boolean) {
  const { names } = columns;
  return said.flatMap(({ text, question }) => {
    const mentions = text
      .split(/[!?؟\n]+|\.(?!\d)/)
      .flatMap((sentence) => saidIn(sentence, columns, percent));
    if (question === null) return mentions.map((one) => ({ ...one, isReply: false }));
    // "50" alone answers what was asked.
    const words = tokensOf(flat(question));
    const isAbout = (among: readonly string[]) => new Set(ownersOf(among, names).flat());
    const asked = isAbout(tokensOf(flat(text))).size === 0 ? isAbout(words) : new Set<string>();
    const bounds = words.flatMap((_, index) => {
      const found = comparisonIn(words.slice(Math.max(0, index - 5), index + 1).join(" "));
      return found && found.includes !== null ? found.bounds : [];
    });
    const isCount = ASKS_HOW_MANY.test(flat(question));
    return mentions.map((one) => ({
      ...one,
      isReply: one.bounds.length === 0,
      columns: one.columns.size > 0 ? one.columns : asked,
      bounds: one.bounds.length > 0 ? one.bounds : bounds.length > 0 ? bounds : BOTH,
      isCount: one.isCount || (one.bounds.length === 0 && isCount),
    }));
  });
}

/**
 * Reads what the person wrote once, and gives a function that finds the numbers of a condition that nobody gave as its limit: about
 * this column, and in this direction. `before` are the conditions of the answer that they go on from.
 */
export function limitsIn(said: readonly Statement[], columns: Columns, before: readonly Filter[]) {
  const read = new Map<boolean, ReturnType<typeof numbersSaid>>();
  const numbersFor = (percent: boolean) => {
    const known = read.get(percent) ?? numbersSaid(said, columns, percent);
    read.set(percent, known);
    return known;
  };
  const turnsAround = said.some(({ text }) => OTHERS.test(flat(text)));
  return (filter: Filter, type: FieldType) =>
    unstated(filter, type, numbersFor(type === "percent"), before, turnsAround);
}

function unstated(
  filter: Filter,
  type: FieldType,
  all: ReturnType<typeof numbersSaid>,
  before: readonly Filter[],
  turnsAround: boolean,
): Need["value"][] {
  const earlier = before.filter(({ field }) => field === filter.field).flatMap(needsOf);
  /** "And 60?" goes on in the direction of the answer before. */
  const goesOn = (bound: Bound | null) => earlier.some((one) => one.bound === bound);

  const isStated = ({ value, bound, includes }: Need) => {
    const number = plainNumber(String(value));
    if (number === null) return false;
    const isSaidBefore = earlier.some(
      (one) => plainNumber(String(one.value)) === number && (one.bound === bound || turnsAround),
    );
    if (isSaidBefore) return true;
    const isBelowZero = String(value).startsWith("-");
    return all.some((one) => {
      if (!one.values.has(number) || one.isCount) return false;
      if (one.columns.size > 0 && !one.columns.has(filter.field)) return false;
      if (one.isTime && type !== "number") return false;
      if (one.isDate && !countsPeriods(filter.field)) return false;
      if (isBelowZero && !one.isNegative) return one.isLoss;
      if (bound === null) {
        const isMeant = one.isExcluded === (filter.op === "not_equals");
        return one.isReply ? isMeant || !one.isExcluded : one.bounds.length === 0 && isMeant;
      }
      if (one.bounds.length === 0) return goesOn(bound);
      const isSameEdge = includes === null || one.includes === null || includes === one.includes;
      return one.bounds.includes(bound) && isSameEdge;
    });
  };
  return needsOf(filter).flatMap((need) => (isStated(need) ? [] : [need.value]));
}
