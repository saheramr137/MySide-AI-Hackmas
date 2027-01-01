import type { FlagOp, FocusPeriod, FocusView, GoalPeriod } from "@myside/contracts";
import { wholePeriod, type Span } from "../datasets/calendar.js";
import { divide, ofInteger, subtract, add, toDecimal, toText } from "../datasets/decimal.js";
import { monthOf } from "../datasets/readings.js";

/* The English words for periods, limits and ways to see a page. They know nothing about what a table is about. */

export const WHOLE = String.raw`(?<![\p{L}\p{N}])`;
export const END = String.raw`(?![\p{L}\p{N}])`;
export const rule = (pattern: string, flags = "iu") =>
  new RegExp(`${WHOLE}(?:${pattern})${END}`, flags);

export const TARGET = "targets?|goals?|aims?|quotas?|objectives?";
export const LIMIT = "limits?|budgets?|caps?|ceilings?";
export const PERIODS: readonly (readonly [GoalPeriod, string])[] = [
  ["month", "monthly|(?:per|a|each|every|this|by the) month"],
  ["quarter", "quarterly|(?:per|a|each|every|this) quarter"],
  ["year", "yearly|annual(?:ly)?|(?:per|a|each|every|this) year"],
];

/* Money */

export const CODES = [
  ...["USD", "EUR", "GBP", "EGP", "SAR", "AED", "KWD"],
  ...["QAR", "JOD", "INR", "CAD", "AUD", "JPY", "CHF"],
];
/** What makes an amount of a number: a short form, a word or a sign. */
export const MONEY = `(?:${CODES.join("|")}|pounds?|dollars?|euros?|[$€£]|جنيه|ريال|دينار|درهم|دولار|يورو)`;

/* Periods */

export interface SaidPeriod {
  period: FocusPeriod;
  every: GoalPeriod;
  /** Where it stands, so that its numbers are not read as amounts. */
  start: number;
  end: number;
}
const MONTH_WORDS =
  "january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec";
const ORDINALS: Readonly<Record<string, number>> = { first: 1, second: 2, third: 3, fourth: 4 };
const LATEST =
  /(?<![\p{L}\p{N}])(?:(?:the|each|every|my)\s+)?(?:latest|last|most recent|newest)\s+(?<whole>complete|completed|full|closed|finished|whole)\s+(?<unit>month|quarter|year)(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?:the\s+)?(?:latest|most recent|newest)\s+(?<open>month|quarter|year)(?![\p{L}\p{N}])/giu;
const NAMED = new RegExp(
  `${WHOLE}(?:(?<month>${MONTH_WORDS})\\.?(?:'s)?(?:,?\\s+(?:of\\s+)?(?<monthYear>(?:19|20)\\d{2}))?|q(?<quarter>[1-4])(?:,?\\s+(?:of\\s+)?(?<quarterYear>(?:19|20)\\d{2}))?|(?:the\\s+)?(?<nth>first|second|third|fourth)\\s+quarter(?:\\s+(?:of\\s+)?(?<nthYear>(?:19|20)\\d{2}))?|(?<iso>(?:19|20)\\d{2}-(?:0[1-9]|1[0-2]))|(?<year>(?:19|20)\\d{2}))(?:'s)?${END}`,
  "giu",
);

/** Every period that a text names. One without its year is the latest of that name that the table reaches. */
export function periodsSaidIn(text: string, range: Span | undefined): SaidPeriod[] {
  const found: SaidPeriod[] = [];
  for (const match of text.matchAll(LATEST)) {
    const { whole, unit, open } = match.groups ?? {};
    const every = (unit ?? open)?.toLowerCase() as GoalPeriod;
    found.push({
      every,
      period: { kind: whole ? "latest_complete" : "latest" },
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  for (const match of text.matchAll(NAMED)) {
    const { month, monthYear, quarter, quarterYear, nth, nthYear, iso, year } = match.groups ?? {};
    // "May" and "march" are also other words. Written small and without a year, they are those.
    if (month && !monthYear && /^(?:may|march|mar)$/.test(month)) continue;
    const at = { start: match.index, end: match.index + match[0].length };
    if (found.some((one) => at.start < one.end && one.start < at.end)) continue;
    // "2000 EGP" and "2000.50" are amounts.
    const [before, after] = [text.slice(0, at.start), text.slice(at.end)];
    const isMoney =
      new RegExp(`^(?:\\s*${MONEY}|[.,]\\d)`, "iu").test(after) ||
      new RegExp(`${MONEY}\\s*$`, "iu").test(before);
    if (year && isMoney) continue;
    const number = quarter ? Number(quarter) : nth ? ORDINALS[nth.toLowerCase()] : undefined;
    const own = monthYear ?? quarterYear ?? nthYear;
    const text_ = (in_: string) =>
      month
        ? `${in_}-${String(monthOf(month.toLowerCase()) ?? 1).padStart(2, "0")}`
        : `${in_}-Q${number}`;
    const span = iso
      ? wholePeriod(iso)
      : year
        ? wholePeriod(year)
        : own
          ? wholePeriod(text_(own))
          : latestOf(text_, range);
    if (!span) continue;
    found.push({
      ...at,
      every: year ? "year" : month || iso ? "month" : "quarter",
      period: { kind: "fixed", ...span },
    });
  }
  return found.toSorted((one, other) => one.start - other.start);
}
function latestOf(textFor: (year: string) => string, range: Span | undefined): Span | null {
  if (!range) return null;
  for (let year = Number(range.to.slice(0, 4)); year >= Number(range.from.slice(0, 4)); year--) {
    const span = wholePeriod(textFor(String(year)));
    if (span && span.from <= range.to) return span;
  }
  return wholePeriod(textFor(range.to.slice(0, 4)));
}
/** What follows these words is only what something is compared with. */
const AGAINST =
  /(?:against|with|versus|vs\.?|than|to|from|since|compared\s+(?:to|with))\s+(?:the\s+)?$/iu;
/** The period that a sentence is about. */
export const mainPeriod = (text: string, range: Span | undefined): SaidPeriod | undefined => {
  const all = periodsSaidIn(text, range);
  return all.find(({ start }) => !AGAINST.test(text.slice(0, start))) ?? undefined;
};
/** The same text without them, so that "Q3" is no amount. */
export const withoutPeriods = (text: string, range: Span | undefined): string =>
  periodsSaidIn(text, range)
    .toReversed()
    .reduce((rest, { start, end }) => `${rest.slice(0, start)} ${rest.slice(end)}`, text);

/* Limits on records */

const OPS: readonly (readonly [FlagOp, string])[] = [
  ["at_least", "at least|no less than|not less than|or (?:more|longer|higher|above|greater|later)"],
  ["at_most", "at most|no more than|not more than|up to|or (?:less|fewer|below|shorter|lower)"],
  [
    "more_than",
    "(?:more|longer|greater|higher|bigger|larger|later|slower|older|heavier) than|over|above|exceed(?:s|ing)?|beyond|past",
  ],
  ["less_than", "(?:less|shorter|lower|fewer|smaller|faster|lighter|younger) than|under|below"],
];
export const opSaid = (text: string): FlagOp | null =>
  OPS.find(([, words]) => rule(words).test(text))?.[0] ?? null;
/** Where "over" or "more than" begins. */
export const placeOfOp = (text: string): number =>
  Math.min(...OPS.map(([, words]) => rule(words).exec(text)?.index ?? Infinity));
export const withoutOps = (text: string) =>
  OPS.reduce((rest, [, words]) => rest.replace(rule(words, "giu"), " "), text);

const FLAGS = rule(
  "flag|highlight|mark|spot|catch|track|follow|monitor|keep track of|single out|point out|call out|watch (?:out )?for|look out for|keep an eye on|(?:alert|warn|tell|notify) me (?:about|when|if|to|of)",
);
const TOO =
  /(?:is|are|counts? as|means?)\s+(?:an?\s+)?(?:too\s+\p{L}+|(?:my |our )?(?:problems?|exceptions?|issues?|late|bad|outliers?|unacceptable|not ok(?:ay)?))\s*$/iu;
/** "Flag anything over four days", "any delay above 3 is a problem". */
export const isFlagging = (text: string) =>
  opSaid(text) !== null && !/\?\s*$/u.test(text) && (FLAGS.test(text) || TOO.test(text));
export const withoutFlags = (text: string) => text.replace(FLAGS, " ").replace(TOO, " ");

const LENGTHS: readonly (readonly [minutes: number, words: string])[] = [
  [1, "mins?|minutes?"],
  [60, "hrs?|hours?"],
  [1_440, "days?"],
  [10_080, "weeks?|wks?"],
];
/** "days" for a column that is called "Days" or "Delivery time (days)". Null if its name says no length of time. */
export const lengthWord = (column: string): string | null =>
  rule("mins?|minutes?|hrs?|hours?|days?|weeks?")
    .exec(column.replace(/[_()[\]/.-]+/g, " "))?.[0]
    .toLowerCase() ?? null;
const lengthIn = (text: string) => LENGTHS.find(([, words]) => rule(words).test(text))?.[0] ?? null;
/**
 * A length of time in the unit that a column names: "two weeks" of "Days" is 14. Without one in the name, the number stays as it was said.
 * Null if it cannot be said exactly.
 */
export function limitIn(
  text: string,
  column: string,
  amountIn: (text: string) => string | null,
): string | null {
  // The name of the column is no part of the limit: in "Minutes over half an hour" only the hour is.
  const name = column.replace(/\s*[([][^)\]]*[)\]]\s*$/u, "").trim();
  const rest = name === "" ? text : text.replaceAll(name, " ");
  const said = lengthIn(rest);
  const plain = LENGTHS.reduce(
    (all, [, words]) => all.replace(rule(words, "giu"), " "),
    said === null
      ? rest
      : rest
          .replace(/(?<!\p{L})half an?(?!\p{L})/giu, "0.5")
          .replace(/(?<!\p{L})(?:a )?quarter of an?(?!\p{L})/giu, "0.25"),
  );
  const amount = toDecimal(amountIn(plain) ?? "");
  const own = lengthIn(column.replace(/[_()[\]/.-]+/g, " "));
  if (!amount) return null;
  if (said === null || own === null || said === own) return toText(amount);
  const exact = divide({ units: amount.units * BigInt(said), scale: amount.scale }, ofInteger(own));
  return exact && !exact.rounded ? toText(exact.value) : null;
}

/* Ways to see the page */

const SHOW =
  "(?:(?:please |now |can you |could you )?(?:show|see|open|give|view|display|list|pull up|bring up|take me to|go to|switch to|let me see|let's see|i want to see|i'd like to see)(?: me)?(?: up)?)";
const THAT = "(?:this|that|it|them|these|those)";
const THING = `(?:${THAT}|(?:the|this|that|my|these|those) (?:numbers?|totals?|results?|changes?|figures?|gap|exceptions?|amount|shortfall))`;
export const VIEW_WORDS: readonly (readonly [FocusView, string])[] = [
  ["compare", "comparisons?|compare|before and after|side by side"],
  ["timeline", "timelines?|time line|trends?|history"],
  ["exceptions", "exceptions?|outliers?|flagged (?:records|rows|ones|items)"],
  ["records", "records?|rows|entries|raw data"],
  ["goal", "goals?|targets?|progress"],
  ["briefing", "briefings?|summary|overview"],
];
const VIEWS: readonly (readonly [FocusView, RegExp])[] = [
  [
    "records",
    new RegExp(
      `^${SHOW} (?:the |all |all the |these |those )?(?:underlying |actual |raw |single |individual )?(?:records?|rows|entries|lines|orders?|transactions)(?: (?:behind|of|for|in|under|that make up) ${THING})?$|^what(?:'s| is| are)? (?:the records )?(?:behind|underneath|under) ${THING}$|^(?:drill|dig) (?:down |deeper )?into ${THING}$|^(?:which|what) records (?:are|is) (?:behind |in )?${THAT}$`,
      "iu",
    ),
  ],
  [
    "compare",
    new RegExp(
      `^${SHOW} (?:the |what |my )?(?:biggest |main |largest |whole )?(?:changed?|changes|differences?|movements?|comparison)(?: view)?(?: (?:since|from|between|against|compared|by|for|in) .+)?$|^what(?:'s| is| has)? (?:changed|moved|different)(?: (?:since|from|between|against|compared) .+)$|^(?:where|how) did (?:${THAT}|the change) (?:come from|change)$|^compare (?:${THAT} )?(?:with|to|against) (?:the |my |our )?(?:previous|prior|last|earlier|month|period|quarter|year|file|version|one).*$|^what made the difference$`,
      "iu",
    ),
  ],
  [
    "timeline",
    new RegExp(
      `^${SHOW} (?:the |a |my |${THAT} )?(?:timeline|trend|history|over time|(?:month|quarter|year) by (?:month|quarter|year))(?: view)?$|^how (?:has|did) (?:${THAT}) (?:change|changed|develop|developed|go|gone|move|moved) over time$`,
      "iu",
    ),
  ],
  [
    "exceptions",
    new RegExp(
      `^(?:${SHOW}|inspect|check|review) (?:the |these |those |all |all the |my )?(?:exceptions?|outliers?|flagged (?:records|rows|ones|items)|problem records)(?: view)?$|^which (?:ones |records )?(?:are|were) flagged$`,
      "iu",
    ),
  ],
  ["goal", new RegExp(`^${SHOW} (?:the |my |our )?(?:goal|target) (?:view|page)$`, "iu")],
  [
    "briefing",
    new RegExp(
      `^(?:${SHOW} |go back to |back to |return to )(?:the |my )?briefing(?: view| page)?$`,
      "iu",
    ),
  ],
];
export const viewSaid = (text: string): FocusView | null =>
  VIEWS.find(([, words]) => words.test(text))?.[0] ?? null;

const SAME_WORDS = (view: string) => `(?:the |a )?(?:${view})(?: view| page| layout)?`;
const KEEP = "(?:make|set|use|keep|save|open|start)";
/** "Make the comparison my default view". Null for "this", which is the one that they see. */
export function layoutSaid(text: string): { view: FocusView | null } | null {
  if (!/default|(?:open|start)s? with|first thing|every time/iu.test(text)) return null;
  for (const [view, words] of VIEW_WORDS) {
    const own = new RegExp(
      `^(?:please )?${KEEP}(?: with)? ${SAME_WORDS(words)}(?: (?:as|to be))?(?: (?:my|the|our))? ?(?:default|first|start)?.*$`,
      "iu",
    );
    if (own.test(text)) return { view };
  }
  return new RegExp(
    `^(?:please )?${KEEP} (?:this|that|it)(?: (?:view|layout|page|one))?(?: (?:as|to be))? (?:my|the|our) (?:default|first|start(?:ing)?)(?: (?:view|layout|page))?$`,
    "iu",
  ).test(text)
    ? { view: null }
    : null;
}

export const WATCH_THIS = new RegExp(
  `^(?:please )?(?:watch|track|follow|monitor|keep (?:watching|tracking|an eye on)) (?:this|that|it)(?: (?:answer|result|number|figure|total|one))?(?: for me)?$`,
  "iu",
);

const WHAT_IF =
  /^(?:(?:and|but|ok(?:ay)?|so),?\s+)?(?:what (?:if|happens if|would happen if|about if)|suppose|imagine|let'?s say|say|assume|how would it (?:look|be) if|what would (?:it|that|this) (?:look like|be) if|try (?:a |an |with )?)/iu;
/** "What if I raise my goal to 350?" The amount is null if none was said. */
export function whatIfSaid(
  text: string,
  amountIn: (text: string) => string | null,
  current: { goal: string | null; flag: string | null },
): { view: "goal" | "exceptions"; value: string | null } | null {
  if (!WHAT_IF.test(text)) return null;
  const isGoal = rule(`${TARGET}|aim(?:ed|ing)?|budget`).test(text);
  const isFlag = rule("limits?|thresholds?|cut-?offs?|rules?|days?|hours?|minutes?").test(text);
  const view =
    isGoal && current.goal !== null
      ? "goal"
      : isFlag && current.flag !== null
        ? "exceptions"
        : current.goal !== null
          ? "goal"
          : current.flag !== null
            ? "exceptions"
            : null;
  if (!view) return null;
  // "What if we had sold twice as much" is about records, and nobody here can invent those.
  const isAboutRule =
    isGoal ||
    isFlag ||
    /(?:raise|lower|increase|reduce|set|change|make|move|drop|cut|bump)\b/iu.test(text);
  if (!isAboutRule) return null;
  const now = view === "goal" ? current.goal : current.flag;
  return { view, value: isByHowMuch(text) ? changedBy(text, now, amountIn) : amountIn(text) };
}

const CHANGING =
  /(?<!\p{L})(?:rais|lift|increas|grow|bump|up|add|higher|more|lower|reduc|decreas|drop|cut|shrink|less|down|chang|mov|adjust)(?:e|es|ed|ing|s|ped|ping)?(?!\p{L})/iu;
/** "Raise it by 50" says by how much, and not how much. "Raise it to 350 by May" says how much, and "300 by 31 December" until when. */
export const isByHowMuch = (text: string) => {
  const plain = withoutPeriods(text, undefined);
  const has = (word: string) =>
    new RegExp(`(?<!\\p{L})${word}\\s+(?:about\\s+)?\\S*\\p{N}`, "iu").test(plain);
  return CHANGING.test(plain) && has("by") && !has("to");
};
/** The amount of now with "by 10%" or "by 50" added or taken away. Null if it cannot be said, such as without an amount of now. */
export function changedBy(
  text: string,
  now: string | null,
  amountIn: (text: string) => string | null,
): string | null {
  const base = now === null ? null : toDecimal(now);
  if (!base) return null;
  const isLess = /(?:lower|reduce|drop|cut|decrease|less|down)(?!\p{L})/iu.test(text);
  const part = /(?<!\p{L})by\s+(?:about\s+)?(\d+(?:\.\d+)?)\s*(?:%|percent)/iu.exec(text);
  const size = part
    ? divide(
        { units: base.units * BigInt(Math.round(Number(part[1]) * 100)), scale: base.scale },
        ofInteger(10_000),
      )?.value
    : toDecimal(amountIn(text) ?? "");
  return size ? toText(isLess ? subtract(base, size) : add(base, size)) : null;
}

/* Whether a period is all there */

const DONE =
  "(?:fully |all |now |already )*(?:complete|completed|closed|final|finished|done|in|there|up to date|covered)";
/** "October is complete", "September has not closed yet", "treat August as final". */
export function coverageSaid(said: string): { isComplete: boolean } | null {
  const text = said.replace(/\b(is|are|has|have|was|were)n't\b/giu, "$1 not");
  if (/\?\s*$/u.test(text) || /latest|most recent|newest/iu.test(text)) return null;
  const match =
    new RegExp(
      `^(?:all (?:of )?|everything (?:for|in|up to|through) |(?:the )?(?:data|records|file)(?: for| of| in)? )?(?:is |are )?(?<when>.+?) (?:is|are|was|were|has|have)(?: been)? (?<not>not )?(?:yet )?${DONE}(?: (?:now|already|yet|here))?$`,
      "iu",
    ).exec(text) ??
    new RegExp(`^(?:treat|count|consider|mark) (?<when>.+?) as (?<not>not )?${DONE}$`, "iu").exec(
      text,
    ) ??
    /^(?:the )?(?:data|records|file) (?:is|are) (?<not>not )?complete (?:up to|until|through|till) (?<when>.+)$/iu.exec(
      text,
    );
  if (!match) return null;
  return { isComplete: match.groups?.not === undefined };
}
