import type {
  FlagOp,
  FocusContent,
  FocusItem,
  FocusMeasure,
  FocusPeriod,
  FocusView,
  GoalPeriod,
  Phrase,
} from "@myside/contracts";
import { digits, isolated, plainName, WORDS } from "../dataset-api/answer-words.js";
import { isNameable } from "../datasets/phrasing.js";
import type { DatasetProfile, FieldProfile } from "../datasets/profile.js";
import { plainWords } from "../memory/public-words.js";
import { sayPeriod } from "./periods.js";

/* What can be followed in a table, and how it is called. It follows from what the columns can do, and from no word in their names. */

export const fieldOf = ({ fields }: DatasetProfile, name: string | null) =>
  fields.find((field) => field.name === name);

const isOpen = ({ ambiguities }: FieldProfile) =>
  ambiguities.some(({ kind, assumed }) => assumed === null && kind !== "time_of_day");

/** What a column is followed by: its total if its values add up to something, and otherwise their average. Null if nothing can be said. */
export function measureOf(field: FieldProfile): FocusMeasure | null {
  if (field.totalsOnly || isOpen(field) || !isNameable(field.name)) return null;
  const { measure } = field.can;
  const adds = field.type === "money" || field.type === "number";
  if (adds && !field.unadded && !field.level && measure.includes("sum"))
    return { op: "sum", field: field.name };
  return ["money", "number", "percent"].includes(field.type) && measure.includes("avg")
    ? { op: "avg", field: field.name }
    : null;
}
export const COUNT: FocusMeasure = { op: "count", field: null };

/** Amounts of money first, because their unit says that they can be added. */
export function measuresIn(profile: DatasetProfile): FocusMeasure[] {
  const found = profile.fields.flatMap((field) => {
    const measure = measureOf(field);
    return measure
      ? [{ measure, rank: field.type === "money" ? 0 : field.type === "number" ? 1 : 2 }]
      : [];
  });
  return [
    ...found.toSorted((one, other) => one.rank - other.rank).map(({ measure }) => measure),
    COUNT,
  ];
}

/** What a table can be looked at by: what has a few values, the fewest last, so that the first says most. */
export function breakdownsIn({ fields }: DatasetProfile): FieldProfile[] {
  return fields.filter(
    (field) =>
      field.can.group &&
      !field.totalsOnly &&
      isNameable(field.name) &&
      (field.type === "boolean" ||
        (field.type === "category" &&
          (field.values?.length ?? 0) >= 2 &&
          (field.values?.length ?? 0) <= 40)),
  );
}

/** The day that a record is about. The one that a rule was made with, as long as it is there. */
export function dateIn({ fields }: DatasetProfile, usual?: string | null) {
  const days = fields.filter(
    (field) =>
      field.type === "date" &&
      field.can.group &&
      field.range &&
      !isOpen(field) &&
      !field.totalsOnly,
  );
  return usual === undefined || usual === null ? days[0] : days.find(({ name }) => name === usual);
}
/** What records can be picked by: their number, one by one. */
export const flagsIn = ({ fields }: DatasetProfile): FieldProfile[] =>
  fields.filter(
    (field) =>
      ["number", "money", "percent"].includes(field.type) &&
      field.can.filter.includes("more_than") &&
      (field.currencies?.length ?? 1) === 1 &&
      !isOpen(field) &&
      isNameable(field.name),
  );

export const isSame = (one: FocusMeasure, other: FocusMeasure) =>
  one.op === other.op && one.field === other.field;
export const keyOf = ({ op, field }: FocusMeasure) => `${op}:${field ?? ""}`;
/** As the engine takes it. */
export const planMeasure = ({ op, field }: FocusMeasure, as: string) =>
  field === null ? { as, op } : { as, op, field };
/** The unit of its values, if they have one. */
export function unitOf(profile: DatasetProfile, { field: name }: FocusMeasure): string | null {
  const field = fieldOf(profile, name);
  if (field?.type === "percent") return "%";
  return field?.currencies?.length === 1 ? (field.currencies[0] ?? null) : null;
}

/** How a rule was understood when it was confirmed. Kept beside it, and looked at again with every version of the data. */
export interface Basis {
  dateField?: string | null | undefined;
}
type Problem = NonNullable<FocusItem["problem"]>;

/** Why it cannot be used with the data of now, if it cannot. Nothing old is shown in its place. */
export function problemOf(
  content: FocusContent,
  profile: DatasetProfile,
  basis: Basis = {},
): Problem | null {
  const problemWith = (measure: FocusMeasure): Problem | null => {
    if (measure.field === null) return null;
    const field = fieldOf(profile, measure.field);
    if (!field) return "column_gone";
    if (field.totalsOnly) return "totals_only";
    const isMeasured =
      field.can.measure.includes(measure.op) && !(measure.op === "sum" && field.level);
    return isMeasured ? null : "column_gone";
  };
  const dated = (): Problem | null =>
    dateIn(profile, basis.dateField) ? null : basis.dateField ? "column_gone" : "no_date";
  /** "300 EGP" says nothing about dollars, and an amount in several currencies is none. */
  const sameUnit = (measure: FocusMeasure, unit: string | null | undefined): Problem | null => {
    const field = fieldOf(profile, measure.field);
    if (field?.type === "money" && (field.currencies?.length ?? 0) > 1) return "unit_changed";
    return unit === undefined || unit === unitOf(profile, measure) ? null : "unit_changed";
  };
  switch (content.kind) {
    case "metrics": {
      const problems = content.measures.map(problemWith);
      return problems.includes(null) ? null : (problems[0] ?? null);
    }
    case "goal":
      return problemWith(content.measure) ?? dated() ?? sameUnit(content.measure, content.unit);
    case "flag": {
      const field = fieldOf(profile, content.field);
      if (!field) return "column_gone";
      if (field.totalsOnly) return "totals_only";
      const about: FocusMeasure = { op: "sum", field: content.field };
      const unit = sameUnit(about, content.unit);
      if (unit) return unit;
      if (!flagsIn(profile).includes(field)) return "column_gone";
      if (content.by !== null && !fieldOf(profile, content.by)?.can.group) return "column_gone";
      return dated();
    }
    case "breakdown":
      return breakdownsIn(profile).some(({ name }) => name === content.field)
        ? null
        : "column_gone";
    case "meaning":
      return fieldOf(profile, content.field) ? null : "column_gone";
    case "situation": {
      const { by } = content.then;
      return by === undefined || breakdownsIn(profile).some(({ name }) => name === by)
        ? null
        : "column_gone";
    }
    case "coverage":
      return dateIn(profile, basis.dateField) ? null : "no_date";
    default:
      return null;
  }
}
export const isUsable = (content: FocusContent, profile: DatasetProfile, basis?: Basis) =>
  problemOf(content, profile, basis) === null;

const periodKey = (period: FocusPeriod | undefined) =>
  period?.kind === "fixed" ? `${period.from}/${period.to}` : "moving";
/** One of each kind. Of goals and rules, one for each measure and period, so that a named month and the latest one can stand side by side. */
export function aboutOf(content: FocusContent): string {
  switch (content.kind) {
    case "goal":
      return content.period === undefined || content.period.kind === "latest"
        ? `goal:${keyOf(content.measure)}:${content.every}`
        : `goal:${keyOf(content.measure)}:${content.every}:${periodKey(content.period)}`;
    case "flag":
      return `flag:${content.field}:${periodKey(content.period)}`;
    case "meaning":
      return `meaning:${content.field}`;
    case "watch":
      return `watch:${content.title}`;
    case "situation":
      return `situation:${plainWords(content.when).join(" ")}`;
    default:
      return content.kind;
  }
}
/** How somebody likes their answers holds for all of their data. */
export const isForAll = ({ kind }: FocusContent) => kind === "look" || kind === "answers";
/** What can be looked at again with every version of the data. */
export const canBeWatched = ({ kind }: FocusContent) =>
  kind === "goal" || kind === "flag" || kind === "watch";

/* Words */

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export function nameOf(measure: FocusMeasure, profile?: DatasetProfile): Phrase {
  const as = "x";
  const { op, field } = measure;
  const plain = field === null ? { as, op: "count" as const } : { as, op, field };
  const own = (name: string) => {
    const found = profile && fieldOf(profile, name);
    return isolated(found ? plainName(found) : name);
  };
  const say = (words: (typeof WORDS)["en"]) => words.what(plain, own, false);
  return { en: capital(say(WORDS.en)), ar: say(WORDS.ar) };
}
/** The name of the column alone, for a place where "total" says itself. */
export const shortName = (measure: FocusMeasure, profile?: DatasetProfile): Phrase => {
  if (measure.field === null) return { en: "the number of records", ar: "عدد السجلات" };
  const found = profile && fieldOf(profile, measure.field);
  const name = isolated(found ? plainName(found) : measure.field);
  return { en: name, ar: name };
};

/** "Your monthly target for the number of records" has no name of a column to stand in the middle. */
export const goalName = (name: string) => name.replace(/^the number of records$/, "record");

export const EVERY: Record<GoalPeriod, Phrase & { adverb: string }> = {
  month: { en: "month", ar: "شهر", adverb: "monthly" },
  quarter: { en: "quarter", ar: "ربع سنة", adverb: "quarterly" },
  year: { en: "year", ar: "سنة", adverb: "yearly" },
};
export const VIEW_NAMES: Record<FocusView, Phrase> = {
  briefing: { en: "Briefing", ar: "الملخص" },
  goal: { en: "Goal", ar: "الهدف" },
  compare: { en: "Compare", ar: "المقارنة" },
  exceptions: { en: "Exceptions", ar: "الاستثناءات" },
  timeline: { en: "Timeline", ar: "الخط الزمني" },
  records: { en: "Records", ar: "السجلات" },
};
const OPS: Record<FlagOp, Phrase> = {
  more_than: { en: "over", ar: "أكتر من" },
  at_least: { en: "at least", ar: "على الأقل" },
  less_than: { en: "under", ar: "أقل من" },
  at_most: { en: "at most", ar: "بحد أقصى" },
};
export const sayOp = (op: FlagOp) => OPS[op];
/** When a goal or a rule is about a named period, or about the latest complete one. Nothing for the latest, which is the usual. */
function duringOf(period: FocusPeriod | undefined, every: GoalPeriod): Phrase {
  if (period?.kind === "fixed") {
    const name = sayPeriod(period);
    return { en: ` for ${name.en}`, ar: ` في ${name.ar}` };
  }
  return period?.kind === "latest_complete"
    ? { en: ` for the latest complete ${EVERY[every].en}`, ar: ` لآخر ${EVERY[every].ar} كامل` }
    : { en: "", ar: "" };
}
/** "Days over 4 days" would say it twice. */
export function limitOf(
  { field, op, value, unit = null }: Extract<FocusContent, { kind: "flag" }>,
  name = field,
  /** "days", if the name does not say it itself. */
  length: string | null = null,
): Phrase {
  const own = amountIn(value, unit);
  const amount = length ? { en: `${own.en} ${length}`, ar: `${own.ar} ${length}` } : own;
  return {
    en: `${isolated(name)} ${OPS[op].en} ${amount.en}`,
    ar: `${isolated(name)} ${OPS[op].ar} ${amount.ar}`,
  };
}
const joined = (parts: readonly string[], last: string) =>
  parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")}${last}${parts.at(-1)}`;

export function amountIn(value: string, unit: string | null): Phrase {
  return { en: WORDS.en.amount(value, unit), ar: WORDS.ar.amount(value, unit) };
}

/** What is remembered, as somebody would say it back. */
export function describeFocus(content: FocusContent, profile?: DatasetProfile): Phrase {
  switch (content.kind) {
    case "metrics": {
      const names = content.measures.map((measure) => shortName(measure, profile));
      const [first, ...others] = names;
      if (!first) return { en: "–", ar: "–" };
      return others.length === 0
        ? { en: `${capital(first.en)} matters most to you`, ar: `أهم حاجة عندك ${first.ar}` }
        : {
            en: `${capital(first.en)} matters more to you than ${joined(
              others.map(({ en }) => en),
              " and ",
            )}`,
            ar: `${first.ar} أهم عندك من ${joined(
              others.map(({ ar }) => ar),
              " و",
            )}`,
          };
    }
    case "goal": {
      const own = shortName(content.measure, profile);
      // Without the table at hand, the unit that was kept says what stands in the brackets.
      const bare = (text: string) =>
        content.unit
          ? text.replace(new RegExp(`\\s*[([]${content.unit}[)\\]](?=\\u2069|$)`), "")
          : text;
      const name = { en: bare(own.en), ar: bare(own.ar) };
      const { en, ar } = amountIn(
        content.target,
        content.unit ?? (profile ? unitOf(profile, content.measure) : null),
      );
      const every = EVERY[content.every];
      const during = duringOf(content.period, content.every);
      return content.isLimit
        ? {
            en: `Your ${every.adverb} ${goalName(name.en)} limit${during.en}: ${en}`,
            ar: `حدّك كل ${every.ar}${during.ar}: ${name.ar} مش أكتر من ${ar}`,
          }
        : {
            en: `Your ${every.adverb} ${goalName(name.en)} target${during.en}: ${en}`,
            ar: `هدفك كل ${every.ar}${during.ar}: ${name.ar} ${ar}`,
          };
    }
    case "flag": {
      const limit = limitOf(content);
      const during = duringOf(content.period, content.every);
      const by = content.by === null ? null : isolated(content.by);
      const usual =
        during.en === ""
          ? {
              en: ` in the latest ${EVERY[content.every].en}`,
              ar: ` في آخر ${EVERY[content.every].ar}`,
            }
          : during;
      return {
        en: `Flag ${limit.en}${usual.en}${by ? `, by ${by}` : ""}`,
        ar: `علّم على ${limit.ar}${usual.ar}${by ? ` حسب ${by}` : ""}`,
      };
    }
    case "meaning":
      return {
        en: `${isolated(content.field)} means ${isolated(content.means)}`,
        ar: `${isolated(content.field)} يعني ${isolated(content.means)}`,
      };
    case "coverage": {
      const [through, open] = [content.through, content.open].map(
        (day) => day && sayPeriod({ from: day, to: day }),
      );
      if (!through)
        return {
          en: `You said that the period up to ${open ? open.en : "the last record"} is not complete yet`,
          ar: `قلت إن الفترة لحد ${open ? open.ar : "آخر سجل"} لسه مش كاملة`,
        };
      return {
        en: `You confirmed that all records up to ${through.en} are in this data${open ? `, and later ones are not` : ""}`,
        ar: `أكدت إن كل السجلات لحد ${through.ar} موجودة هنا${open ? "، واللي بعدها لسه" : ""}`,
      };
    }
    case "layout": {
      const { en, ar } = VIEW_NAMES[content.view];
      return { en: `This page opens with ${en}`, ar: `الصفحة دي بتفتح على ${ar}` };
    }
    case "situation": {
      const wishes = wishesOf(content.then);
      return {
        en: `${isolated(capital(content.when))}: ${joined(
          wishes.map(({ en }) => en),
          " and ",
        )}`,
        ar: `${isolated(content.when)}: ${joined(
          wishes.map(({ ar }) => ar),
          " و",
        )}`,
      };
    }
    case "watch":
      return {
        en: `You are watching ${isolated(content.title)}`,
        ar: `بتتابع ${isolated(content.title)}`,
      };
    case "breakdown":
      return {
        en: `You look at it by ${isolated(content.field)}`,
        ar: `بتشوف الأرقام حسب ${isolated(content.field)}`,
      };
    case "look":
      return content.prefer === "charts"
        ? { en: "You prefer charts", ar: "بتفضّل الرسوم البيانية" }
        : { en: "You prefer tables and exact figures", ar: "بتفضّل الجداول والأرقام الدقيقة" };
    case "answers":
      return content.length === "short"
        ? { en: "You prefer short answers", ar: "بتفضّل الإجابات القصيرة" }
        : { en: "You prefer detailed answers", ar: "بتفضّل الإجابات المفصّلة" };
    case "first_view":
      return {
        en: `You want to see ${isolated(content.title)} first`,
        ar: `عايز تشوف ${isolated(content.title)} الأول`,
      };
  }
}

/** What is different in a situation, in a few words each. */
export function wishesOf({
  view,
  prefer,
  length,
  by,
}: Extract<FocusContent, { kind: "situation" }>["then"]): Phrase[] {
  return [
    ...(view ? [VIEW_NAMES[view]] : []),
    ...(prefer === "charts" ? [{ en: "charts first", ar: "الرسوم البيانية الأول" }] : []),
    ...(prefer === "tables" ? [{ en: "tables and exact figures", ar: "جداول وأرقام دقيقة" }] : []),
    ...(length === "short" ? [{ en: "short answers", ar: "إجابات قصيرة" }] : []),
    ...(length === "full" ? [{ en: "detailed answers", ar: "إجابات مفصّلة" }] : []),
    ...(by ? [{ en: `split by ${isolated(by)}`, ar: `مقسّم حسب ${isolated(by)}` }] : []),
  ];
}

/** What it does to the page, so that nobody has to guess what a yes changes. */
export function effectOf(content: FocusContent, profile?: DatasetProfile): Phrase {
  switch (content.kind) {
    case "metrics": {
      const [first = COUNT] = content.measures;
      const { en, ar } = shortName(first, profile);
      return {
        en: `Your page and your answers lead with ${en}.`,
        ar: `صفحتك وإجاباتك هتبدأ بـ ${ar}.`,
      };
    }
    case "goal":
      return {
        en: "Your page shows how far it is, and what each new file changes about it.",
        ar: "صفحتك هتوضح وصلنا لفين، وكل ملف جديد غيّر إيه.",
      };
    case "flag":
      return {
        en: "Your page counts the records that it is true for, and lists them.",
        ar: "صفحتك هتعد السجلات اللي ينطبق عليها ده وتعرضها.",
      };
    case "breakdown":
      return {
        en: `Amounts are split by ${isolated(content.field)} first.`,
        ar: `الأرقام هتتقسم حسب ${isolated(content.field)} الأول.`,
      };
    case "meaning":
      return {
        en: `You can say “${isolated(content.means)}” and MySide looks at ${isolated(content.field)}.`,
        ar: `ممكن تقول «${isolated(content.means)}» وMySide هيبص على ${isolated(content.field)}.`,
      };
    case "coverage":
      return content.through === null
        ? {
            en: "Its results are shown “so far”.",
            ar: "نتايجها بتظهر «لحد دلوقتي».",
          }
        : {
            en: "Results up to that day count as final. Later ones are shown “so far”.",
            ar: "النتايج لحد اليوم ده نهائية، واللي بعده «لحد دلوقتي».",
          };
    case "look":
      return content.prefer === "charts"
        ? { en: "Charts come before tables.", ar: "الرسوم البيانية قبل الجداول." }
        : { en: "Tables come before charts.", ar: "الجداول قبل الرسوم البيانية." };
    case "answers":
      return content.length === "short"
        ? {
            en: "Answers say the result first and keep the details one click away.",
            ar: "الإجابات بتقول النتيجة الأول، والتفاصيل بضغطة.",
          }
        : { en: "Answers come with all their details.", ar: "الإجابات بتيجي بكل تفاصيلها." };
    case "layout":
      return {
        en: "Only how the page is arranged. Your rules and records stay as they are.",
        ar: "ترتيب الصفحة بس. قواعدك وسجلاتك زي ما هي.",
      };
    case "situation":
      return {
        en: "Only when you say that you are in this situation. Otherwise everything stays as usual.",
        ar: "بس لما تقول إنك في الموقف ده. غير كده كل حاجة زي ما هي.",
      };
    case "first_view":
      return { en: "It stays at the top of your page.", ar: "هيفضل في أول صفحتك." };
    case "watch":
      return {
        en: "It is calculated again with each new file, when you open this page.",
        ar: "بيتحسب تاني مع كل ملف جديد لما تفتح الصفحة.",
      };
  }
}
export { digits };
