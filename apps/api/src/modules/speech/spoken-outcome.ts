import type { Speech } from "./disclosure.js";
import type { SpokenLocale } from "./voices.js";

/*
 * Says what a tested change of a workspace would do, in two to four short sentences. It knows no kind of work: whoever calls it brings
 * the word for what is counted. No model takes part, nothing is calculated, and no text of a person or a model is repeated.
 */

/** What is counted. It comes from code. If a workspace ever takes it from a person, its field has to be in `fields`. */
export interface Noun {
  en: { one: string; many: string };
  /** "مهمة واحدة", "مهمتين", "مهام" after 3 to 10, and "مهمة" after 11 or more. */
  "ar-EG": { one: string; two: string; few: string; many: string };
}

export type Finding =
  | {
      kind: "hides_due_work";
      /** Due within this many minutes, or overdue. Null for work that is due later. */
      withinMinutes: number | null;
      /** How many records are at least partly hidden. */
      count: number;
      of: Noun;
      isBlocking: boolean;
    }
  /** Only for a limit that the person has set, because that is said. The limit itself is only on the page. */
  | { kind: "over_confirmed_limit"; isBlocking: boolean };

export interface TestedChange {
  unit: Noun;
  total: number;
  shown: number;
  findings: readonly Finding[];
}

export interface Outcome {
  requested: TestedChange;
  /** A tested version that can be used, or null when none was found. Only said if `requested` has findings. */
  alternative: TestedChange | null;
  /** It would last only for now. */
  isTemporary: boolean;
  /** No AI answered: a set phrase was matched. */
  withoutModel: boolean;
  /** The fields that the numbers and words come from. */
  fields: readonly string[];
}

export type TextOnlyReason =
  /** Not a valid result, or one that contradicts itself. */
  | "invalid_result"
  /** A word for what is counted that is not fit to be said. */
  | "unsafe_label"
  /** The text was written by a model. */
  | "model_text"
  /** It is about what the person prefers. */
  | "private";

/** Something to say, or the reason why the page alone has it. */
export type Spoken = ({ kind: "speech" } & Speech) | { kind: "text_only"; reason: TextOnlyReason };

export const textOnly = (reason: TextOnlyReason): Spoken => ({ kind: "text_only", reason });

export function spokenOutcome(outcome: Outcome, locale: SpokenLocale): Spoken {
  const { requested, alternative, isTemporary, withoutModel, fields } = outcome;
  const changes = alternative ? [requested, alternative] : [requested];
  if (!changes.every(isConsistent) || alternative?.findings.some(({ isBlocking }) => isBlocking)) {
    return textOnly("invalid_result");
  }
  const nouns = changes.flatMap(({ unit, findings }) => [
    unit,
    ...findings.flatMap((finding) => ("of" in finding ? [finding.of] : [])),
  ]);
  if (!nouns.every((noun) => isSayable(noun, locale))) return textOnly("unsafe_label");

  const say = PHRASES[locale];
  const { findings } = requested;
  const effects = (which: readonly Finding[]) => which.map((one) => say.finding(one));
  const blocking = effects(findings.filter(({ isBlocking }) => isBlocking));
  const others = effects(findings.filter(({ isBlocking }) => !isBlocking));
  const shows = (change: TestedChange) => say.shows(change);
  const text = [
    ...(withoutModel ? [say.withoutModel] : []),
    ...(blocking.length > 0
      ? [say.blocked(blocking), ...(others.length > 0 ? [say.also(others)] : [])]
      : others.length > 0
        ? [say.careful(others)]
        : [say.ready]),
    say.requested(shows(requested)),
    ...(findings.length === 0
      ? []
      : alternative
        ? [say.safer(shows(alternative)), ...stillHides(alternative)]
        : [say.noSafer]),
    ...(isTemporary ? [say.temporary] : []),
    say.unchanged,
  ].join(" ");
  // A total of one record is that record's value, so it counts as one.
  return speech(text, locale, [...new Set(fields)]);

  function stillHides({ findings: left }: TestedChange): string[] {
    return left.length > 0 ? [say.saferStill(effects(left))] : [];
  }
}

export type Refusal = "not_understood" | "not_supported" | "not_permitted";

export const spokenRefusal = (reason: Refusal, locale: SpokenLocale): Spoken =>
  speech(`${PHRASES[locale].refusal[reason]} ${PHRASES[locale].unchanged}`, locale, []);

const speech = (text: string, locale: SpokenLocale, values: readonly string[]): Spoken => ({
  kind: "speech",
  text,
  locale,
  discloses: { values, totals: [], names: [] },
});

const isCount = (value: number) => Number.isSafeInteger(value) && value >= 0;

/** A result that says it hides something, or that nothing is hidden, has to have the numbers for it. */
function isConsistent({ total, shown, findings }: TestedChange): boolean {
  const hides = findings.some(({ kind }) => kind === "hides_due_work");
  return (
    isCount(total) &&
    isCount(shown) &&
    shown <= total &&
    hides === shown < total &&
    findings.every(
      (finding) =>
        finding.kind !== "hides_due_work" ||
        (isCount(finding.count) &&
          finding.count > 0 &&
          (finding.withinMinutes === null || isCount(finding.withinMinutes))),
    )
  );
}

const LETTERS = {
  en: /^(?=.{1,30}$)\p{Script=Latin}+(?: \p{Script=Latin}+){0,2}$/u,
  "ar-EG": /^(?=.{1,30}$)[\p{Script=Arabic}\p{M}]+(?: [\p{Script=Arabic}\p{M}]+){0,2}$/u,
} as const;
/** One to three words in the letters of the language. So it holds no number, markup, link, contact or second sentence. */
const isSayable = (noun: Noun, locale: SpokenLocale) =>
  Object.values(noun[locale]).every(
    (word: unknown) =>
      typeof word === "string" && LETTERS[locale].test(word) && !/\p{N}/u.test(word),
  );

interface Phrases {
  ready: string;
  careful: (effects: readonly string[]) => string;
  blocked: (effects: readonly string[]) => string;
  also: (effects: readonly string[]) => string;
  /** What a view would do, after "it would". */
  finding: (finding: Finding) => string;
  shows: (change: TestedChange) => string;
  requested: (shows: string) => string;
  safer: (shows: string) => string;
  saferStill: (effects: readonly string[]) => string;
  noSafer: string;
  temporary: string;
  withoutModel: string;
  /** Always the last sentence, because nothing here has been applied. */
  unchanged: string;
  refusal: Readonly<Record<Refusal, string>>;
}

const digits = (count: number) => count.toLocaleString("en-US");

const inEnglish = (count: number, { en }: Noun) =>
  `${digits(count)} ${count === 1 ? en.one : en.many}`;

/** One and two are words of their own, 3 to 10 take the plural, and everything else the singular. */
function inArabic(count: number, { "ar-EG": word }: Noun): string {
  if (count === 1) return word.one;
  if (count === 2) return word.two;
  const rest = count % 100;
  return `${digits(count)} ${rest >= 3 && rest <= 10 ? word.few : word.many}`;
}

const MINUTES: Noun = {
  en: { one: "minute", many: "minutes" },
  "ar-EG": { one: "دقيقة واحدة", two: "دقيقتين", few: "دقايق", many: "دقيقة" },
};

const PHRASES: Readonly<Record<SpokenLocale, Phrases>> = {
  en: {
    ready: "The preview is ready.",
    careful: (effects) => `Careful: this view would ${effects.join(", and ")}.`,
    blocked: (effects) => `This view can't be used, because it would ${effects.join(", and ")}.`,
    also: (effects) => `It would also ${effects.join(", and ")}.`,
    finding: (finding) => {
      if (finding.kind === "over_confirmed_limit") {
        return "go over the limit confirmed in your settings";
      }
      const { withinMinutes, count, of } = finding;
      const due =
        withinMinutes === null
          ? "that is due later"
          : `due within ${inEnglish(withinMinutes, MINUTES)} or overdue`;
      return `hide work ${due}, in ${inEnglish(count, of)}`;
    },
    shows: ({ shown, total, unit }) => {
      if (total === 0) return `have no ${unit.en.many} to show right now`;
      if (shown === 0) return `show none of the ${inEnglish(total, unit)}`;
      if (shown < total) return `show ${digits(shown)} of ${inEnglish(total, unit)}`;
      return total === 1
        ? `show ${inEnglish(total, unit)} and hide nothing`
        : `show all ${inEnglish(total, unit)}`;
    },
    requested: (shows) => `It would ${shows}.`,
    safer: (shows) =>
      `A safer version has been checked and can be used instead. It would ${shows}.`,
    saferStill: (effects) => `The safer version would still ${effects.join(", and ")}.`,
    noSafer: "No safer version was found.",
    temporary: "It would only be for now.",
    withoutModel: "The AI isn't available, so your request was matched to a set phrase.",
    unchanged: "Nothing has changed yet.",
    refusal: {
      not_understood: "I didn't understand that request.",
      not_supported: "I can't do that here.",
      not_permitted: "You don't have permission for that.",
    },
  },
  "ar-EG": {
    ready: "المعاينة جاهزة.",
    careful: (effects) => `خد بالك: العرض ده ${effects.join("، وكمان ")}.`,
    blocked: (effects) => `العرض ده ماينفعش يتطبق، عشان ${effects.join("، وكمان ")}.`,
    also: (effects) => `وكمان ${effects.join("، و")}.`,
    finding: (finding) => {
      if (finding.kind === "over_confirmed_limit") return "هيعدي الحد اللي حددته في الإعدادات";
      const { withinMinutes, count, of } = finding;
      const due =
        withinMinutes === null
          ? "لسه معاده مجاش"
          : `معاده خلال ${inArabic(withinMinutes, MINUTES)} أو فات`;
      return `هيخفي شغل ${due}، في ${inArabic(count, of)}`;
    },
    shows: ({ shown, total, unit }) => {
      if (total === 0) return `مفيش ${unit["ar-EG"].few} تتعرض دلوقتي`;
      const all = inArabic(total, unit);
      if (shown === 0) return `مش هتشوف أي حاجة من أصل ${all}`;
      // "واحد" would need the gender of the word. From two on, the number is the same for both.
      if (shown < total) {
        return `هتشوف ${shown === 1 ? unit["ar-EG"].one : digits(shown)} من أصل ${all}`;
      }
      return total <= 2 ? `هتشوف ${all}، ومفيش حاجة هتختفي` : `هتشوف الـ ${all} كلهم`;
    },
    requested: (shows) => `${shows}.`,
    safer: (shows) => `فيه بديل أكتر أمانًا اتجرّب وتقدر تستخدمه، وساعتها ${shows}.`,
    saferStill: (effects) => `بس البديل ده برضه ${effects.join("، وكمان ")}.`,
    noSafer: "مالقيناش بديل أكتر أمانًا.",
    temporary: "وده هيبقى مؤقت بس.",
    withoutModel: "الذكاء الاصطناعي مش متاح دلوقتي، فطلبك اتفهم من جملة محفوظة.",
    unchanged: "لسه مفيش أي تغيير اتطبق.",
    refusal: {
      not_understood: "مافهمتش الطلب ده.",
      not_supported: "ماقدرش أعمل ده هنا.",
      not_permitted: "معندكش صلاحية للطلب ده.",
    },
  },
};
