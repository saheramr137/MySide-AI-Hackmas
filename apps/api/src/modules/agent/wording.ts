import { normalize, WORDS } from "./phrases.js";

/*
 * Finds the few facts in a person's words that an answer must not contradict: how much fits at once, durations,
 * urgent work first, and whether they speak of all their workspaces or of what is remembered.
 * The model does the understanding; this checks it, and reads only small vocabularies, never sentences.
 * What it does not know, it does not report, so the worst result is a question that was not needed.
 * Covers English, Arabic (also Egyptian) and Arabic in Latin letters.
 */

const NUMBERS: Record<string, number> = {
  ...WORDS,
  ...{ thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18 },
  ...{ nineteen: 19, twenty: 20, forty: 40 },
  ...{ واحد: 1, اتنين: 2, اثنين: 2, تلات: 3, ثلاث: 3, تمن: 8, تمان: 8, تماني: 8 },
  ...{ حداشر: 11, اتناشر: 12, تلتاشر: 13, اربعتاشر: 14, خمستاشر: 15, ستاشر: 16, سبعتاشر: 17 },
  ...{ تمنتاشر: 18, تسعتاشر: 19, عشرين: 20, تلاتين: 30, ثلاثين: 30, اربعين: 40 },
  ...{ wa7ed: 1, etnen: 2, talata: 3, arba3a: 4, khamsa: 5, "5amsa": 5, setta: 6, sitta: 6 },
  ...{ sab3a: 7, tamanya: 8, tes3a: 9, "3ashara": 10 },
};
/** Parts of an hour, in minutes. */
const PARTS: Record<string, number> = {
  ...{ half: 30, quarter: 15, quarters: 45, third: 20 },
  ...{ نص: 30, نصف: 30, ربع: 15, تلت: 20, ثلث: 20, ارباع: 45, تربع: 45 },
  ...{ nos: 30, noss: 30, rob3: 15, telt: 20 },
};

/*
 * People name a batch, and what it goes into, in the words of their own work. These are the names that are known, and none of
 * them is assumed. "Holds 6" needs neither.
 */
const MACHINE =
  /^(?:machines?|ovens?)$|^(?:el|al)?(?:f[ou]rn|makan[ae]|makin[ae])\w*$|ماكين|مكن[ةه]|فرن/;
const BATCH = new RegExp(
  [
    "^(?:batch(?:es)?|box(?:es)?|crates?|pallets?|cartons?|containers?|packs?|groups?|trays?)$",
    "^(?:el|al)?(?:d[aou]f3|karton|karat[ei]n|s[ao]ndo[2q]|s[ae]nad[ei]+[2q]|s[aei]n[ei]y|sawan)\\w*$",
    "دفع(?:[ةه]$|ات|تين)|صندوق|صناديق|كرتون|كراتين|علب(?:[ةه]$|ت|$)|مجموع(?:[ةه]$|ات|تين)",
    "صيني|صني[ةه]|صوان",
  ].join("|"),
);
/** Says a capacity by itself: "holds 6", "سعته ٦". */
const HOLDS = /^(?:fits?|holds?|capacity|\w*ysa3)$|^(?:ال|و|ب)?سع(?:[ةه]$|ت)|يتسع|[يت]ساع$/;
/** Says a capacity only of a machine or a batch: "takes 6", "بيشيل ٦". */
const TAKES = /^takes?$|(?:khod|5od|sh[ei]+l)$|(?:[يت]اخ[دذ]|[يت]شيل|[يت]حمل)$/;
/** After a number, these make it a count of something else. */
const COUNTED =
  /^(?:orders?|customers?|people|tasks?|\w*talab\w*)$|طلب|اوردر|زبون|زباين|عميل|عملاء/;
const ORDERED = /^order(?:s|ed)?$|طلب|talab/;
const DESCRIBES = /^(?:full|late|open|urgent|new|big|small)$/;

/** What a batch holds. Another noun may be that too: see `isOtherPiece`. */
const PIECE =
  /^(?:units?|pieces?|pcs|items?|cookies?|biscuits?|[2q][aei]t[ae]?3[ae]?|we7d\w*)$|^وحد(?:[ةه]|ات)$|^قطع[ةه]?$|^كوكيز?$|^بسكوي?ت$|^حت(?:[ةه]|ت)$/;
/** Parts of a view. "3 fields for each box" says nothing about how much a box holds. */
const VIEW_PART =
  /^(?:fields?|columns?|details?|rows?|lines?|cards?|tables?|names?|views?|\w*tafas[ie]l)$|تفاصيل|تفصيل|عمود|أعمد|اعمد|حقل|حقول|صف(?:وف)?$|سطر|سطور|بطاق|كارت|كروت|اسماء/;
const ONLY = /^(?:only|just|bas+|بس|فقط)$/;
/** Leads from the pieces to their batch: "6 in each box", "٦ لكل صندوق", "6 fel dof3a". */
const IN_BATCH =
  /^(?:in|on|per|to|for|a|each|every|f|f[ei]l?|l[ei]l?|b[ei]l|(?:l[ei]?|b)?k[ou]l+|ف|ف[يى]|علي|على|[لب]?كل)(?: (?:the|a|an|my|of|each|every|one|single|full|el|k[ou]l+|كل))*$/;
/** The same in one word with the batch: "للدفعة". */
const JOINED_TO_BATCH = /^(?:[فب]ال|لل)/;
const PER_BATCH = /(?:^| )(?:per|each|every|\w?[ei]?k[ou]l+|[لب]?كل)(?: |$)/;
/** Between a batch and its size: "batches of 6", "دفعة فيها ٦". */
const OF_SIZE = /^(?:of|with|has|have|size|f[ei]ha|فيها|بها|من)$/;
/** Between two numbers that are said of the same batch: "5 or 6", "5 not 6". */
const BETWEEN = /^(?:or|and|to|not|but not|aw|wala|w|m[eio]?sh|او|ولا|و|ل|الى|الي|مش)?$/;
/** Denies a statement, also in one word with the verb: "مبياخدش", "mabyakhodsh". */
const DENIES_VERB =
  /^(?:not?|t|(?:do|does|did|ca|wo|is)nt|cannot|never|la|m[eio]?sh|ma?[a-z\d]{3,}sh|bala\w*|[وف]?(?:لا|ل[نم]|مش|مو|ليس|بلاش)|[وف]?ما?\p{L}{2,}ش|\p{L}*(?:اخ[دذ]|شيل|حمل|سا?ع)\p{L}*ش)$/u;
/** Orders that say nothing about a capacity: "don't forget", "متخبيش". */
const NOT_ABOUT_CAPACITY =
  /^(?:hide|show|forget|worry|remove|change|touch|ask|m\w*(?:khab|5ab|nsa|2la2)\w*sh)$|خب[يى]|خف[يى]|نس|قلق|عرض|غير/;
/** "مبياخدش", and not "مش". */
const VERB_WITH_NO = /^[\p{L}\d]{4,}(?:ش|sh)$/u;
const NEW_STATEMENT = /^(?:but|and|w|la[ck]i?e?n|و|و?لكن)$/;
const AUXILIARY = /^(?:do|does|did|don|doesn|didn|can|could|couldn|will|would|won|wouldn|is|are)$/;
const ENOUGH = /^(?:enough|kefaya|كفاي[ةه])$/;
/** All that may surround a number that takes the place of a denied one: "only 4", "it's 4", "٤ بس". */
const JUST_NUMBER = /^(?:its?|s|is|but|or|and|aw|la[ck]i?e?n|او|و?لكن)$/;
const MORE_THAN =
  /(?:^| )(?:(?:more|greater|bigger|larger) than|over|above|اك(?:[تث]|ب)ر من|a[kq][tb]ar m[ei]n)$/;
const LESS_THAN =
  /(?:^| )(?:(?:less|fewer|smaller) than|under|below|(?:اقل|اصغر) من|a[2q]al+ m[ei]n)$/;
const AT_MOST = /(?:^| )(?:at most|up to)$/;
const AT_LEAST = /(?:^| )(?:at least|(?:على|علي) الاقل|3al+a? ?(?:el )?a[2q]al+)$/;
/** After a number: "6 or more", "٦ على الأقل". */
const OR_MORE =
  /^(?:(?:or|aw|او) (?:more|over|above|اك[تث]ر|a[kq]tar)(?! (?:than|من|m[ei]n)(?: |$))|at least|(?:على|علي) الاقل|3al+a? ?(?:el )?a[2q]al+)(?: |$)/;
/** Before a number these make it a name or a place in a row: "order 6", "the first 6". */
const LABELS = /^(?:order|number|first|last|next|رقم|اول|اخر|ra[2q]am|awel)$/;
/** With one of these, pieces are counted that are there, not those that fit. */
const COUNTS_PIECES =
  /^(?:ordered|left|remain\w*|missing|طلب(?:ت|وا)?|فاضل|باقي|ناقص|talab(?:et)?|fad[ei]l|ba2[iy])$/;
/** So do these, unless they speak of every batch: "put 6 in each box". */
const PLACES_PIECES =
  /^(?:there|have|has|put|placed?|baked?|فيه|عندي|حط(?:يت|ينا)?|خبز(?:ت|نا)?|3and[iy]|7at+(?:et|eit)?)$/;
/** Speaks of batches of another size, perhaps without saying which. */
const OTHER_SIZE =
  /^(?:sizes?|big\w*|large\w*|small\w*|more|less|fewer|different|another|other|new|change\w*|\w*7agm\w*|\w*akbar|\w*asghar|\w*[kg]ed[ie]d\w*|\w*gha?y+ar\w*)$|حجم|مقاس|كبر|كبير|صغر|صغير|غير|تاني|جديد|اقل|اكتر|اكثر/;

const HOUR = /^(?:hours?|hrs?|(?:el)?s+a*3(?:a|at|et)?)$|^(?:ال|لل|ل|ب|و)?ساع(?:[ةه]|ات)$/;
const MINUTE =
  /^(?:mins?|minutes?|(?:el)?d[aei]?[2q]\w*)$|^(?:ال|لل|ل|ب|و)?(?:دقيق|دقاي|دقائ)\p{L}*$/u;
const TWO_HOURS = /ساعتين$|^s+a*3te+n$/;
const TIME_OF_DAY = /^(?:am|pm|clock)$/;
/** A time of day follows: "at 5", "الساعة 5". */
const BEFORE_TIME =
  /^(?:at|by|before|until|till|after|abl|ba3d|قبل|بعد|(?:el)?s+a*3a|(?:ال)?ساع[ةه])$/;
/** In the same clause, these make a duration a condition on what is shown. */
const ABOUT_PICKUP =
  /^(?:within|due|pick\w*|collect\w*|ready|hid\w*|keep\w*|visible|kh?[ie]la+l|5[ie]la+l|m\w*3a+d\w*|\w*(?:khab|5ab)\w*|\w*stel\w*)$|خلال|[عي]عاد|معاد|موعد|ستلم|ستلام|سليم|خب[يى]|خف/;
const SOON = /^(?:urgent|soon|late|overdue|mest\w*3g\w*|\w*orayeb\w*)$|عاجل|مستعجل|متاخر|قريب/;

const CORRECTS = /^(?:sorry|actually|mean|meant|rather|2?a[sq]e?d[iy]|قصدي|اقصد|عفوا|معلش)$/;
/** Correct only right before a number or a pause: "6, no 5", but not "no batches". */
const NO = /^(?:no|la2?|لا|لأ)$/;

interface Clause {
  words: string[];
  /** It takes back what was said before. */
  corrects: boolean;
}

function clausesOf(text: string): Clause[] {
  const clauses: Clause[] = [];
  let corrects = false;
  const add = (words: string[]) => {
    if (words.length === 0) return;
    clauses.push({ words, corrects });
    corrects = false;
  };
  const parts = text
    .replace(/\p{Nd}{1,2}:\p{Nd}{2}/gu, " clock ")
    .replace(/\p{Nd}+[.,٫]\p{Nd}+/gu, " fraction ")
    .replace(/\b([ap])\.m\b\.?/gi, "$1m")
    .split(/[.,;!?،؛؟\n]+/);
  for (const part of parts) {
    const all =
      normalize(part)
        .replace(/(\d)(?=(?:mins?|minutes?|hours?|hrs?|am|pm)(?![\p{L}\d]))/gu, "$1 ")
        .replace(/(?<!\p{L})و(?=\d)/gu, "و ")
        .match(/[\p{L}\d]+/gu) ?? [];
    let words: string[] = [];
    all.forEach((word, index) => {
      const next = all[index + 1];
      if (CORRECTS.test(word) || (NO.test(word) && (!next || numberOf(next) !== null))) {
        add(words);
        words = [];
        corrects = true;
      } else words.push(word);
    });
    add(words);
  }
  return clauses;
}

function lookUp(table: Record<string, number>, word: string): number | null {
  // Arabic joins "and", "for" and "with" to a word, and gives a number a gender: لخمس, وخمسة.
  const bare = word.replace(/^[ولب]/, "");
  const form = [word, word.replace(/[ةه]$/, ""), bare, bare.replace(/[ةه]$/, "")].find((key) =>
    Object.hasOwn(table, key),
  );
  return form === undefined ? null : (table[form] ?? null);
}

const numberOf = (word: string) => (/^\d+$/.test(word) ? Number(word) : lookUp(NUMBERS, word));

/** Numbers with the index of their first word and the index after their last. */
function numbersIn(words: readonly string[]) {
  const found: { value: number; start: number; end: number }[] = [];
  for (let start = 0; start < words.length; start++) {
    const value = numberOf(words[start] ?? "");
    if (value === null) continue;
    const next = words[start + 1] ?? "";
    const more = numberOf(next) ?? 0;
    const joined =
      // خمسة عشر
      (value < 10 && /^عشر[ةه]?$/.test(next)) ||
      // خمسة وعشرين
      (value < 10 && next.startsWith("و") && more >= 20) ||
      // twenty five
      (/^(?:twenty|thirty|forty)$/.test(words[start] ?? "") && more > 0 && more < 10);
    const end = start + (joined ? 2 : 1);
    found.push({ value: joined ? value + more : value, start, end });
    start = end - 1;
  }
  return found;
}

const isUnitOfTime = (word: string) =>
  HOUR.test(word) || MINUTE.test(word) || TWO_HOURS.test(word) || TIME_OF_DAY.test(word);

/** The numbers that count neither time nor something else, such as orders. */
function plainNumbersIn(words: readonly string[]) {
  return numbersIn(words).filter(({ start, end }) => {
    const [next = "", afterNext = ""] = words.slice(end);
    const counted = DESCRIBES.test(next) ? afterNext : next;
    return (
      !isUnitOfTime(next) &&
      !BEFORE_TIME.test(words[start - 1] ?? "") &&
      !COUNTED.test(counted) &&
      (!BATCH.test(counted) || JOINED_TO_BATCH.test(counted)) &&
      // دفعة واحدة
      !(/^واحد[ةه]$/.test(words[start] ?? "") && BATCH.test(words[start - 1] ?? ""))
    );
  });
}

type Found = ReturnType<typeof numbersIn>[number];

/** Whatever people make, pack or send may stand after a number. It is no word that is known here, and no part of a view. */
const isOtherPiece = (word: string) =>
  /^\p{L}{3,}$/u.test(word) &&
  numberOf(word) === null &&
  !isUnitOfTime(word) &&
  !isAbout(word) &&
  ![
    PIECE,
    VIEW_PART,
    COUNTED,
    DESCRIBES,
    IN_BATCH,
    BETWEEN,
    AUXILIARY,
    DENIES_VERB,
    COUNTS_PIECES,
  ].some((known) => known.test(word));
const isFiller = (word: string) => [PIECE, ONLY, JUST_NUMBER].some((one) => one.test(word));
const isAbout = (word: string) => [HOLDS, TAKES, MACHINE, BATCH].some((one) => one.test(word));

/** Whether these words, which lead to a number, deny that so many fit. */
function denies(words: readonly string[]): boolean {
  return words.some((word, index) => {
    if (!DENIES_VERB.test(word)) return false;
    const after = words.slice(index + 1);
    if (after.some((one) => NEW_STATEMENT.test(one) || (one.startsWith("و") && isAbout(one)))) {
      return false;
    }
    const at = after.findIndex(isAbout);
    const about = after[at] ?? "";
    if ([word, after[0] ?? ""].some((one) => NOT_ABOUT_CAPACITY.test(one))) {
      return at < 0 || BATCH.test(about);
    }
    // "Not big, it fits 6" speaks of the machine. "Not big enough to fit 6" denies.
    const between = after.slice(0, Math.max(at, 0));
    const isRemark =
      !MACHINE.test(about) &&
      !BATCH.test(about) &&
      between.some((one) => OTHER_SIZE.test(one)) &&
      !between.some((one) => ENOUGH.test(one));
    return !isRemark;
  });
}

/** Whether a denial says that so many cannot fit, so that more cannot either. "Not 6" only denies the number. */
function deniesFit(words: readonly string[]): boolean {
  const no = words.findLastIndex((word) => DENIES_VERB.test(word));
  const after = words.slice(no + 1);
  if (after.every((word) => /^(?:be|an?)$/.test(word))) return VERB_WITH_NO.test(words[no] ?? "");
  // "I do not want batches of 6"
  const isOnlyNamed = after.some((word) => MACHINE.test(word) || BATCH.test(word));
  return !isOnlyNamed || after.some((word) => [HOLDS, TAKES, ENOUGH].some((one) => one.test(word)));
}

/** What is said of a number other than that so many fit, and the capacities that this rules out. */
const RULED_OUT = {
  denied: (value: number) => (capacity: number) => capacity === value,
  more: (value: number) => (capacity: number) => capacity <= value,
  less: (value: number) => (capacity: number) => capacity >= value,
  least: (value: number) => (capacity: number) => capacity < value,
  /** The only one that also gives a capacity. */
  most: (value: number) => (capacity: number) => capacity > value,
};

/**
 * The numbers that are denied or a limit, by where they start. "Not 6 or 8" denies both, "not 6 but 4"
 * only the first.
 */
function inexactIn(words: readonly string[]): Map<number, keyof typeof RULED_OUT> {
  const inexact = new Map<number, keyof typeof RULED_OUT>();
  numbersIn(words).forEach(({ start, end }, index, all) => {
    const previous = all[index - 1];
    const before = words.slice(previous?.end ?? 0, start);
    const after = words.slice(end, all[index + 1]?.start).filter((word) => !PIECE.test(word));
    const link = before.filter((word) => !PIECE.test(word)).join(" ");
    // "6 parcels do not fit in my box"
    const no = after.findIndex((word) => DENIES_VERB.test(word));
    const isDeniedAfter =
      !before.some(isAbout) &&
      no >= 0 &&
      after
        .slice(0, no)
        .every((word, at) => AUXILIARY.test(word) || (at === 0 && isOtherPiece(word))) &&
      after.slice(no + 1).some(isAbout);
    const isDenied = denies(before);
    const isLeast = AT_LEAST.test(link) || OR_MORE.test(after.join(" "));
    const kindOf = () => {
      if (MORE_THAN.test(link)) return isDenied ? "most" : "more";
      if (LESS_THAN.test(link)) return isDenied ? "least" : "less";
      if (isDeniedAfter || (isDenied && (isLeast || deniesFit(before)))) return "less";
      if (isDenied) return "denied";
      if (isLeast) return "least";
      if (AT_MOST.test(link)) return "most";
      return previous && BETWEEN.test(link) ? inexact.get(previous.start) : undefined;
    };
    const kind = kindOf();
    if (kind) inexact.set(start, kind);
  });
  return inexact;
}

/**
 * The numbers said to be the size of a batch that follows them, as in "6 pieces in each box", each with the
 * index of its batch. `numbers` are the plain ones of the same words. Whether it is denied is for `inexactIn`.
 * "6 parcels in the box" may say what is in it or what fits, so that number is among the `unsure`.
 */
function sizesBeforeBatch(words: readonly string[], numbers: readonly Found[]) {
  const startsAt = (index: number) => numbers.some(({ start }) => start === index);
  const afterPieces = (index: number) => {
    while (PIECE.test(words[index] ?? "") || ONLY.test(words[index] ?? "")) index++;
    return index;
  };
  const sizes = new Map<Found, number>();
  const unsure = new Set<Found>();
  // From the last to the first, because "5 or 6 per box" says of the 5 what it says of the 6.
  numbers.toReversed().forEach((number, index, reversed) => {
    const next = reversed[index - 1];
    const from = afterPieces(number.end);
    const shared = next && sizes.get(next);
    const isShared = shared !== undefined && BETWEEN.test(words.slice(from, next?.start).join(" "));
    const batch = isShared ? shared : words.findIndex((word, at) => at >= from && BATCH.test(word));
    if (batch < 0) return;

    const between = words.slice(isShared ? afterPieces(next?.end ?? 0) : from, batch);
    const others = between.slice(1).join(" ");
    const isOther = isOtherPiece(between[0] ?? "") && IN_BATCH.test(others);
    const link = isOther ? others : between.join(" ");
    if (!(link ? IN_BATCH.test(link) : JOINED_TO_BATCH.test(words[batch] ?? ""))) return;
    const isEach = PER_BATCH.test(link);
    // "10 units in batches of 6", "in batch 2"
    const hasOwn = !isEach && OF_SIZE.test(words[batch + 1] ?? "") && startsAt(batch + 2);
    if (hasOwn || startsAt(batch + 1)) return;

    const before = words.slice(0, number.start);
    const isCount = before.some(
      (word) => COUNTS_PIECES.test(word) || (!isEach && PLACES_PIECES.test(word)),
    );
    if (isCount || LABELS.test(before.at(-1) ?? "")) return;
    // Whatever they are, so many are in every one.
    if (isEach || !isOther) sizes.set(number, batch);
    else unsure.add(number);
  });
  return { sizes, unsure };
}

export interface Capacities {
  /** Clearly said to be a capacity. */
  certain: number[];
  /** Also those that may be one, if the model reads them so. */
  possible: number[];
}

interface Answer {
  /** The text answers a question about the capacity, so that a number needs no further words. */
  isAnswer?: boolean;
}

/** "The batch size is 6", "my box should be 6". */
const isSize = (words: readonly string[], batch: number, start: number) =>
  words
    .slice(batch + 1, start)
    .every((word) => /^(?:sizes?|is|are|of|now|should|must|be|only|just)$/.test(word));

function readCapacities(text: string, { isAnswer = false }: Answer) {
  type RulesOut = (capacity: number) => boolean;
  let result = { certain: [] as number[], possible: [] as number[], ruledOut: [] as RulesOut[] };
  /** The clause before gave no exact capacity, so this one may give the right one: "it takes 4", "only 4". */
  let mayCorrect = false;
  for (const { words, corrects } of clausesOf(text)) {
    const all = numbersIn(words);
    const plain = plainNumbersIn(words);
    const { sizes, unsure } = sizesBeforeBatch(words, plain);
    const batches = [...sizes.values()];
    const inexact = inexactIn(words);
    const numbers = plain.filter(({ start }) => (inexact.get(start) ?? "most") === "most");
    const has = (pattern: RegExp) => words.some((word) => pattern.test(word));
    const lastBefore = (pattern: RegExp, index: number) =>
      words.slice(0, index).findLastIndex((word) => pattern.test(word));
    const replaces = corrects && result.possible.length > 0 && numbers.length > 0;
    if (replaces) result = { ...result, certain: [], possible: [] };

    // "Batches with less than 6 pieces" limits what is shown and not a capacity.
    const [only] = plain;
    // "It fits 6, sorry, less than 6": nothing but the limit, so it is still about how much fits.
    const isAddition =
      result.possible.length > 0 &&
      (corrects || (only && only.start <= 3 && words.slice(only.end).every((w) => PIECE.test(w))));
    const isLimitOfCapacity =
      isAnswer ||
      mayCorrect ||
      isAddition ||
      has(MACHINE) ||
      has(HOLDS) ||
      (has(BATCH) && has(TAKES));
    const ruledOut = plain.flatMap((number): RulesOut[] => {
      const kind = inexact.get(number.start);
      const ofBatch = words[lastBefore(BATCH, number.start) + 1] === "of" && has(BATCH);
      return kind &&
        (isLimitOfCapacity || sizes.has(number) || ofBatch || (kind === "denied" && has(BATCH)))
        ? [RULED_OUT[kind](number.value)]
        : [];
    });
    const isLeft = (value: number) => !ruledOut.some((rulesOut) => rulesOut(value));
    result = {
      certain: result.certain.filter(isLeft),
      possible: result.possible.filter(isLeft),
      ruledOut: [...result.ruledOut, ...ruledOut],
    };
    const isCorrection =
      (mayCorrect || ruledOut.length > 0) &&
      (has(TAKES) || words.every((word) => numberOf(word) !== null || isFiller(word)));
    mayCorrect = ruledOut.length > 0;

    for (const number of numbers) {
      const { value, start } = number;
      // Beyond a limit, only a number that is said to fit or to replace another is one: "it fits 8", "but 8".
      const before = words.slice(all.findLast(({ end }) => end <= start)?.end ?? 0, start);
      const isStated =
        corrects ||
        before.some((word) => HOLDS.test(word) || TAKES.test(word)) ||
        before.every(isFiller);
      if (!isStated && result.ruledOut.some((rulesOut) => rulesOut(value))) continue;
      const machine = lastBefore(MACHINE, start);
      const batch = lastBefore(BATCH, start);
      const certain =
        isAnswer ||
        replaces ||
        isCorrection ||
        has(HOLDS) ||
        (has(MACHINE) && has(TAKES)) ||
        (machine >= 0 && start - machine <= 3) ||
        sizes.has(number) ||
        (batch >= 0 &&
          !batches.includes(batch) &&
          (start - batch <= 2 || isSize(words, batch, start)));
      if (certain) result.certain.push(value);
      if (
        certain ||
        unsure.has(number) ||
        (machine >= 0 && !words.slice(machine, start).some((word) => ORDERED.test(word)))
      ) {
        result.possible.push(value);
        result.ruledOut = result.ruledOut.filter((rulesOut) => !rulesOut(value));
      }
    }
  }
  return result;
}

/** The capacities in a text, after its own corrections. A number that is denied or only a limit is none. */
export function capacitiesIn(text: string, answer: Answer = {}): Capacities {
  const { certain, possible } = readCapacities(text, answer);
  return { certain: [...new Set(certain)], possible: [...new Set(possible)] };
}

/** Whether a text says that a capacity is wrong, as "it does not fit 6" and "less than 6" do of 6. */
export function ruledOutCapacitiesIn(text: string, answer: Answer = {}) {
  const { ruledOut } = readCapacities(text, answer);
  return (capacity: number): boolean => ruledOut.some((rulesOut) => rulesOut(capacity));
}

export interface Duration {
  /** Null when the length is not understood. */
  minutes: number | null;
  /** True when it is a condition on what is shown, not just a remark. */
  aboutPickup: boolean;
}

export function durationsIn(text: string): Duration[] {
  return clausesOf(text).flatMap(({ words }) => {
    const aboutPickup = words.some((word) => ABOUT_PICKUP.test(word));
    const found: { minutes: number | null; end: number }[] = [];
    const numbers = numbersIn(words);
    words.forEach((word, index) => {
      let before = index - 1;
      while (/^(?:an?|of|من)$/.test(words[before] ?? "")) before--;
      const previous = words[before] ?? "";
      const number = numbers.find(({ end }) => end === index);

      if (TWO_HOURS.test(word) || HOUR.test(word)) {
        if (BEFORE_TIME.test(word) && numberOf(words[index + 1] ?? "") !== null) return;
        const base = TWO_HOURS.test(word)
          ? 120
          : previous === "fraction"
            ? null
            : (lookUp(PARTS, previous) ?? (number ? number.value * 60 : 60));
        let end = index + 1;
        while (/^(?:and|an?|w|و)$/.test(words[end] ?? "")) end++;
        const isJoined = end > index + 1 || (words[end] ?? "").startsWith("و");
        const extra = isJoined ? lookUp(PARTS, words[end] ?? "") : null;
        found.push({
          minutes: base === null ? null : base + (extra ?? 0),
          end: extra === null ? index + 1 : end + 1,
        });
      } else if (MINUTE.test(word)) {
        const last = found.at(-1);
        const joint = number && words.slice(last?.end ?? 0, number.start + 1).join(" ");
        // "an hour and 10 minutes" is one duration.
        if (number && last?.minutes && /^(?:(?:and|w|و) \S+|و\S+)$/.test(joint ?? "")) {
          last.minutes += number.value;
          last.end = index + 1;
        } else found.push({ minutes: number?.value ?? null, end: index + 1 });
      }
    });
    return found.map(({ minutes }) => ({ minutes, aboutPickup }));
  });
}

const someWord = (text: string, pattern: RegExp) =>
  clausesOf(text).some(({ words }) => words.some((word) => pattern.test(word)));

/** Speaks of a machine or of how much fits, without giving a number that would be a capacity. */
export const mentionsCapacity = (text: string) => someWord(text, MACHINE) || someWord(text, HOLDS);

/** Whether the words leave open that another capacity is meant than the one in use. */
export const mayChangeCapacity = (text: string) =>
  mentionsCapacity(text) ||
  someWord(text, OTHER_SIZE) ||
  clausesOf(text).some(({ words }) => plainNumbersIn(words).length > 0);

/** Whether these words appear in the text in this order, whatever stands between them but letters. */
export function quotes(text: string, words: string): boolean {
  const flat = (from: string) => ` ${(normalize(from).match(/[\p{L}\p{N}]+/gu) ?? []).join(" ")} `;
  const sought = flat(words);
  return sought.trim() !== "" && flat(text).includes(sought);
}

/** Too common to say what a text is about. */
const COMMON =
  /^(?:when\w*|while|with|that|this|from|have|need|want|show|tasks?|orders?|lamma|3ayez\w*|3ayz\w*|عايز\w*|المهام)$/;

/**
 * Whether a text shares a telling word with a situation, by its beginning: "planning" and "plan". Without
 * one it may still be about it, in other words or another language.
 */
export function sharesTopic(text: string, situation: string): boolean {
  const topics = (from: string) =>
    clausesOf(from).flatMap(({ words }) =>
      words
        .filter((word) => word.length >= 4 && !COMMON.test(word))
        .map((word) => word.slice(0, 4)),
    );
  const sought = topics(situation);
  return topics(text).some((topic) => sought.includes(topic));
}

export const mentionsTimeOfDay = (text: string) =>
  clausesOf(text).some(({ words }) =>
    words.some(
      (word, index) =>
        TIME_OF_DAY.test(word) ||
        (BEFORE_TIME.test(word) && numberOf(words[index + 1] ?? "") !== null),
    ),
  );

const URGENT = /^(?:urgent(?:ly)?|\w*mest\w*3g\w*)$|عاجل|مستعجل/;
const FIRST =
  /^(?:first|top|ahead|(?:el|al)?a[wu]+[ae]?l|fo+[2q]|(?:ال|ل|ف)?اولا?|(?:ل)?فوق|(?:ب?ال)?بداي[هة])$/;
/** With one of these, "urgent" and "first" may mean something else. */
const NOT_SIMPLY_FIRST =
  /^(?:not?|dont|t|never|without|remove|stop|normal|last|bottom|except|la2?|m[ei]?sh|bala\w*|shil\w*|3ad[iy]\w*|a[k5]h?[ei]r|لا|مش|ما|بلاش|بدون|غير|شيل|الغ[يى]?|(?:ال)?عادي[هة]?|(?:ال)?اخر)$/;
const ORDERING = /^(?:sort\w*|order\w*|rat+[ei]b\w*|tart[ei]b\w*)$|رتب|ترتيب/;

const isSimplyUrgentFirst = (text: string) =>
  clausesOf(text).some(
    ({ words }) =>
      words.some((word) => URGENT.test(word)) &&
      words.some((word) => FIRST.test(word)) &&
      !words.some((word) => NOT_SIMPLY_FIRST.test(word)),
  );

/** "Urgent first", unless a later answer speaks of the order again. */
export const asksUrgentFirst = (request: string, earlier = "") =>
  isSimplyUrgentFirst(request) ||
  (isSimplyUrgentFirst(earlier) &&
    ![URGENT, FIRST, ORDERING].some((pattern) => someWord(request, pattern)));

const FULL = /^(?:full(?:er|est)?|maly?an\w*|kamla)$|مليان|ممتلئ|كامل/;
const EMPTY = /^(?:empt(?:y|ier|iest)|fad[iy]\w*)$|فاضي|فارغ/;
/** "Half full", "least full" and "almost empty" first are wishes of their own, which the model reads. */
const HARDLY =
  /^(?:half|least|less|partly|partially|nearly|almost|hardly|nos+|a2al+|ta2riban)$|^(?:ال)?(?:نص|نصف|اقل|تقريبا)$/;
/** Then "first" belongs to this word, or it is a filter. */
const ANOTHER_ORDER =
  /^(?:only|earl\w+|late\w*|urgent\w*|due|soon\w*|old\w*|new\w*|most|few\w*|big\w*|small\w*|large\w*|bas+|a2rab|ba[ds]ri)$|^(?:ال)?(?:بس|فقط|اقرب|اقدم|احدث|اكبر|اصغر|اكتر|مستعجل\S*|عاجل\S*|بدري)$/;

/** The direction of "full batches first" or "the emptiest on top", if somebody simply says so. */
function fullnessFirstIn(text: string): "asc" | "desc" | null {
  const wishes = clausesOf(text).flatMap(({ words }) => {
    if (words.some((word) => NOT_SIMPLY_FIRST.test(word) || HARDLY.test(word))) return [];
    return words.flatMap((word, index) => {
      const wish: "asc" | "desc" | null = FULL.test(word)
        ? "asc"
        : EMPTY.test(word)
          ? "desc"
          : null;
      const after = words.slice(index + 1, index + 7);
      const first = after.findIndex((one) => FIRST.test(one));
      const isPlain = first !== -1 && !after.slice(0, first).some((one) => ANOTHER_ORDER.test(one));
      return wish && isPlain ? [wish] : [];
    });
  });
  const [only, ...others] = new Set(wishes);
  return only !== undefined && others.length === 0 ? only : null;
}
/** The same in an earlier request, unless the later answer speaks of the order again. */
export const asksFullnessFirst = (request: string, earlier = "") =>
  fullnessFirstIn(request) ??
  ([FULL, EMPTY, FIRST, ORDERING].some((pattern) => someWord(request, pattern))
    ? null
    : fullnessFirstIn(earlier));

const LIMITED_TIME =
  /^(?:now|today|tonight|tomorrow|once|temporar\w*|moment|meanwhile|time|until|till|during|while|session|minutes?|hours?|day|week|month|morning|evening|\w*na?hard[ae]\w*|d[ei]lwa2\w*|(?:el)?mar+a\w*|mo2a[2q]\w*|la7ad|le?gha+yet|7al[iy]+an|(?:el)?(?:yo+m|sa3a|osbo+3|sha[7h]r))$|نهارد|دلوقت|الان$|حاليا|م[ؤو]قت|^(?:ال|ل|ب|ف)*(?:مر[ةه]|يوم|ليل[ةه]|ساع[ةه]|اسبوع|شهر)$|^لحد$|^لغاي[ةه]$/;

/** Anything that could limit a wish to a time or an occasion. Whether it does is for the model to say. */
export const mentionsLimitedTime = (text: string) => someWord(text, LIMITED_TIME);

const EVERYWHERE = /^(?:everywhere|anywhere|globally)$/;
const EVERY =
  /^(?:all|every|each|any|both|whole|entire|(?:f[ei]?)?k[ou]l+\w*|gam[ei]+3\w*|ay+)$|^[فبلو]?(?:كل(?:ها|هم)?|جميع|كاف[هة]|اي)$/;
const PLACE =
  /^(?:(?:el|al)?(?:work)?spaces?|places?|pages?|screens?|sections?|apps?|(?:el|al)?(?:makan|amaken|saf7\w*|shasha\w*|mesa7\w*)|7et+a\w*)$|مساح|مكان|اماكن|صفح|شاش|اقسام|قسم|حت[هةت]|تطبيق|برنامج/;

/**
 * True for "everywhere" and "in all my workspaces". Words such as "always" say how long, not where, and
 * "all my tasks" is about one kind of work.
 */
export const mentionsEveryWorkspace = (text: string) =>
  clausesOf(text).some(({ words }) =>
    words.some(
      (word, index) =>
        EVERYWHERE.test(word) ||
        (EVERY.test(word) &&
          words.slice(Math.max(0, index - 2), index + 4).some((near) => PLACE.test(near))),
    ),
  );

const MEMORY =
  /^(?:remember\w*|memor\w+|preferences?|settings?|defaults?|habits?|know|known|learn\w*|saved?|stored?|forg[eo]t\w*|delete|remove|erase|\w*fak[ei]r\w*|\w*3[ae]?r[ae]?f\w*|\w*tafd[ie]l\w*|\w*7af[ae]z\w*|ma7fo\w*|[ei]nsa\w*|[ei]msa7\w*)$|فاكر|فتكر|تذكر|ذاكر|عارف|تعرف|تفضيل|حفوظ|حافظ|حفظ|انس[يى]|امسح|احذف/;
const ABOUT_ME = /\b(?:about|on) me\b|(?<!\p{L})عن[يى](?!\p{L})|\b3an+[iy]\b/u;

/** The person speaks of what is known or remembered, to see it or to have it forgotten. */
export const mentionsMemory = (text: string) =>
  someWord(text, MEMORY) || ABOUT_ME.test(normalize(text));

/** An order to remember. In Arabic only the forms of an order: "تفتكر" can be a question. */
const REMEMBER =
  /^(?:remember|memori[sz]e|2?[eia]ft[ei]?k[ei]?r[iyo]?|2?[ei][7h]f[ae]z[iyo]?|[ei]tza?k+[ae]r[iyo]?|sag+[ei]l[iy]?)$|^[وف]?(?:افتكر|اتذكر|تذكر|احفظ|سجل)(?:[يى]|وا|ها|ه|ل[يى])?$/;
/** "Do not forget", which is such an order only before "that" or "I". */
const NOT_FORGET = /^m[ae]?t[ei]?ns[aei]+\w*sh$|^[وف]?ما?تنس\p{L}*ش$/u;
const THAT = /^(?:that|i|en+[iyou]*|ان(?:[يى]|ا|ه|ها)?)$/;
/** An order can follow these. Elsewhere, as in "what do you remember", it is none. */
const BEFORE_ORDER =
  /^(?:and|also|then|please|pls|w|we|wa|و|كمان|kaman|فضلك|سمحت|fadlak|fadlek|sama7t[iy]?)$/;
const DENIES = /^(?:dont|don|not|never|no)$/;

/**
 * The person tells the agent to remember something. "Remember to" and "do not forget the urgent ones" only
 * stress a request, and "do not remember this" is the opposite.
 */
export const asksToRemember = (text: string) =>
  clausesOf(text).some(({ words }) =>
    words.some((word, index) => {
      const before = words.slice(0, index);
      const [next = ""] = words.slice(index + 1);
      if (NOT_FORGET.test(word)) return THAT.test(next);
      if (word === "forget") {
        return /(?:^| )(?:dont|don t|do not|never)$/.test(before.join(" ")) && THAT.test(next);
      }
      if (!REMEMBER.test(word) || next === "to") return false;
      return (
        index === 0 ||
        /^[وف]\p{L}{3}/u.test(word) ||
        BEFORE_ORDER.test(before.at(-1) ?? "") ||
        (before.slice(-2).join(" ") === "you to" && !before.some((one) => DENIES.test(one)))
      );
    }),
  );

/** Whether words that are said to name a person hold more than an order to remember: "eftker" is no name. */
export const canBeName = (text: string) =>
  clausesOf(text).some(({ words }) =>
    words.some(
      (word) =>
        ![REMEMBER, NOT_FORGET, MEMORY, THAT, BEFORE_ORDER].some((pattern) => pattern.test(word)),
    ),
  );

const LASTING = [
  "always|forever|permanently|constantly|generally|in general|by default|from now on(?:wards?)?",
  "(?:every|each) time|all the time|at all times|any ?time|unconditional(?:ly)?",
  "(?:null|none|n a|no condition)",
  "داي?ما|دائما|عموما|باستمرار|للابد|علي طول|على طول|طول الوقت|بشكل (?:دائم|عام)|(?:في )?كل (?:مر[هة]|وقت|الاوقات)",
  "من (?:هنا|الان|دلوقتي|دلوقت|النهارد[هة]) (?:و ?رايح|فصاعدا)",
  "da[iy2]?[ei]?man?|3omoman|3ala to+l|to+l el wa2t|(?:f[ei] )?k[ou]l (?:mar+a|wa2t)",
  "m[ei]n (?:hena|delwa2t[iy]?|el ?nahard[ae]h?) (?:w ?)?ray[ei]?7",
].join("|");
const ONLY_LASTING = new RegExp(`^(?:${LASTING})(?: (?:(?:and|w|و) ?)?(?:${LASTING}))*$`);

/**
 * True for "always" or "from now on" and nothing else: that says how long, and names no situation. "Always
 * when I plan my week" does name one.
 */
export const namesNoSituation = (condition: string) =>
  ONLY_LASTING.test(
    normalize(condition)
      .replace(/[^\p{L}\d]+/gu, " ")
      .trim(),
  );

/** "Urgent" or "soon": a condition on pickups without a number. */
export const mentionsUrgency = (text: string) => someWord(text, SOON);

/** What a bare number would mean as the answer to this question. */
export function askedFor(question: string): "capacity" | "minutes" | "hours" | null {
  if (someWord(question, MINUTE)) return "minutes";
  if (someWord(question, HOUR)) return "hours";
  if (someWord(question, MACHINE) || someWord(question, HOLDS)) return "capacity";
  const isHowMany = someWord(question, /^(?:many|size|kam|ka+m)$|كم|كام|حجم/);
  return isHowMany && someWord(question, BATCH) ? "capacity" : null;
}

/** The only number in a short answer, or null. */
export function soleNumberIn(text: string): number | null {
  const numbers = clausesOf(text).flatMap(({ words }) => numbersIn(words));
  return numbers.length === 1 ? (numbers[0]?.value ?? null) : null;
}
