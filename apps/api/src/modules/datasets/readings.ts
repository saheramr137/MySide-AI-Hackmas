import { soundsAlike } from "./disclosure.js";
import { isCurrencyCode, type Ambiguity } from "./read.js";
import { meaningOf, plain } from "./said.js";

/*
 * The words with which people say how a column is to be read: which of day and month comes first, the currency of a symbol, and
 * whether numbers are quantities or codes. In English, Arabic, also Egyptian, and Arabic in Latin letters. What is not
 * known here is not found, so the worst result is that the person is asked once more.
 */

/** Lower case, one way to write a letter, and no signs that only turn the direction. */
export const flat = (text: string) =>
  plain(text.replace(/\p{Cf}/gu, "").replace(/['’`]/g, " ")).replace(/لأ/g, "لا");
/** The same with one letter for what people write at the end of a word in two ways, as in "علي" and "على". */
export const even = (text: string) => flat(text).replace(/ى/g, "ي");
export const wordsIn = (text: string): string[] => text.match(/[\p{L}\p{N}]+/gu) ?? [];
/** These words, and not a part of longer ones. */
export const whole = (pattern: string, flags = "u") =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, flags);

/** Stands where the name of a column was, so that no word of a name is taken for a word of the person. */
export const NAME = "\u0001";

const NOT = "not|never|isn t|isnt|aren t|instead of|rather than|مش|مو|ليس|بدل|mesh|mish|msh|mosh";
const DENIES = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${NOT}|don t(?: \\S+){0,3})(?: (?:the|in|by|an?|as|من))*\\s*$`,
  "u",
);
const isDenied = (before: string) => DENIES.test(before);
/** Whoever says one of these takes back what stands before it. */
const CORRECTS = whole(
  "no|nope|sorry|actually|wrong|correction|i mean|i meant|لا|قصدي|اقصد|اسف|معلش|عفوا|غلط|la|la2|2?asdy|2?a2sod|asef|ma3lesh|8alat|ghalat",
  "gu",
);
const YES =
  /^\s*(?:yes|yeah|yep|yup|sure|ok|okay|correct|right|exactly|ايوه|ايوا|اه|نعم|تمام|ماشي|صح|مظبوط|بالظبط|اكيد|aywa|aiwa|ah|na3am|tamam|mashy|mashi|sa7|mazboot|akeed)(?![\p{L}\p{N}])/u;
const BUT = whole(`${NOT}|but|no|except|بس|لكن|لا|الا|bas|laken|la2?|ella`);

/** A plain yes. Not "yes, but not that". */
export const agrees = (text: string) => YES.test(flat(text)) && !BUT.test(flat(text));

/** What was said last, for somebody who corrects themselves. */
export function lastSaid(text: string, find: (part: string) => string[]): string[] {
  for (const part of text.split(new RegExp(CORRECTS.source, "giu")).toReversed()) {
    const found = [...new Set(find(part))];
    if (found.length > 0) return found;
  }
  return [];
}

/** Words that say nothing about a column. An answer in which nothing else stands is only that answer. */
const ASIDE = new Set(
  (
    "it its s re they is are was in as of a an the for all both them and please thanks thank you i should be means " +
    "currency code amounts amount written dates date order comes goes " +
    "هي هو كل كلها كله كلهم في بال ب ال يعني من فضلك لو سمحت العمله عمله بتاعته بتاعتها التاريخ مكتوب " +
    "heya howa el al bel kol kolaha kollo fe fi ya3ni men fadlak law sama7t 3omla"
  ).split(" "),
);
/** "This is CAD" says no more than "CAD", but "this month" is another thing than "the month". */
const POINTS = new Set("this that these those ده دي دول di da dol".split(" "));
const isAside = (word: string) => ASIDE.has(word) || YES.test(word);

/** Asks what somebody would like to see, and not what is in the column. */
const WISHES = whole(
  "display(?:ed)?|show(?:n|ed)?|convert(?:ed)?|prefer(?:red)?|want|like|اعرض\\p{L}*|عرض|تحويل|احول\\p{L}*|تفضل|تحب|عايز\\p{L}*|a3red\\p{L}*|a7awel\\p{L}*|tefaddal|te7eb|3ayez\\p{L}*",
);

interface Reader {
  /** Whether a question is about this. `rest` is the question without the names of columns in it. */
  isTopic: (question: { text: string; rest: string; isNamed: boolean }) => boolean;
  /** The readings that a text states by itself, although nobody asked. */
  states: (rest: string) => string[];
  /** The readings that a reply to `question` names. */
  answers: (reply: { text: string; rest: string }, question: string, open: Ambiguity) => string[];
  /** The readings that a question offers, for somebody who only says yes. */
  offers: (question: { text: string; rest: string }) => string[];
  /** Whether a word belongs to such a question or answer. */
  isWord: (word: string) => boolean;
}

type Sides = readonly [readonly [string, RegExp], readonly [string, RegExp]];
/** Denying one of two sides means the other. */
const sidesIn = (text: string, sides: Sides): string[] =>
  sides.flatMap(([side, pattern], index) =>
    [...text.matchAll(pattern)].map((match) =>
      isDenied(text.slice(0, match.index)) ? (sides[1 - index]?.[0] ?? side) : side,
    ),
  );

/* Day and month */

const DAY = "(?:ال|el[ -]?|al[ -]?)?(?:days?|يوم|yo+m|youm)";
const MONTH = "(?:ال|el[ -]?|al[ -]?)?(?:months?|شهر|sha?hr)";
const FIRST = "first|1st|(?:ال)?اول|الاولاني|اولا|(?:el[ -]?)?2?awel|2?awalan";
const PERIODS: Sides = [
  ["day_first", whole(DAY, "gu")],
  ["month_first", whole(MONTH, "gu")],
];
const isDayOrMonth = (word: string) => whole(`${DAY}|${MONTH}`).test(word);
const isFirst = (word: string) => whole(FIRST).test(word);

/** "Day first", "the day before the month", "يوم/شهر", "DD/MM". Not "the first day", "per day/month" or "by month first". */
function orderOf(first: string, second: string, letters: string): RegExp {
  // "The day before the month ended" goes on with another word.
  const end =
    "(?=\\s*(?:$|[^\\p{L}\\p{N}\\s]|(?:please|then|and|so|not|but|for|in|with|or|as|format|style|order|dates?|year|the year|السنه|وبعدين|ثم|يا|من فضلك|لو سمحت|في|مش|ya|fe|w|ba3deen|mesh|law)(?![\\p{L}\\p{N}])))";
  const verb = "(?: (?:comes|goes|is|are|written|always|هو|بييجي|بيجي|مكتوب|howa|byegy|maktoob))*";
  const then = "before|then|and then|followed by|ثم|وبعدين|وبعده|ba3deen|w ba3deen|w ba3do";
  const [one, other] = [`(?:the )?${first}`, `(?:the )?${second}`];
  const phrases = [
    `${one}${verb}[ -](?:first|اولا|في الاول|2?awalan|fel 2?awel)${end}`,
    `${one}(?: (?:${FIRST}))?${verb} (?:${then}) ${other}${end}`,
    // Both with "the", because "يوم قبل شهر" is a length of time.
    `(?=ال|el )${first} (?:قبل|2?abl) (?=ال|el )${second}${end}`,
    `(?:first|الاول|اول|(?:el )?2?awel)(?: (?:number|part|one|رقم|ra2am))? (?:is|comes|هو|howa) ${one}${end}`,
    `${one} ?[/.-] ?${other}(?: ?[/.-] ?(?:the )?(?:year|(?:ال)?سنه|(?:el )?sana))?(?![\\p{L}\\p{N}])`,
    `${letters}(?![\\p{L}\\p{N}])`,
  ];
  const guard =
    "(?<!(?:by|per|each|every|which|what|any|last|this|next|show|list|sort|كل|لكل|في|اعرض|kol|fe|fel|a3red)(?: the)? )";
  return new RegExp(`(?<![\\p{L}\\p{N}])${guard}(?:${phrases.join("|")})`, "gu");
}
const ORDERS: Sides = [
  ["day_first", orderOf(DAY, MONTH, "(?:dd[ /.-]?mm|d[/.-]m)(?:[ /.-]?y{1,4})?")],
  ["month_first", orderOf(MONTH, DAY, "(?:mm[ /.-]?dd|m[/.-]d)(?:[ /.-]?y{1,4})?")],
];
/** "Is it day first?" */
const ASKS_BACK = whole(
  `(?:is|are|whether|if) (?:it|this|that|they|these|those|(?:the )?dates?|${NAME}) (?:the )?(?:${DAY}|${MONTH}|dd|mm)|(?:هل|hal)(?: (?:هو|هي|التاريخ|${NAME}))? (?:${DAY}|${MONTH})`,
);
const SPEAKS_OF_ORDER = whole(
  "order|format|written|read|(?:اليوم|الشهر) الاول|(?:ال)?ترتيب|مكتوب\\p{L}*|(?:yo+m|sha?hr) el 2?awel|tarteeb|maktoob\\p{L}*",
);
const SLASHED = /(?<!\d)(\d{1,2})[/.-](\d{1,2})(?!\d)/;

const MONTHS = meaningOf(
  [1, "january jan يناير yanayer"],
  [2, "february feb فبراير febrayer fabrayer"],
  [3, "march mar مارس mares maris"],
  [4, "april apr ابريل abril ebreel"],
  [5, "may مايو mayo"],
  [6, "june jun يونيو يونيه yonyo yonya"],
  [7, "july jul يوليو يوليه yolyo yolya"],
  [8, "august aug اغسطس aghostos"],
  [9, "september sep sept سبتمبر sebtember"],
  [10, "october oct اكتوبر oktobar"],
  [11, "november nov نوفمبر"],
  [12, "december dec ديسمبر"],
);
const YEAR = "(?:ال|el[ -]?|al[ -]?)?(?:years?|سنه|عام|sana)";
const AROUND_NOW: readonly (readonly [number, string])[] = [
  [0, "this|current|ده|دي|الحاليه?|da|di|dy"],
  [-1, "last|previous|past|اللي فاتت?|الماضيه?|elly fat(?:et)?"],
  [1, "next|coming|(?:اللي |ال)جايه?|القادمه?|(?:elly |el )gaya?"],
];
export const monthOf = (word: string) => MONTHS.get(word) ?? MONTHS.get(word.replace(/^[ولب]/, ""));
export const isMonthName = (word: string) => monthOf(word) !== undefined;
const counts = (column: string, unit: string) => whole(unit).test(flat(column).replace(/_/g, " "));
/** Whether the numbers in a column are days, months or years of the calendar, by its name. */
export const countsPeriods = (column: string) =>
  [YEAR, MONTH, DAY].some((unit) => counts(column, unit));

/** "In March" for a column that counts months, and "last year" for one of years. For any other column these are no numbers. */
export function periodsSaid(text: string, column: string, today: string): number[] {
  const [year = 0, month = 0] = today.split("-").map(Number);
  const said = flat(text);
  const shifts = (unit: string) =>
    AROUND_NOW.flatMap(([shift, words]) =>
      whole(`(?:${words}) ${unit}|${unit} (?:${words})`).test(said) ? [shift] : [],
    );
  if (counts(column, YEAR)) return shifts(YEAR).map((shift) => year + shift);
  if (!counts(column, MONTH)) return [];
  const named = wordsIn(said).flatMap((word) => monthOf(word) ?? []);
  return [...named, ...shifts(MONTH).map((shift) => ((month + shift + 11) % 12) + 1)];
}
const dayOf = (word: string) => /^(\d{1,2})(?:st|nd|rd|th)?$/.exec(word)?.[1];

/** A reply of a few words: "the day", "الشهر الأول", or "3 April" for 03/04/2026. Elsewhere these would mean something else. */
function shortOrder(rest: string, question: string): string[] {
  const words = wordsIn(rest).filter((word) => !isAside(word) && !isFirst(word));
  const others = words.filter((word) => !isDayOrMonth(word) && !whole(NOT).test(word));
  if (others.length === 0) return sidesIn(rest, PERIODS);

  const [, one, two] = SLASHED.exec(flat(question)) ?? [];
  const [left, right] = [Number(one), Number(two)];
  const days = others.flatMap((word) => dayOf(word) ?? []).map(Number);
  const [month, ...more] = others.flatMap((word) => MONTHS.get(word) ?? []);
  const isExample = days.length < 2 && more.length === 0 && days.length + 1 === others.length;
  if (month === undefined || !isExample || left === right) return [];
  const [day] = days;
  if (month === right && (day ?? left) === left) return ["day_first"];
  return month === left && (day ?? right) === right ? ["month_first"] : [];
}

const dates: Reader = {
  // Not "by day or by month?", which asks for something else.
  isTopic: ({ rest }) =>
    !WISHES.test(rest) &&
    (SLASHED.test(rest) ||
      sidesIn(rest, ORDERS).length > 0 ||
      (new Set(sidesIn(rest, PERIODS)).size === 2 && SPEAKS_OF_ORDER.test(rest))),
  states: (rest) => (ASKS_BACK.test(rest) ? [] : sidesIn(rest, ORDERS)),
  answers: ({ rest }, question) => {
    const said = sidesIn(rest, ORDERS);
    return said.length > 0 ? said : shortOrder(rest, question);
  },
  offers: ({ rest }) => sidesIn(rest, ORDERS),
  isWord: (word) =>
    isDayOrMonth(word) ||
    isFirst(word) ||
    MONTHS.has(word) ||
    dayOf(word) !== undefined ||
    /^(?:dates?|dd|mm|y{2,4}|before|then|قبل|وبعدين|تاريخ|التاريخ|abl|ba3deen)$/.test(word),
};

/* Currencies */

/** Codes in capitals. "Top" and "all" are codes too, so small letters count only in an answer that has nothing else. */
const codesIn = (text: string) => wordsIn(text).filter(isCurrencyCode);

const CURRENCY_NAMES = ["en", "ar"].map(
  (locale) => new Intl.DisplayNames(locale, { type: "currency" }),
);
/** "Canadian Dollar" and "دولار كندي", as words. */
const nameOf = (code: string) =>
  CURRENCY_NAMES.map((names) => wordsIn(flat(names.of(code) ?? code)));
export const isSameWord = (name: string, word: string) =>
  word === name ||
  word === `${name}s` ||
  word.replace(/^(?:[وبل]?ال|لل)/, "") === name ||
  soundsAlike(name, word);

/** Whether somebody names a currency, if only by "pounds" or "بالجنيه". */
export const namesCurrency = (text: string, code: string) => {
  const words = wordsIn(flat(text));
  const [english = [], arabic = []] = nameOf(code);
  const nouns = [english.at(-1), arabic[0]].filter((noun) => noun !== undefined);
  return (
    words.includes(code.toLowerCase()) ||
    words.some((word) => nouns.some((noun) => isSameWord(noun, word)))
  );
};

const CONVERTS = whole("convert\\p{L}*|حول\\p{L}*|تحويل|a?7awel\\p{L}*");
const SAYS_WHAT_IT_IS = whole("is|s|are|re|هي|هو|دي|ده|heya|howa|di|da");
const CURRENCY = /currenc|عمل(?:ه|ات)|3omla/;

const currencies: Reader = {
  isTopic: ({ text, rest }) =>
    !WISHES.test(rest) && (CURRENCY.test(rest) || /\p{Sc}/u.test(rest) || codesIn(text).length > 0),
  // "The total in USD" may ask to convert, and "dollars" can be of many countries.
  states: () => [],
  answers: ({ text, rest }, _question, { options }) => {
    // "Show it in CAD" is a wish, and "show it, it is CAD" is an answer.
    if (CONVERTS.test(rest) || (WISHES.test(rest) && !SAYS_WHAT_IT_IS.test(rest))) return [];
    const words = wordsIn(text.replace(/['’`]/g, " "));
    const meant = words.filter((_, index) => !isDenied(flat(words.slice(0, index).join(" "))));
    const codes = meant.filter(isCurrencyCode);
    if (codes.length > 0) return codes;
    const own = meant.map(flat).filter((word) => !isAside(word) && !POINTS.has(word));
    const [only = "", ...others] = own;
    if (others.length === 0 && options.includes(only.toUpperCase())) return [only.toUpperCase()];
    return options.filter((code) =>
      nameOf(code).some((name) => name.every((one) => own.some((word) => isSameWord(one, word)))),
    );
  },
  // A column can be called "CAD". The code always writes names in quotes.
  offers: ({ text }) => codesIn(text.replace(/[“«"][^”»"]*[”»"]/g, " ")),
  isWord: (word) => CURRENCY.test(word) || isCurrencyCode(word.toUpperCase()),
};

/* Quantities and codes */

const QUANTITY =
  "quantit(?:y|ies)|amounts?|counts?|measures?|(?:ال)?(?:كمي(?:ه|ات)|مبالغ|مبلغ|اعداد)|kemm?ey+at?|mabale8|a3dad";
const IDENTIFIER =
  "identif\\p{L}*|ids?|codes?|labels?|references?|(?:ال)?(?:اكواد|كود|رموز|رمز)|للتعريف|akwad|kod|romooz";
const USES: Sides = [
  ["quantity", whole(QUANTITY, "gu")],
  ["identifier", whole(IDENTIFIER, "gu")],
];
/** "They are quantities", "دي أكواد". Not "what is the quantity", "are codes used?" or "هي الكمية كام". */
const stated = (use: string) =>
  whole(
    `(?<=(?<!(?:what|which|how|ايه|eh) )(?<![\\p{L}\\p{N}])و?(?:${NAME}|(?<=[\\p{L}\\p{N}${NAME}] )(?:is|are)|as|s|re|هي|هو|دي|ده|دول|heya|howa|di|da|dol)(?: (?:${NOT}|all|an?|كلها|kolaha))* )(?!ال)(?:${use})`,
    "gu",
  );
const STATED_USES: Sides = [
  ["quantity", stated(QUANTITY)],
  ["identifier", stated(IDENTIFIER)],
];

const uses: Reader = {
  isTopic: ({ rest, isNamed }) => new Set(sidesIn(rest, USES)).size > (isNamed ? 0 : 1),
  states: (rest) => sidesIn(rest, STATED_USES),
  answers: ({ rest }) => sidesIn(rest, USES),
  offers: ({ rest }) => sidesIn(rest, USES),
  isWord: (word) => sidesIn(word, USES).length > 0,
};

const READERS: Partial<Record<Ambiguity["kind"], Reader>> = {
  date_order: dates,
  currency_symbol: currencies,
  quantity_or_identifier: uses,
};
export const readerOf = ({ kind }: Ambiguity): Reader | null => READERS[kind] ?? null;

/** Words that mean something in every answer, so that a column called "No" does not hide them. */
export const isReply = (word: string) =>
  YES.test(word) || new RegExp(`^(?:${CORRECTS.source})$`, "u").test(word);

/** Somebody who only corrects an answer: "no, CAD". Not "no, show it in CAD", which is a new wish. */
export function onlyCorrects(rest: string, { isWord }: Reader): boolean {
  const without = rest.replace(CORRECTS, " ");
  return (
    without !== rest &&
    wordsIn(without.replace(whole(NOT, "gu"), " ")).every(
      (word) => isAside(word) || POINTS.has(word) || isWord(word),
    )
  );
}
