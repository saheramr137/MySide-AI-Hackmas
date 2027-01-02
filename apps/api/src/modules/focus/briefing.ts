import type { Briefing, FocusMeasure, Phrase } from "@myside/contracts";
import type { Suggestion } from "../dataset-api/analysis.js";
import { asSaid, isolated, percent, plainName, WORDS } from "../dataset-api/answer-words.js";
import { toAnswered } from "../dataset-api/engine-analysis.js";
import { daysLater, wholePeriod } from "../datasets/calendar.js";
import {
  add,
  compare,
  divide,
  ofInteger,
  subtract,
  toDecimal,
  toText,
  type Decimal,
} from "../datasets/decimal.js";
import { answerOf } from "../datasets/discovery.js";
import { DatasetError } from "../datasets/dataset.js";
import { checkPlan, type Plan } from "../datasets/plan.js";
import type { DatasetProfile, FieldProfile } from "../datasets/profile.js";
import type { Comparison, Figure, Result } from "../datasets/result.js";
import { scopeOf } from "./contrast.js";
import {
  absolute,
  ALL_RECORDS,
  capital,
  during,
  factsOf,
  figureOf,
  groupsOf,
  labelOf as sayLine,
  summary,
  type Desk,
} from "./desk.js";
import { exceptionsView } from "./exceptions.js";
import {
  amountIn,
  breakdownsIn,
  COUNT,
  dateIn,
  EVERY,
  fieldOf,
  isSame,
  isUsable,
  measuresIn,
  nameOf,
  shortName,
  unitOf,
} from "./measures.js";
import { insightId, ranked, RELEVANCE, type Candidate } from "./insights.js";
import { daysIn, sayPeriod } from "./periods.js";
import { progressOf } from "./progress.js";
import { answerChangeOf } from "./watching.js";

/*
 * What somebody finds when they come back to their data: how far their goal is, what has changed in what matters to them, and what to look at next.
 * It is calculated from the records, always in the same way, and no model takes part. It says what the numbers are and never why, and it offers
 * questions instead of advice.
 */

export interface Made {
  briefing: Briefing;
  /** Everything in it that can be opened, with its answer. */
  insights: Suggestion[];
}

const ZERO = ofInteger(0);
/** Only for weighing parts of the same thing. Everything that is said comes from the exact value. */
const numberOf = ({ units, scale }: Decimal) => Math.abs(Number(units)) / 10 ** scale;
const ENDS = { highest: "أعلى", lowest: "أقل" } as const;
const LIMITS = { metrics: 4, observations: 4, actions: 3, categories: 12, rows: 200 } as const;
const both = (make: (words: (typeof WORDS)["en"], language: "en" | "ar") => string): Phrase => ({
  en: make(WORDS.en, "en"),
  ar: make(WORDS.ar, "ar"),
});

/** Null if nobody has said anything that changes what they see of this table, or if it has nothing to show. */
export function makeBriefing(desk: Desk): Made | null {
  const { profile, of } = desk;
  const run = (plan: unknown) => desk.run(plan as object) as Result;
  const goals = of("goal");
  const flags = of("flag");
  const watches = of("watch");
  const [look] = of("look");
  const stated = (of("metrics")[0]?.content.measures ?? []).filter((measure) =>
    isUsable({ kind: "metrics", measures: [measure] }, profile),
  );
  const firstView = of("first_view")[0];
  const chosen = of("breakdown")[0]?.content.field ?? flags[0]?.content.by ?? undefined;
  const isPersonal = look ?? firstView ?? goals[0] ?? flags[0] ?? watches[0] ?? stated[0] ?? chosen;
  if (!isPersonal) return null;

  const wanted = [...stated, ...goals.map(({ content }) => content.measure)];
  const measures = (wanted.length > 0 ? wanted : measuresIn(profile).slice(0, 3))
    .filter((one, index, all) => all.findIndex((other) => isSame(one, other)) === index)
    .slice(0, LIMITS.metrics);
  const [main, second] = measures;
  if (!main) return null;

  /** The limit, where that is all they have spoken of. */
  const noted = wanted.length === 0 ? flags[0]?.content : undefined;

  const { every, reported, dateField } = scopeOf(desk);
  const date = dateIn(profile, dateField);
  const range = date?.range;
  /** A period that the records do not reach back to looks like a rise from nothing. */
  const isCovered =
    reported !== null &&
    range !== undefined &&
    range.from <= daysLater(reported.compared.from, Math.floor(daysIn(reported.compared) / 10));
  const now = during(date, reported?.span ?? null);
  const prefersTables = look?.content.prefer === "tables";
  /**
   * Whether more of it is better. Only a target or a limit says that: nobody can see from a column whether its amounts are earned or spent, so
   * what has neither is told as a fact, and never as a risk or an opportunity.
   */
  const wantsMore = (measure: FocusMeasure): boolean | null => {
    const own = goals.find(({ content }) => isSame(content.measure, measure));
    return own ? !own.content.isLimit : null;
  };

  const insights: Suggestion[] = [];
  /** Answers it now, so that nothing is offered that has no answer. */
  function insight(question: Phrase, title: Phrase, draft: object): Suggestion | null {
    let plan: Plan;
    try {
      plan = checkPlan({ dataset: profile.dataset, ...draft }, profile);
    } catch (error) {
      if (error instanceof DatasetError) return null;
      throw error;
    }
    const id = insightId(plan);
    const known = insights.find((one) => one.id === id);
    if (known) return known;
    const result = answerOf(run, plan);
    if (!result) return null;
    const answered = toAnswered(plan, result);
    const displays = prefersTables
      ? [...answered.displays].sort(
          (one, other) => Number(other === "table") - Number(one === "table"),
        )
      : answered.displays;
    const made: Suggestion = { id, question, title, ...answered, displays };
    insights.push(made);
    return made;
  }
  const nextOf = (made: Suggestion | null) => made && { id: made.id, text: made.question };

  const name = reported ? sayPeriod(reported.span) : ALL_RECORDS;
  const comparedName = reported && isCovered ? sayPeriod(reported.compared) : null;
  const compared =
    reported && date && isCovered
      ? { compare: { field: date.name, current: reported.span, previous: reported.compared } }
      : null;
  const named = (measure: FocusMeasure) => nameOf(measure, profile);
  const highestFirst = { sort: [{ measure: "m1", direction: "desc" }] };

  /* What matters, and how it has changed */

  const totals = desk.run(summary([], measures, compared ?? { where: now }));
  const figures: Readonly<Record<string, Figure | Comparison>> | undefined =
    groupsOf(totals)[0]?.figures;
  const trendOf = (measure: FocusMeasure) =>
    date &&
    insight(
      both((words, language) =>
        language === "en"
          ? `How did ${named(measure).en} go, ${EVERY[every].en} by ${EVERY[every].en}?`
          : `${named(measure).ar} مشي إزاي كل ${EVERY[every].ar}؟`,
      ),
      both((_, language) =>
        language === "en"
          ? `${named(measure).en} by ${EVERY[every].en}`
          : `${named(measure).ar} كل ${EVERY[every].ar}`,
      ),
      summary([{ field: date.name, bucket: every }], [measure], { limit: LIMITS.rows }),
    );
  const dividers = dividersOf(profile, chosen);
  const [divider, other] = dividers;
  const namesOf = (list: readonly FocusMeasure[]): Phrase => {
    const names = list.map((measure) => shortName(measure, profile));
    return {
      en: capital(WORDS.en.list(names.map(({ en }) => en))),
      ar: WORDS.ar.list(names.map(({ ar }) => ar)),
    };
  };
  const byOf = (field: FieldProfile, list: readonly FocusMeasure[]) => {
    const [first = COUNT] = list;
    return insight(
      {
        en: `${list.length > 1 ? namesOf(list).en : named(first).en} for each ${isolated(field.name)} in ${name.en}?`,
        ar: `${named(first).ar} لكل ${isolated(field.name)} في ${name.ar}؟`,
      },
      {
        en: `${list.length > 1 ? namesOf(list).en : named(first).en} by ${isolated(field.name)}`,
        ar: `${list.length > 1 ? namesOf(list).ar : named(first).ar} حسب ${isolated(field.name)}`,
      },
      summary([{ field: field.name }], list, { where: now, ...highestFirst, limit: LIMITS.rows }),
    );
  };
  const metrics = measures.flatMap((measure, index): Briefing["metrics"] => {
    const figure = figures?.[`m${index + 1}`];
    if (!figure) return [];
    const next =
      nextOf(trendOf(measure) ?? null) ?? nextOf(divider ? byOf(divider, [measure]) : null);
    const current = "current" in figure ? figure.current : figure;
    if (!next || (current.value === null && !current.byCurrency)) return [];
    const isKnown =
      "current" in figure && figure.previous.value !== null && figure.change.value !== null;
    const change = isKnown ? toDecimal(figure.change.value ?? "") : null;
    const better = wantsMore(measure);
    return [
      {
        next,
        measure,
        title: named(measure),
        current: figureOf(current),
        comparison:
          "current" in figure && change
            ? {
                previous: figureOf(figure.previous),
                change: figureOf(figure.change),
                changePercent: figureOf(figure.changePercent),
                isGood:
                  better === null || change.units === 0n ? null : change.units > 0n === better,
              }
            : null,
      },
    ];
  });

  /* Goals */

  const progress = goals.flatMap((item) => progressOf(desk, item) ?? []);
  const exceptions = flags.flatMap((item) => exceptionsView(desk, item) ?? []);
  const watched = watches.flatMap(({ id, content, plan, watch }): Briefing["watches"] => {
    const { dataset, ...draft } = (plan ?? {}) as { dataset?: unknown };
    void dataset;
    const title = { en: content.title, ar: content.title };
    const made = insight(title, title, draft);
    if (!made) return [];
    const { text, fileChange } = answerChangeOf(desk, watch, draft, made.answer.result as Result);
    return [{ itemId: id, title, text, fileChange, next: { id: made.id, text: made.question } }];
  });

  /* What stands out */

  const rowsOf = (draft: object) => groupsOf(desk.run(draft));
  const labelOf = (field: FieldProfile, value: string | null): Phrase => sayLine(field, value);

  const found: Candidate[] = [];
  const observe = (
    one: Omit<Candidate, "next" | "itemId"> & { itemId?: string | null },
    next: Suggestion | null = null,
  ) => found.push({ itemId: null, ...one, next: nextOf(next) });
  /** A target says most about what matters, then what they have named, and then everything else. */
  const relevance = goals.some(({ content }) => isSame(content.measure, main))
    ? RELEVANCE.ruled
    : stated.some((one) => isSame(one, main))
      ? RELEVANCE.named
      : RELEVANCE.other;
  const evidence = evidenceOf(totals);
  const better = wantsMore(main);
  const judged = (isMore: boolean) =>
    better === null ? "fact" : isMore === better ? "opportunity" : "risk";
  for (const view of exceptions) sayExceptions(view);
  if (divider) sayChanges(divider);
  saySteps();
  if (divider) {
    // How two amounts go together is told to whoever has spoken of one of them.
    if (!noted) saySpread(divider);
    sayShare(divider);
  }
  if (other && found.length < 3) sayChanges(other);
  const { insight: closer, observations } = ranked(found);

  /** How many of the records that an amount rests on have a value at all. */
  function evidenceOf(result: Result | null): number {
    const { used = 0 } = result?.evidence.rows ?? {};
    const missing =
      result?.evidence.warnings.find(
        ({ code, field }) => code === "missing_values" && field === main?.field,
      )?.count ?? 0;
    return used + missing === 0 ? 1 : used / (used + missing);
  }

  /** Where the records over a limit are, and how many nobody can judge. */
  function sayExceptions(view: Briefing["flags"][number]) {
    const { concentration, by, exceptions: count, known, unknown, itemId, field } = view;
    const isKnown = known / (known + unknown);
    const rule = flags.find(({ id }) => id === itemId);
    if (concentration && by !== null && rule) {
      const division = fieldOf(profile, by);
      const { op, value } = rule.content;
      const label = division && labelOf(division, String(concentration.label));
      const inIt = [
        ...during(date, view.facts.period),
        { field, op, value },
        { field: by, op: "equals", value: concentration.label },
      ];
      const own = view.groups[0]?.known ?? 0;
      const sharePart = divide(ofInteger(own * 100), ofInteger(known));
      const part = percent(sharePart ? toText(sharePart.value) : "0");
      observe(
        {
          ...{ kind: "concentration", tone: "risk", view: "exceptions", itemId },
          text: concentration.text,
          reason: {
            en: `It is not only a matter of size: ${label?.en ?? ""} has ${part} of the known values, and ${percent(concentration.share.value ?? "0")} of what is over the limit.`,
            ar: `مش بس عشان سجلاته أكتر: ${label?.ar ?? ""} عنده ${part} من القيم المعروفة، و ${percent(concentration.share.value ?? "0")} من اللي برّه الحد.`,
          },
          weights: {
            relevance: RELEVANCE.ruled,
            size: Number(concentration.share.value) / 100,
            evidence: isKnown,
          },
        },
        label ? into(label, [by, field], inIt, [COUNT], { isMore: true }) : null,
      );
    }
    if (unknown > 0 && unknown >= (known + unknown) * 0.1) {
      const name = isolated(field);
      observe({
        ...{ kind: "missing_values", tone: "fact", view: "exceptions", itemId },
        text: {
          en: `${WORDS.en.amount(String(unknown), null)} of ${WORDS.en.amount(String(known + unknown), null)} records have no ${name}.`,
          ar: `${WORDS.ar.amount(String(unknown), null)} من ${WORDS.ar.amount(String(known + unknown), null)} سجل من غير ${name}.`,
        },
        reason: {
          en: `They count neither as fine nor as exceptions, so there can be up to ${unknown} more than the ${count}.`,
          ar: `مش محسوبين سليمين ولا استثناءات، فممكن يكون فيه لحد ${unknown} زيادة على الـ ${count}.`,
        },
        weights: {
          relevance: RELEVANCE.ruled,
          size: unknown / (known + unknown),
          evidence: 1,
        },
      });
    }
  }

  /** Into one line: by something else, and if there is nothing else, month by month, and then the records themselves. */
  function into(
    label: Phrase,
    used: readonly string[],
    where: object[],
    list: readonly FocusMeasure[],
    { isMore, compare: periods }: { isMore: boolean; compare?: object },
  ): Suggestion | null {
    const [drill] = dividers
      .filter(({ name: one }) => !used.includes(one))
      .toSorted((one, two) => Number(isHandy(two)) - Number(isHandy(one)));
    const direction = isMore ? "desc" : "asc";
    const title = {
      en: `${label.en} by ${isolated(drill?.name ?? "")}`,
      ar: `${label.ar} حسب ${isolated(drill?.name ?? "")}`,
    };
    const divided =
      drill &&
      (periods
        ? insight(
            {
              en: `What changed in ${label.en}, by ${isolated(drill.name)}?`,
              ar: `إيه اللي اتغير في ${label.ar} حسب ${isolated(drill.name)}؟`,
            },
            { en: `Changes in ${title.en}`, ar: `التغيير في ${title.ar}` },
            summary([{ field: drill.name }], list, {
              ...periods,
              where,
              sort: [{ measure: "m1", direction, of: "change" }],
            }),
          )
        : insight(
            {
              en: `What is behind ${label.en}, by ${isolated(drill.name)}?`,
              ar: `إيه اللي ورا ${label.ar} حسب ${isolated(drill.name)}؟`,
            },
            title,
            summary([{ field: drill.name }], list, { where, ...highestFirst, limit: LIMITS.rows }),
          ));
    if (divided) return divided;
    const days = where.filter((one) => "field" in one && one.field !== date?.name);
    const monthly =
      date &&
      insight(
        {
          en: `How did ${label.en} go, ${EVERY[every].en} by ${EVERY[every].en}?`,
          ar: `${label.ar} مشي إزاي كل ${EVERY[every].ar}؟`,
        },
        {
          en: `${label.en} by ${EVERY[every].en}`,
          ar: `${label.ar} كل ${EVERY[every].ar}`,
        },
        summary([{ field: date.name, bucket: every }], list, { where: days, limit: LIMITS.rows }),
      );
    return monthly || null;
  }

  /** The group that fell most, and the one that rose most. */
  function sayChanges(field: FieldProfile) {
    if (!compared || !comparedName || !main) return;
    const changes = rowsOf(
      summary([{ field: field.name }], [main], { ...compared, limit: LIMITS.rows }),
    ).flatMap(({ by, figures: own }) => {
      const figure = own.m1;
      const [value = null] = by;
      if (value === null || !figure || !("current" in figure)) return [];
      const change = figure.change.value === null ? null : toDecimal(figure.change.value);
      return change && change.units !== 0n ? [{ value: String(value), figure, change }] : [];
    });
    const sorted = changes.toSorted((one, two) => compare(one.change, two.change));
    /** All that has moved, whichever way. */
    const moved = changes.reduce((sum, { change }) => sum + numberOf(change), 0);
    const [lowest, highest] = [sorted[0], sorted.at(-1)];
    const ends = [
      ...(lowest && lowest.change.units < 0n ? [{ ...lowest, isMore: false }] : []),
      ...(highest && highest.change.units > 0n ? [{ ...highest, isMore: true }] : []),
    ].sort(
      (one, two) => Number(judged(one.isMore) !== "risk") - Number(judged(two.isMore) !== "risk"),
    );
    for (const { value, figure, change, isMore } of ends) {
      const size = amountIn(toText(asSaid(absolute(change))), figure.change.unit);
      const share = figure.changePercent.value;
      const part = share === null ? "" : ` (${percent(share.replace("-", ""))})`;
      const label = labelOf(field, value);
      const next = into(
        label,
        [field.name],
        [
          {
            field: field.name,
            op: "equals",
            value: field.type === "boolean" ? value === "true" : value,
          },
        ],
        [main],
        { isMore, compare: compared },
      );
      const isNew = figure.previous.reason === "no_records";
      observe(
        {
          ...{ kind: "change", tone: judged(isMore), view: "compare" },
          text: isNew
            ? {
                en: `${label.en} is new and added most: ${shortName(main, profile).en} up ${size.en} against ${comparedName.en}, which had no record of it.`,
                ar: `${label.ar} جديد وزاد أكتر من غيره: ${shortName(main, profile).ar} أعلى بـ ${size.ar} من ${comparedName.ar}، اللي مفيهوش أي سجل منه.`,
              }
            : {
                en: `${label.en} ${isMore ? "grew" : "fell"} most: ${shortName(main, profile).en} ${isMore ? "up" : "down"} ${size.en}${part} against ${comparedName.en}.`,
                ar: `${label.ar} ${isMore ? "زاد" : "قلّ"} أكتر من غيره: ${shortName(main, profile).ar} ${isMore ? "أعلى" : "أقل"} بـ ${size.ar}${part} من ${comparedName.ar}.`,
              },
          reason: whyChange(change, isMore),
          weights: { relevance, evidence, size: moved === 0 ? 0 : numberOf(change) / moved },
        },
        next,
      );
    }
  }
  /** What the change of one line is beside that of everything together. */
  function whyChange(change: Decimal, isMore: boolean): Phrase {
    const whole = figures?.m1;
    const all =
      main?.op !== "avg" && whole && "current" in whole && whole.change.value !== null
        ? toDecimal(whole.change.value)
        : null;
    if (!all)
      return {
        en: "No other line changed as much in this direction.",
        ar: "مفيش حاجة تانية اتغيرت قد كده في الاتجاه ده.",
      };
    const total = amountIn(
      toText(asSaid(absolute(all))),
      whole && "current" in whole ? whole.change.unit : null,
    );
    const word = all.units > 0n ? { en: "rose", ar: "زاد" } : { en: "fell", ar: "قلّ" };
    if (all.units === 0n)
      return {
        en: "The total does not show it: in all nothing has changed.",
        ar: "الإجمالي مش بيبيّن ده: في المجمل مفيش تغيير.",
      };
    if (all.units > 0n !== isMore)
      return {
        en: `The total does not show it: in all it ${word.en} by ${total.en}.`,
        ar: `الإجمالي مش بيبيّن ده: في المجمل ${word.ar} ${total.ar}.`,
      };
    const part = divide(
      { ...absolute(change), units: absolute(change).units * 100n },
      absolute(all),
    );
    const isMoreThanAll = compare(absolute(change), absolute(all)) > 0;
    return isMoreThanAll
      ? {
          en: `That is more than the whole change: in all it ${word.en} by ${total.en}, and others went the other way.`,
          ar: `ده أكتر من التغيير كله: في المجمل ${word.ar} ${total.ar}، وغيره مشي في الاتجاه التاني.`,
        }
      : {
          en: `That alone is ${percent(part ? toText(part.value) : "0")} of the whole change: in all it ${word.en} by ${total.en}.`,
          ar: `ده لوحده ${percent(part ? toText(part.value) : "0")} من التغيير كله: في المجمل ${word.ar} ${total.ar}.`,
        };
  }

  /** Several periods in a row that went the same way. One that may not be complete is left out. */
  function saySteps() {
    const trend = main && trendOf(main);
    if (!trend || !reported || trend.answer.result.kind !== "summary") return;
    const points = trend.answer.result.groups
      .flatMap(({ by, figures: own }) => {
        const [key] = by;
        const figure = own.m1;
        const span = typeof key === "string" ? wholePeriod(key) : null;
        const value =
          figure && "value" in figure && figure.value !== null ? toDecimal(figure.value) : null;
        return span && value && (reported.isComplete || span.from < reported.whole.from)
          ? [{ span, value }]
          : [];
      })
      .toSorted((one, two) => (one.span.from < two.span.from ? -1 : 1));
    let steps = 0;
    let direction = 0;
    for (let index = points.length - 1; index > 0; index--) {
      const [here, before] = [points[index], points[index - 1]];
      if (!here || !before || daysLater(before.span.to, 1) !== here.span.from) break;
      const step = compare(here.value, before.value);
      if (step === 0 || (direction !== 0 && step !== direction)) break;
      direction = step;
      steps++;
    }
    const last = points.at(-1);
    if (steps < 2 || !last) return;
    const isMore = direction > 0;
    const measure = named(main);
    // The change above can be that of a period that is still open. So this one says where it ends.
    const until = sayPeriod(last.span);
    const start = points.at(-1 - steps);
    const ends = start && {
      from: amountIn(toText(asSaid(start.value)), unitOf(profile, main)),
      to: amountIn(toText(asSaid(last.value)), unitOf(profile, main)),
    };
    observe(
      {
        ...{ kind: "trend", tone: judged(isMore), view: "timeline" },
        text: {
          en: `${measure.en} has ${isMore ? "risen" : "fallen"} ${steps} ${EVERY[every].en}s in a row, up to ${until.en}.`,
          ar: `${measure.ar} ${isMore ? "بيزيد" : "بيقلّ"} بقاله ${steps} مرات ورا بعض، كل ${EVERY[every].ar}، لحد ${until.ar}.`,
        },
        reason: {
          en: `It is more than one ${EVERY[every].en}: it went from ${ends?.from.en ?? ""} to ${ends?.to.en ?? ""}.`,
          ar: `مش ${EVERY[every].ar} واحد بس: من ${ends?.from.ar ?? ""} لـ ${ends?.to.ar ?? ""}.`,
        },
        weights: { relevance, evidence, size: steps / 6 },
      },
      trend,
    );
  }

  /** How much of what matters most comes with each part of what matters less. Only where both are amounts of the same money. */
  function saySpread(field: FieldProfile) {
    if (!main || !second || main.op !== "sum" || second.op !== "sum") return;
    const unit = unitOf(profile, main);
    if (unit === null || unit === "%" || unit !== unitOf(profile, second)) return;
    const ratio = {
      as: "m1",
      op: "ratio",
      of: { op: "sum", field: main.field },
      per: { op: "sum", field: second.field },
    };
    const draft = {
      kind: "summary",
      groupBy: [{ field: field.name }],
      measures: [ratio],
      where: now,
      ...highestFirst,
    };
    const lines = rowsOf(draft).flatMap(({ by, figures: own }) => {
      const figure = own.m1;
      const [value = null] = by;
      const number =
        figure && "value" in figure && figure.value !== null ? toDecimal(figure.value) : null;
      return value !== null && number ? [{ value: String(value), number }] : [];
    });
    const [most, least] = [lines[0], lines.at(-1)];
    if (!most || !least || lines.length < 2 || compare(most.number, least.number) === 0) return;
    const scaled = ({ units, scale }: Decimal): Decimal => ({ units: units * 100n, scale });
    const of = ({ number }: typeof most) => amountIn(toText(asSaid(scaled(number))), unit);
    const [top, low, hundred] = [of(most), of(least), amountIn("100", unit)];
    const [one, two] = [shortName(main, profile), shortName(second, profile)];
    const each = amountIn("1", unit);
    const [first, last] = [labelOf(field, most.value), labelOf(field, least.value)];
    const apart = amountIn(
      toText(asSaid(subtract(asSaid(scaled(most.number)), asSaid(scaled(least.number))))),
      unit,
    );
    observe(
      {
        ...{ kind: "spread", tone: "fact", view: "briefing" },
        reason: {
          en: `The same ${hundred.en} of ${two.en} leave ${apart.en} more in ${first.en} than in ${last.en}.`,
          ar: `نفس الـ ${hundred.ar} ${two.ar} بيسيبوا ${apart.ar} أكتر في ${first.ar} عن ${last.ar}.`,
        },
        weights: {
          relevance: RELEVANCE.named,
          evidence,
          size: Math.min(1, numberOf(subtract(most.number, least.number))),
        },
        text: {
          en: `For every ${hundred.en} of ${two.en}, ${first.en} has ${top.en} of ${one.en}, the most, and ${last.en} ${low.en}.`,
          ar: `كل ${hundred.ar} ${two.ar} فيها ${top.ar} ${one.ar} في ${first.ar}، وده الأعلى، و ${low.ar} في ${last.ar}.`,
        },
      },
      insight(
        {
          en: `How much ${one.en} comes with each ${each.en} of ${two.en}, by ${isolated(field.name)}?`,
          ar: `فيه كام ${one.ar} لكل ${each.ar} ${two.ar} حسب ${isolated(field.name)}؟`,
        },
        {
          en: `${capital(one.en)} for each ${each.en} of ${two.en}, by ${isolated(field.name)}`,
          ar: `${one.ar} لكل ${each.ar} ${two.ar} حسب ${isolated(field.name)}`,
        },
        draft,
      ),
    );
  }

  /** One group that has half of everything, or more. */
  function sayShare(field: FieldProfile) {
    if (!main || main.op === "avg") return;
    const made = byOf(field, [main]);
    if (!made || made.answer.result.kind !== "summary") return;
    const { groups, total } = made.answer.result;
    const values = groups.flatMap(({ by, figures: own }) => {
      const figure = own.m1;
      const number =
        figure && "value" in figure && figure.value !== null ? toDecimal(figure.value) : null;
      return number ? [{ value: by[0] ?? null, number }] : [];
    });
    const [first] = values;
    if (!first || first.value === null || values.length < 3 || values.length < total) return;
    if (values.some(({ number }) => number.units < 0n)) return;
    const all = values.reduce((sum, { number }) => add(sum, number), ZERO);
    const share = divide({ units: first.number.units * 100n, scale: first.number.scale }, all);
    if (!share || compare(share.value, ofInteger(50)) < 0) return;
    const label = labelOf(field, String(first.value));
    observe(
      {
        ...{ kind: "share", tone: "fact", view: "compare" },
        reason: {
          en: `More than half of the total depends on one ${isolated(field.name)}.`,
          ar: `أكتر من نص الإجمالي معتمد على ${isolated(field.name)} واحد.`,
        },
        // Half is where it begins to be worth a word, and all of it the most that there is.
        weights: { relevance, evidence, size: Number(toText(share.value)) / 50 - 1 },
        text: {
          en: `${label.en} alone makes up ${percent(toText(share.value))} of ${shortName(main, profile).en} in ${name.en}.`,
          ar: `${label.ar} لوحده ${percent(toText(share.value))} من ${shortName(main, profile).ar} في ${name.ar}.`,
        },
      },
      made,
    );
  }

  /* Pictures and questions */

  const pictures: Briefing["pictures"] = [];
  const show = (made: Suggestion | null | undefined, isFirstView = false) => {
    if (!made || pictures.some(({ id }) => id === made.id)) return;
    const { id, title, question, displays, answer } = made;
    pictures.push({ id, title, question, displays: [...displays], answer, isFirstView });
  };
  if (firstView?.plan && typeof firstView.plan === "object") {
    const { dataset, ...draft } = firstView.plan as { dataset: unknown };
    void dataset;
    const title = { en: firstView.content.title, ar: firstView.content.title };
    show(insight(title, title, draft), true);
  }
  if (prefersTables) {
    for (const field of dividers.slice(0, 2)) show(byOf(field, measures));
    show(date ? allByPeriod(measures) : null);
  } else {
    show(gridOf(exceptions[0]));
    show(trendOf(main) ?? null);
    if (divider) show(byOf(divider, [main]));
    if (other) show(byOf(other, [main]));
    if (second && divider) show(byOf(divider, [second]));
  }
  /** Where the records over a limit come together, by two divisions at once. */
  function gridOf(view: Briefing["flags"][number] | undefined): Suggestion | null {
    const rule = flags.find(({ id }) => id === view?.itemId)?.content;
    const first = rule?.by ? fieldOf(profile, rule.by) : undefined;
    const second = dividers
      .filter(({ name: one }) => one !== first?.name && one !== rule?.field)
      .toSorted((one, two) => Number(isHandy(two)) - Number(isHandy(one)))[0];
    if (!view || !rule || !first || !second || view.exceptions < 5) return null;
    const [one, two] = [isolated(first.name), isolated(second.name)];
    const made = insight(
      {
        en: `Where are they, by ${one} and ${two}?`,
        ar: `هما فين حسب ${one} و ${two}؟`,
      },
      {
        en: `${view.title.en}, by ${one} and ${two}`,
        ar: `${view.title.ar} حسب ${one} و ${two}`,
      },
      summary([{ field: first.name }, { field: second.name }], [COUNT], {
        where: [
          ...during(date, view.facts.period),
          { field: rule.field, op: rule.op, value: rule.value },
        ],
        ...highestFirst,
        limit: LIMITS.rows,
      }),
    );
    return made?.displays.includes("heat") ? made : null;
  }
  function allByPeriod(list: readonly FocusMeasure[]) {
    if (!date) return null;
    return insight(
      {
        en: `${namesOf(list).en}, ${EVERY[every].en} by ${EVERY[every].en}?`,
        ar: `${namesOf(list).ar} كل ${EVERY[every].ar}؟`,
      },
      {
        en: `${namesOf(list).en} by ${EVERY[every].en}`,
        ar: `${namesOf(list).ar} كل ${EVERY[every].ar}`,
      },
      summary([{ field: date.name, bucket: every }], list, {
        sort: [{ field: date.name, direction: "desc" }],
        limit: LIMITS.rows,
      }),
    );
  }

  // Whoever has only set a limit wants to see the records at its far end before any amount that they never spoke of.
  const actions = [
    noted
      ? topRecords(noted.field, ["more_than", "at_least"].includes(noted.op) ? "highest" : "lowest")
      : null,
    divider && compared && comparedName
      ? insight(
          {
            en: `What made the difference between ${name.en} and ${comparedName.en}?`,
            ar: `إيه اللي فرق بين ${name.ar} و ${comparedName.ar}؟`,
          },
          {
            en: `${name.en} against ${comparedName.en}, by ${isolated(divider.name)}`,
            ar: `${name.ar} مقابل ${comparedName.ar} حسب ${isolated(divider.name)}`,
          },
          summary([{ field: divider.name }], [main], {
            ...compared,
            sort: [{ measure: "m1", direction: better === false ? "desc" : "asc", of: "change" }],
          }),
        )
      : null,
    other ? byOf(other, [main]) : null,
    main.field === null ? null : topRecords(main.field, "highest"),
  ];
  function topRecords(field: string, end: "highest" | "lowest") {
    const others = profile.fields.filter((one) => one.can.list && one.name !== field).slice(0, 4);
    const measured = fieldOf(profile, field);
    const label = isolated(measured ? plainName(measured) : field);
    return insight(
      {
        en: `Which records had the ${end} ${label} in ${name.en}?`,
        ar: `إيه السجلات اللي فيها ${ENDS[end]} ${label} في ${name.ar}؟`,
      },
      { en: `The ${end} ${label} in ${name.en}`, ar: `${ENDS[end]} ${label} في ${name.ar}` },
      {
        kind: "records",
        select: [field, ...others.map((one) => one.name)],
        where: now,
        sort: [{ field, direction: end === "highest" ? "desc" : "asc" }],
        limit: 10,
      },
    );
  }

  if (metrics.length === 0 && pictures.length === 0) return null;
  const [metric] = metrics;
  const title = named(main);
  return {
    insights,
    briefing: {
      every,
      period: reported?.span ?? null,
      compared: reported && isCovered ? reported.compared : null,
      name,
      comparedName: comparedName ?? null,
      isComplete: reported?.isComplete ?? true,
      lastRecord: range?.to ?? null,
      headline: headlineOf(progress[0], exceptions[0], metric, name, comparedName),
      goals: progress,
      flags: exceptions,
      watches: watched,
      metrics,
      insight: closer,
      observations: observations.slice(0, LIMITS.observations),
      pictures: pictures.slice(0, 4),
      actions: actions.flatMap((made) => nextOf(made ?? null) ?? []).slice(0, LIMITS.actions),
      facts: factsOf(desk, {
        measure: main,
        result: totals,
        period: reported?.span ?? null,
        periodName: name,
        dateField: date?.name ?? null,
        isComplete: reported?.isComplete ?? true,
        comparedName: comparedName ?? null,
        calculation: metric
          ? {
              en: `${title.en}: ${amountIn(metric.current.value ?? "0", metric.current.unit).en}`,
              ar: `${title.ar}: ${amountIn(metric.current.value ?? "0", metric.current.unit).ar}`,
            }
          : title,
      }),
    },
  };
}

/** Some groups, that one can take in at a glance. */
const isHandy = ({ type, values = [] }: FieldProfile) =>
  type !== "boolean" && values.length >= 3 && values.length <= 8;
/** The one that they have chosen, and then those that say most: some groups, but not dozens. */
function dividersOf(profile: DatasetProfile, chosen: string | undefined): FieldProfile[] {
  const all = breakdownsIn(profile);
  const sizeOf = ({ type, values = [] }: FieldProfile) => (type === "boolean" ? 2 : values.length);
  const usual = all
    .filter((field) => sizeOf(field) <= LIMITS.categories && field.name !== chosen)
    .toSorted((one, two) => Number(sizeOf(one) < 3) - Number(sizeOf(two) < 3));
  return [...all.filter(({ name }) => name === chosen), ...usual];
}

function headlineOf(
  goal: Briefing["goals"][number] | undefined,
  flag: Briefing["flags"][number] | undefined,
  metric: Briefing["metrics"][number] | undefined,
  name: Phrase,
  comparedName: Phrase | null,
): Phrase {
  if (goal) {
    const share = percent(goal.reached.value ?? "0");
    const said = goal.title;
    const own = { en: said.en.replace(/^Your /, "your "), ar: said.ar };
    return goal.status === "reached"
      ? {
          en: `${goal.facts.periodName.en} reached ${own.en}: ${share} of it.`,
          ar: `${goal.facts.periodName.ar} وصل لـ ${own.ar}: ${share}.`,
        }
      : {
          en: `${goal.facts.periodName.en} ${goal.facts.isComplete ? "closed" : "is"} at ${share} of ${own.en}${goal.facts.isComplete ? "" : " so far"}.`,
          ar: `${goal.facts.periodName.ar}: ${share} من ${own.ar}.`,
        };
  }
  if (flag) {
    return {
      en: `${capital(flag.title.en)}: ${flag.exceptions} of ${flag.known} known${flag.facts.isComplete ? "" : " so far"}.`,
      ar: `${flag.title.ar}: ${flag.exceptions} من ${flag.known} معروفين${flag.facts.isComplete ? "" : " لحد دلوقتي"}.`,
    };
  }
  if (!metric || metric.current.value === null) return name;
  const now = amountIn(metric.current.value, metric.current.unit);
  const share = metric.comparison?.changePercent.value;
  const change = metric.comparison?.change.value;
  const isMore = change !== undefined && change !== null && !change.startsWith("-");
  const against =
    share && comparedName
      ? {
          en: `, ${isMore ? "up" : "down"} ${percent(share.replace("-", ""))} from ${comparedName.en}`,
          ar: `، ${isMore ? "أعلى" : "أقل"} بـ ${percent(share.replace("-", ""))} من ${comparedName.ar}`,
        }
      : { en: "", ar: "" };
  return {
    en: `${metric.title.en} in ${name.en}: ${now.en}${against.en}.`,
    ar: `${metric.title.ar} في ${name.ar}: ${now.ar}${against.ar}.`,
  };
}
