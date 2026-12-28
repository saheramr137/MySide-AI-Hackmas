import { normalize, WORDS } from "./phrases.js";

/*
 * Finds the few facts in a person's words that an answer must not contradict: oven capacities, durations,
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

const OVEN = /^ovens?$|^(?:el|al)?f[ou]rn\w*$|فرن/;
const TRAY = /^trays?$|^(?:el|al)?s[aei]n[ei]y\w*$|^(?:el|al)?sawan\w*$|صيني|صوان/;
/** Says a capacity by itself: "holds 6", "سعته ٦". */
const HOLDS = /^(?:fits?|holds?|capacity|batch|\w*ysa3)$|^(?:ال|و|ب)?سع(?:[ةه]$|ت)|يتسع|[يت]ساع$/;
/** Says a capacity only of an oven: "takes 6", "بيشيل ٦". */
const TAKES = /^takes?$|(?:khod|5od|sh[ei]+l)$|(?:[يت]اخ[دذ]|[يت]شيل|[يت]حمل)$/;
/** After a number, these make it a count of something else. */
const COUNTED =
  /^(?:orders?|customers?|people|tasks?|\w*talab\w*)$|طلب|اوردر|زبون|زباين|عميل|عملاء/;
const ORDERED = /^order(?:s|ed)?$|طلب|talab/;
const DESCRIBES = /^(?:full|late|open|urgent|new|big|small)$/;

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
/** Correct only right before a number or a pause: "6, no 5", but not "no trays". */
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
      !TRAY.test(counted)
    );
  });
}

export interface Capacities {
  /** Clearly said to be a capacity. */
  certain: number[];
  /** Also those that may be one, if the model reads them so. */
  possible: number[];
}

/**
 * The capacities in a text, after its own corrections. With `isAnswer`, the text answers a question about
 * the capacity, so that a number needs no further words.
 */
export function capacitiesIn(text: string, { isAnswer = false } = {}): Capacities {
  let result: Capacities = { certain: [], possible: [] };
  for (const { words, corrects } of clausesOf(text)) {
    const numbers = plainNumbersIn(words);
    const has = (pattern: RegExp) => words.some((word) => pattern.test(word));
    const lastBefore = (pattern: RegExp, index: number) =>
      words.slice(0, index).findLastIndex((word) => pattern.test(word));
    const replaces = corrects && result.possible.length > 0 && numbers.length > 0;
    if (replaces) result = { certain: [], possible: [] };

    for (const { value, start } of numbers) {
      const oven = lastBefore(OVEN, start);
      const tray = lastBefore(TRAY, start);
      const certain =
        isAnswer ||
        replaces ||
        has(HOLDS) ||
        (has(OVEN) && has(TAKES)) ||
        (oven >= 0 && start - oven <= 3) ||
        (tray >= 0 && start - tray <= 2);
      if (certain) result.certain.push(value);
      if (certain || (oven >= 0 && !words.slice(oven, start).some((word) => ORDERED.test(word)))) {
        result.possible.push(value);
      }
    }
  }
  return { certain: [...new Set(result.certain)], possible: [...new Set(result.possible)] };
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

/** Speaks of an oven or of how much fits, without giving a number that would be a capacity. */
export const mentionsCapacity = (text: string) => someWord(text, OVEN) || someWord(text, HOLDS);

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
  /^(?:first|top|ahead|(?:el|al)?a[wu]+[ae]?l|fo+[2q]|(?:ال|ل|ف)?اول|(?:ل)?فوق|(?:ب?ال)?بداي[هة])$/;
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
  if (someWord(question, OVEN) || someWord(question, HOLDS)) return "capacity";
  const isHowMany = someWord(question, /^(?:many|size|kam|ka+m)$|كم|كام|حجم/);
  return isHowMany && someWord(question, TRAY) ? "capacity" : null;
}

/** The only number in a short answer, or null. */
export function soleNumberIn(text: string): number | null {
  const numbers = clausesOf(text).flatMap(({ words }) => numbersIn(words));
  return numbers.length === 1 ? (numbers[0]?.value ?? null) : null;
}
