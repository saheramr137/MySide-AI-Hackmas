import type { Locale, ViewSpec } from "@myside/contracts";
import type { Interpretation, Interpreter } from "./interpreter.js";

/**
 * NOT AI. Understands a small, fixed set of phrasings in English and Arabic, and says so when it does
 * not understand. A phrase must match from start to end, so "don't show full batches" is never taken for
 * its opposite. The views it returns are still calculated and tested on live records.
 */
export const interpretPhrases: Interpreter = ({ request, workspace, locale }, context) => {
  const text = normalize(request);
  return Promise.resolve(
    (workspace === "tasks" ? readTaskRequest(text) : readOrderRequest(text, locale, context)) ?? {
      kind: "failure",
      reason: MONEY.test(text) && context.role === "baker" ? "not_permitted" : "not_supported",
    },
  );
};

const DEFAULT_CAPACITY = 6;
const MONEY =
  /\b(prices?|payments?|paid|revenue|cost|money)\b|سعر|أسعار|اسعار|دفع(?![ةه]|ات|تين)|مدفوع|إيراد|ايراد|فلوس/;

export const WORDS: Record<string, number> = {
  ...{ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 },
  ...{ eleven: 11, twelve: 12, thirty: 30 },
  ...{ اربع: 4, خمس: 5, ست: 6, سبع: 7, ثماني: 8, تسع: 9, عشر: 10 },
};
const NUMBER = `(\\d{1,3}|${Object.keys(WORDS).join("|")})`;
const toNumber = (text: string) => WORDS[text] ?? Number(text);

export function normalize(request: string): string {
  return request
    .toLowerCase()
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/[أإآ]/g, "ا")
    .replace(/[\u064B-\u0652]/g, "")
    .replace(/[\s.!؟?،,]+/g, " ")
    .trim();
}

const phrase = (...alternatives: string[]) => new RegExp(`^(?:${alternatives.join("|")})$`);

/** What people call a batch, and the units in it. The page says "batches". The others are words that people may use for it. */
const BATCHES = "(?:batches|boxes|trays)";
const BATCHES_AR = "(?:دفعات|صناديق|صواني)";
const UNITS = "(?: (?:units|items|pieces|cookies))?";
const FULL_BATCHES = phrase(
  `(?:please )?(?:only show|show(?: me)? only|show(?: me)?) (?:the )?full ${BATCHES}(?: only)?`,
  `full ${BATCHES} only`,
  `(?:اعرض |اظهر )?ال${BATCHES_AR} الممتلئة فقط`,
);
const FULL_BATCHES_AND_SOON = phrase(
  `(?:only )?show (?:only )?full ${BATCHES} (?:and|plus) (?:anything due|pickups|orders due) (?:in|within) ${NUMBER} min(?:ute)?s?`,
  `(?:اعرض )?ال${BATCHES_AR} الممتلئة وما (?:يستلم|يحل موعده) خلال ${NUMBER} دقيقة`,
);
const BATCHES_OF = phrase(
  `my capacity is (?:only )?${NUMBER}${UNITS}(?: at a time)?`,
  `my (?:machine|oven|box|batch) (?:only )?(?:fits|holds|takes)(?: only)? ${NUMBER}${UNITS}(?: at a time)?`,
  `(?:show(?: me)? )?${BATCHES} of ${NUMBER}`,
  `سعتي ${NUMBER} (?:وحدات|وحدة|قطع|قطعة)(?: فقط)?(?: في المرة)?`,
  `(?:فرني|مكنتي|ماكينتي) يتسع ل ?${NUMBER} (?:قطع|وحدات) فقط في المرة`,
  `(?:اعرض )?(?:دفعات|صناديق|صوان|صواني) سعتها ${NUMBER}`,
);
const ALL_BATCHES = phrase(
  `(?:show(?: me)? )?(?:all (?:the )?)?${BATCHES}`,
  `(?:اعرض )?(?:كل )?ال${BATCHES_AR}`,
);
const BIGGEST = phrase(
  "show(?: me)? the biggest orders first(?: as cards)?",
  "biggest orders first",
  "اعرض اكبر الطلبات اولا(?: كبطاقات)?",
);
const EARLIEST = phrase(
  "show(?: me)? the (?:earliest|next) (?:deadlines?|pickups?) first(?: as cards)?",
  "earliest (?:deadlines?|pickups?) first",
  "اعرض الاقرب (?:موعدا|استلاما) اولا(?: كبطاقات)?",
);
const FOCUS = phrase("help me focus", "what should i do(?: next)?", "ساعدني على التركيز");
const URGENT_TASKS = phrase(
  "show(?: me)? my tasks as cards urgent (?:ones )?first",
  "urgent tasks first",
  "اعرض مهامي كبطاقات العاجلة اولا",
);

function readOrderRequest(
  text: string,
  locale: Locale,
  { currentView }: Parameters<Interpreter>[1],
): Interpretation | null {
  const usual = currentView?.source === "trays" ? currentView.capacity : DEFAULT_CAPACITY;

  if (FULL_BATCHES.test(text)) return batches(usual, { rule: "full_trays_only" });
  const soon = lastGroup(FULL_BATCHES_AND_SOON.exec(text));
  if (soon) {
    const minutes = toNumber(soon);
    if (minutes < 1 || minutes > 240) return null;
    return batches(usual, { rule: "full_trays_only", keepPickupsWithinMinutes: minutes });
  }
  const size = lastGroup(BATCHES_OF.exec(text));
  if (size) {
    const capacity = toNumber(size);
    return capacity >= 1 && capacity <= 48 ? batches(capacity, { rule: "all" }) : null;
  }
  if (ALL_BATCHES.test(text)) return batches(usual, { rule: "all" });
  if (BIGGEST.test(text)) return orders({ field: "baked", direction: "desc" });
  if (EARLIEST.test(text)) return orders({ field: "pickup", direction: "asc" });
  if (FOCUS.test(text)) return { kind: "question", ...FOCUS_QUESTION[locale] };
  return null;
}

function readTaskRequest(text: string): Interpretation | null {
  if (!URGENT_TASKS.test(text)) return null;
  return {
    kind: "view",
    view: {
      schemaVersion: 1,
      source: "tasks",
      layout: "cards",
      fields: ["priority"],
      sort: { field: "priority", direction: "asc" },
    },
  };
}

/** The number a phrase captured, whichever of its alternatives matched. */
const lastGroup = (match: RegExpExecArray | null) => match?.slice(1).find(Boolean);

type TrayView = Extract<ViewSpec, { source: "trays" }>;
type OrderView = Extract<ViewSpec, { source: "orders" }>;

const batches = (capacity: number, visibility: TrayView["visibility"]): Interpretation => ({
  kind: "view",
  view: {
    schemaVersion: 1,
    source: "trays",
    layout: "cards",
    fields: ["contents", "pickup"],
    capacity,
    visibility,
  },
});

const orders = (sort: NonNullable<OrderView["sort"]>): Interpretation => ({
  kind: "view",
  view: { schemaVersion: 1, source: "orders", layout: "cards", fields: ["pickup", "baked"], sort },
});

/** Each choice is itself a phrase that is understood. */
const FOCUS_QUESTION: Record<Locale, { question: string; choices: string[] }> = {
  en: {
    question: "What would help most right now?",
    choices: ["Show the earliest deadlines first", "Show the biggest orders first, as cards"],
  },
  ar: {
    question: "ما الذي يساعدك أكثر الآن؟",
    choices: ["اعرض الأقرب موعدًا أولًا", "اعرض أكبر الطلبات أولًا كبطاقات"],
  },
};
