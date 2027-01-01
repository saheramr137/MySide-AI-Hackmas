import type {
  CoverageQuestion,
  Finding,
  FocusItem,
  FocusResponse,
  Phrase,
} from "@myside/contracts";
import { isolated } from "../dataset-api/answer-words.js";
import type { Suggestion } from "../dataset-api/analysis.js";
import type { Span } from "../datasets/calendar.js";
import { toText } from "../datasets/decimal.js";
import { makeBriefing } from "./briefing.js";
import { compareView, scopeOf, type Scope } from "./contrast.js";
import {
  amountOf,
  capital,
  countWords,
  during,
  groupsOf,
  summary,
  type Desk,
  type Of,
  type Remembered,
} from "./desk.js";
import { exceptionsView, nameFor } from "./exceptions.js";
import { listedIn } from "./listing.js";
import {
  amountIn,
  COUNT,
  dateIn,
  describeFocus,
  EVERY,
  problemOf,
  sayOp,
  shortName,
  VIEW_NAMES,
} from "./measures.js";
import { resolvePeriod, sayPeriod } from "./periods.js";
import { goalView, periodOfGoal, progressOf } from "./progress.js";
import { timelineView } from "./timeline.js";

/*
 * What a page about data looks like for one person: which composition fits, why, and what it says first. It follows from what the person has
 * confirmed and from what the table can show, so two people with the same records get different pages, and nobody gets an empty one.
 */

type Layout = FocusResponse["layout"];
type Option = Layout["options"][number];

export interface Page extends Pick<
  FocusResponse,
  "briefing" | "goal" | "compare" | "exceptions" | "timeline" | "finding" | "layout"
> {
  asks: CoverageQuestion | null;
  insights: Suggestion[];
  /** Why something that is remembered shows nothing now. */
  problems: Record<string, FocusItem["problem"]>;
}

export function makePage(desk: Desk, remembered: readonly Remembered[]): Page {
  const scope = scopeOf(desk);
  const made = makeBriefing(desk);
  const briefing = made?.briefing ?? null;
  const [goals, flags] = [desk.of("goal"), desk.of("flag")];
  const goal = firstOf(goals, (item) => goalView(desk, item, scope.by));
  const exceptions = firstOf(flags, (item) => exceptionsView(desk, item));
  const compare = compareView(desk, scope);
  const timeline = timelineView(desk, scope);
  const shownTimeline = "missing" in timeline ? null : timeline;

  const problems = Object.fromEntries(
    remembered.flatMap(({ id, content, basis }) => {
      const problem = problemOf(content, desk.profile, basis) ?? emptyOf(id);
      return problem ? [[id, problem]] : [];
    }),
  );
  /** It can be used, and there is nothing to show. */
  function emptyOf(id: string): FocusItem["problem"] {
    const item = [...goals, ...flags].find((one) => one.id === id);
    if (!item) return null;
    if (!periodOfGoal(desk, item)) return "no_complete_period";
    const isThere =
      item.content.kind === "goal"
        ? progressOf(desk, item as Of<"goal">) !== null
        : exceptionsView(desk, item as Of<"flag">) !== null;
    return isThere ? null : "no_values";
  }

  const options = optionsOf();
  const layout = layoutOf();
  return {
    ...{ briefing, goal, compare, exceptions, layout, problems },
    timeline: shownTimeline,
    insights: made?.insights ?? [],
    finding: findingOf(),
    asks: made ? coverageQuestion(desk, scope) : null,
  };

  function optionsOf(): Option[] {
    const period = scope.reported ? sayPeriod(scope.reported.span) : null;
    const possible = (view: Option["view"], reason: Phrase): Option => ({
      ...{ view, reason },
      isPossible: true,
    });
    const not = (view: Option["view"], reason: Phrase): Option => ({
      ...{ view, reason },
      isPossible: false,
    });
    const listed = listedIn(desk).length > 0;
    return [
      briefing
        ? possible("briefing", {
            en: "What matters to you, what changed, and what to look at next",
            ar: "اللي يهمك، واللي اتغير، واللي تبص عليه بعد كده",
          })
        : not("briefing", {
            en: "Tell MySide what matters to you first.",
            ar: "قول لـ MySide الأول إيه اللي يهمك.",
          }),
      goal
        ? possible("goal", { en: usingOf(goals[0]).en, ar: usingOf(goals[0]).ar })
        : not("goal", { en: "Set a target first.", ar: "حدد هدف الأول." }),
      compare
        ? possible("compare", {
            en: `${compare.facts.periodName.en} against ${lower(compare.facts.comparedName?.en)}, by ${isolated(compare.by)}`,
            ar: `${compare.facts.periodName.ar} مقابل ${compare.facts.comparedName?.ar ?? ""} حسب ${isolated(compare.by)}`,
          })
        : not("compare", {
            en: "There is no earlier period or file to compare with.",
            ar: "مفيش فترة أو ملف سابق للمقارنة.",
          }),
      exceptions
        ? possible("exceptions", { en: exceptions.rule.en, ar: exceptions.rule.ar })
        : not("exceptions", {
            en: "Say first which records to flag.",
            ar: "قول الأول أي سجلات نعلّم عليها.",
          }),
      shownTimeline
        ? possible("timeline", {
            en: `${shownTimeline.title.en}, ${EVERY[shownTimeline.every].en} by ${EVERY[shownTimeline.every].en}`,
            ar: `${shownTimeline.title.ar} كل ${EVERY[shownTimeline.every].ar}`,
          })
        : not("timeline", "missing" in timeline ? timeline.missing : { en: "–", ar: "–" }),
      listed
        ? possible("records", {
            en: period ? `The records of ${period.en}, one by one` : "All records, one by one",
            ar: period ? `سجلات ${period.ar} واحد واحد` : "كل السجلات واحد واحد",
          })
        : not("records", {
            en: "You may see totals here, and no single records.",
            ar: "مسموحلك تشوف الإجماليات هنا، مش كل سجل.",
          }),
    ];
  }

  function layoutOf(): Layout {
    const isPossible = (view: Option["view"]) =>
      options.some((one) => one.view === view && one.isPossible);
    const preferred = desk.of("layout")[0]?.content.view ?? null;
    // Somebody who only watches single records starts with them. Everybody else starts with what matters to them.
    const own = exceptions && goals.length === 0 ? "exceptions" : briefing ? "briefing" : null;
    const isKept = preferred !== null && isPossible(preferred);
    const view = isKept ? preferred : own;
    const why = options.find((one) => one.view === preferred)?.reason;
    const suggested = suggestionFor(view);
    return {
      ...{ view, preferred, options, suggested },
      because: isKept
        ? { en: "Your default view", ar: "العرض اللي اخترته" }
        : view === "exceptions"
          ? usingOf(flags[0])
          : view === "briefing"
            ? goals[0]
              ? usingOf(goals[0])
              : { en: "Using what you told MySide", ar: "حسب اللي قلته لـ MySide" }
            : null,
      missing:
        preferred !== null && !isKept && why
          ? {
              en: `Your default view, ${VIEW_NAMES[preferred].en}, is not possible with this data. ${why.en}`,
              ar: `العرض اللي اخترته، ${VIEW_NAMES[preferred].ar}، مش ممكن مع البيانات دي. ${why.ar}`,
            }
          : null,
    };
  }

  /** One other composition that says something here, and why. */
  function suggestionFor(view: Option["view"] | null): Layout["suggested"] {
    const wanted: { view: Option["view"]; reason: Phrase | null }[] = [
      { view: "goal", reason: goal && usingOf(goals[0]) },
      { view: "exceptions", reason: exceptions && usingOf(flags[0]) },
      {
        view: "compare",
        reason: compare && {
          en: `See what changed by ${isolated(compare.by)}`,
          ar: `شوف إيه اللي اتغير حسب ${isolated(compare.by)}`,
        },
      },
      {
        view: "timeline",
        reason: shownTimeline && {
          en: `${shownTimeline.points.length} ${EVERY[shownTimeline.every].en}s at a glance`,
          ar: `${shownTimeline.points.length} فترات قدامك`,
        },
      },
    ];
    for (const { view: one, reason } of wanted) {
      if (one !== view && reason) return { view: one, reason };
    }
    return null;
  }

  function findingOf(): Finding | null {
    if (!briefing) return null;
    const ruleOf = (id: string) => remembered.find((one) => one.id === id);
    const said = (id: string): Phrase => {
      const item = ruleOf(id);
      return item ? describeFocus(item.content, desk.profile) : { en: "", ar: "" };
    };
    const goalFinding = (one: (typeof briefing.goals)[number]): Finding => {
      const { periodName: when } = one.facts;
      const isGood = ["reached", "kept", "on_pace"].includes(one.status);
      const [apart, target] = [one.apart, one.target].map(({ value, unit }) =>
        amountIn(value ?? "0", unit),
      );
      const own = ruleOf(one.itemId)?.content;
      const name = own?.kind === "goal" ? shortName(own.measure, desk.profile) : one.title;
      const isLimit = own?.kind === "goal" && own.isLimit;
      const isPast = one.status === "reached" || one.status === "exceeded";
      const yet = one.facts.isComplete ? { en: "", ar: "" } : { en: " so far", ar: " لحد دلوقتي" };
      const word = isLimit ? { en: "limit", ar: "حدّ" } : { en: "target", ar: "هدف" };
      return {
        itemId: one.itemId,
        tone: isGood ? "good" : one.status === "open" ? "neutral" : "risk",
        text:
          one.apart.value === "0"
            ? {
                en: `${when.en} is exactly at your ${target?.en} ${name.en} ${word.en}${yet.en}.`,
                ar: `${when.ar} بالظبط عند ${word.ar} ${name.ar}: ${target?.ar}${yet.ar}.`,
              }
            : {
                en: `${when.en} is ${apart?.en} ${isPast ? (isLimit ? "over" : "above") : isLimit ? "under" : "short of"} your ${target?.en} ${name.en} ${word.en}${yet.en}.`,
                ar: `${when.ar} ${isPast ? "أعلى من" : "أقل من"} ${word.ar} ${name.ar} (${target?.ar}) بـ ${apart?.ar}${yet.ar}.`,
              },
        detail: one.fileChange?.isNew ? one.fileChange.text : null,
        because: said(one.itemId),
        view: "goal",
        isNew: one.fileChange?.isNew ?? false,
      };
    };
    const flagFinding = (one: (typeof briefing.flags)[number]): Finding => {
      const own = one.itemId ? ruleOf(one.itemId)?.content : undefined;
      const op = own?.kind === "flag" ? sayOp(own.op) : { en: "past", ar: "بره" };
      const called = nameFor(desk, one.field);
      const plain = amountIn(one.value.value ?? "0", one.value.unit);
      const limit = called.length
        ? { en: `${plain.en} ${called.length}`, ar: `${plain.ar} ${called.length}` }
        : plain;
      const yet = one.facts.isComplete ? { en: "", ar: "" } : { en: " so far", ar: " لحد دلوقتي" };
      const count = one.exceptions === 0 ? "None" : String(one.exceptions);
      return {
        itemId: one.itemId,
        tone: one.exceptions > 0 ? "risk" : "good",
        text: {
          en: `${count} of ${one.known} known ${isolated(called.length ? called.name.toLowerCase() : called.name)} values in ${one.facts.periodName.en} ${one.exceptions === 1 || one.exceptions === 0 ? "is" : "are"} ${op.en} ${limit.en}${yet.en}.`,
          ar: `${one.exceptions} من ${one.known} قيم ${isolated(called.name)} المعروفة في ${one.facts.periodName.ar} ${op.ar} ${limit.ar}${yet.ar}.`,
        },
        detail:
          one.unknown > 0
            ? {
                en: `${capital(countWords(one.unknown).en)} ${one.unknown === 1 ? "has" : "have"} no value, so nobody can tell.`,
                ar: `${countWords(one.unknown).ar} من غير قيمة.`,
              }
            : (one.fileChange?.text ?? null),
        because: one.itemId ? said(one.itemId) : one.rule,
        view: "exceptions",
        isNew: one.fileChange?.isNew ?? false,
      };
    };
    const all = [...briefing.goals.map(goalFinding), ...briefing.flags.map(flagFinding)];
    // What is new comes first, then what went wrong.
    const rank = ({ isNew, tone }: Finding) => (isNew ? 0 : 2) + (tone === "risk" ? 0 : 1);
    const [first] = all.toSorted((one, other) => rank(one) - rank(other));
    if (first) return first;
    const [watched] = briefing.watches;
    const isChanged = watched?.fileChange?.isNew === true;
    return {
      itemId: watched && isChanged ? watched.itemId : null,
      tone: "neutral",
      text:
        watched && isChanged
          ? {
              en: `${isolated(watched.title.en)}: ${watched.fileChange?.text.en}`,
              ar: `${isolated(watched.title.ar)}: ${watched.fileChange?.text.ar}`,
            }
          : briefing.headline,
      detail: null,
      because:
        watched && isChanged
          ? said(watched.itemId)
          : { en: "Using what you told MySide", ar: "حسب اللي قلته لـ MySide" },
      view: "briefing",
      isNew: isChanged,
    };
  }

  function usingOf(item: Remembered | undefined): Phrase {
    if (!item) return { en: "", ar: "" };
    const { content } = item;
    if (content.kind === "goal") {
      const name = shortName(content.measure, desk.profile);
      const word = content.isLimit ? { en: "limit", ar: "حدّ" } : { en: "target", ar: "هدف" };
      return {
        en: `Using your ${EVERY[content.every].adverb} ${name.en} ${word.en}`,
        ar: `حسب ${word.ar} ${name.ar} كل ${EVERY[content.every].ar}`,
      };
    }
    const { en, ar } = describeFocus(content, desk.profile);
    return {
      en: `Using your rule: ${en.charAt(0).toLowerCase()}${en.slice(1)}`,
      ar: `حسب قاعدتك: ${ar}`,
    };
  }
}
const lower = (text = "") => text.replace(/^Your /, "your ");

function firstOf<Item, View>(
  items: readonly Item[],
  make: (item: Item) => View | null,
): View | null {
  for (const item of items) {
    const view = make(item);
    if (view) return view;
  }
  return null;
}

/** What only the person can say: whether all records of the period are there. Null if nothing on the page waits for it. */
export function coverageQuestion(
  desk: Desk,
  scope: Scope = scopeOf(desk),
): CoverageQuestion | null {
  const date = dateIn(desk.profile, scope.dateField);
  const range = date?.range;
  if (!date || !range) return null;
  const goesAlong = [...desk.of("goal"), ...desk.of("flag")].some(
    ({ content }) => content.period?.kind === "latest_complete",
  );
  const shown = scope.reported;
  const latest = resolvePeriod(undefined, scope.every, range, desk.today, desk.coverage);
  const open = [shown, goesAlong || !shown ? latest : null].find(
    (one) => one !== null && !one.isComplete,
  );
  return open && open.whole.to !== desk.coverage.notYet
    ? questionAbout(desk, date.name, open.whole)
    : null;
}
export function questionAbout(desk: Desk, dateField: string, whole: Span): CoverageQuestion | null {
  const date = dateIn(desk.profile, dateField);
  const result = desk.run({
    ...summary([], [COUNT], { where: during(date, whole) }),
    measures: [
      { as: "m1", op: "count" },
      { as: "low", op: "min", field: dateField },
      { as: "high", op: "max", field: dateField },
    ],
  });
  const figures = groupsOf(result)[0]?.figures;
  const dayOf = (one: NonNullable<typeof figures>[string] | undefined) =>
    one && "value" in one ? one.value : null;
  const [first, last] = [dayOf(figures?.low), dayOf(figures?.high)];
  const records = amountOf(figures?.m1);
  if (!first || !last || !records) return null;
  return {
    ...{ from: whole.from, to: whole.to },
    name: sayPeriod(whole),
    records: Number(toText(records)),
    firstRecord: first,
    lastRecord: last,
  };
}
