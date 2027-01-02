import type { FocusContent } from "@myside/contracts";
import { errorKind } from "../../infrastructure/error-kind.js";
import type { AgentModel } from "../agent/workflow.js";
import type { MatchedValue } from "../datasets/disclosure.js";
import type { UnderstoodDivision } from "../datasets/division.js";
import { DatasetError } from "../datasets/dataset.js";
import { discoverWithProfile, needsUse, NUMBER_USES, type Insight } from "../datasets/discovery.js";
import { displaysFor } from "../datasets/display.js";
import { examine, profileFor } from "../datasets/engine.js";
import { operationOf } from "../datasets/explain.js";
import { checkPlan, type Plan } from "../datasets/plan.js";
import type { DatasetProfile, FieldProfile } from "../datasets/profile.js";
import { runQueryAgent, type AskedBesides } from "../datasets/query-agent.js";
import type { Result } from "../datasets/result.js";
import { keepView, openView } from "../datasets/saved-view.js";
import { answerText, PLAIN_TEXT } from "./answer-text.js";
import { adviceOf } from "./advice.js";
import { isolated, WORDS } from "./answer-words.js";
import { followUpsOf } from "./follow-ups.js";
import type {
  Analysed,
  Answered,
  DatasetAccess,
  DatasetAnalysis,
  Description,
  Discovered,
  Telling,
} from "./analysis.js";

/** Null for a dataset that this person cannot use, or that cannot be read at all. */
function orNull(error: unknown): null {
  if (
    error instanceof DatasetError &&
    (error.code === "not_available" || error.code === "invalid_dataset")
  ) {
    return null;
  }
  throw error;
}

type Limitations = Answered["answer"]["limitations"];

export function toAnswered(
  plan: Plan,
  result: Result,
  limitations: Limitations = ["only_records_you_may_see"],
): Answered {
  const isSummary = plan.kind === "summary";
  const span = ({ from, to }: { from: string; to: string }) => ({ from, to });
  return {
    plan,
    displays: displaysFor(plan, result),
    answer: {
      kind: "answer",
      operation: operationOf(plan),
      groupedBy: isSummary
        ? plan.groupBy.map(({ field, bucket }) => ({ field, bucket: bucket ?? null }))
        : [],
      periods:
        isSummary && plan.compare
          ? { current: span(plan.compare.current), previous: span(plan.compare.previous) }
          : null,
      sortedBy: sortedBy(plan),
      // The route checks it against the contract before it is sent. The types differ only in `readonly`.
      result: structuredClone(result) as Answered["answer"]["result"],
      limitations,
    },
  };
}

/** What the lines are sorted by first, if by anything. */
function sortedBy(plan: Plan): NonNullable<Answered["answer"]["sortedBy"]> | null {
  const [first] = plan.sort;
  if (!first) return null;
  if (!("measure" in first)) return { by: "field", name: first.field, direction: first.direction };
  const { measure: name, direction, of } = first;
  return { by: "measure", name, direction, ...(of && { of }) };
}

/** What only somebody who has just asked can be told. */
interface Asked {
  matched: readonly MatchedValue[];
  understood: readonly UnderstoodDivision[];
  previousPlan: Plan | undefined;
  besides: AskedBesides;
}

function telling(
  access: DatasetAccess,
  answered: Answered,
  today: string,
  asked?: Asked,
  personal?: readonly FocusContent[],
): Telling {
  const { answer } = answered;
  try {
    const { profile, run } = examine(access);
    const plan = checkPlan(answered.plan, profile);
    const isForThisTime = answer.limitations.includes("read_as_you_said");
    const { besides, ...understood } = asked ?? {};
    return {
      told: [
        ...answerText({
          ...{ answer, plan, fields: profile.fields, today },
          knownOf: knownBehind(plan, profile, run),
          totalFirst: besides?.totalFirst,
          ...understood,
        }),
        ...(besides?.advice ? adviceOf(plan, profile, run) : []),
        ...(besides?.open ?? []).map(leftOpen),
      ],
      // Later nobody knows any more how a column was read for this one answer.
      followUps: isForThisTime
        ? []
        : followUpsOf(plan, answer.result as Result, profile, run, personal),
    };
  } catch (error) {
    // The result is right, and people can read it. Only the sentences about it are missing.
    if (!(error instanceof DatasetError)) console.error(`Answer text failed: ${errorKind(error)}`);
    return { told: PLAIN_TEXT, followUps: [] };
  }
}

const LIMIT_OPS = ["more_than", "at_least", "less_than", "at_most"];
/** Of a question for how many records are over a limit in each line: how many of its records have a value at all. Without it a large line looks bad. */
function knownBehind(
  plan: Plan,
  { fields }: DatasetProfile,
  run: (plan: unknown) => Result,
): ReadonlyMap<string | boolean | null, number> | undefined {
  if (plan.kind !== "summary" || plan.compare || plan.groupBy.length !== 1) return undefined;
  const [division] = plan.groupBy;
  const isNumber = (name: string) =>
    fields.some((one) => one.name === name && ["number", "money", "percent"].includes(one.type));
  const limits = plan.where.filter(({ op, field }) => LIMIT_OPS.includes(op) && isNumber(field));
  const [limit] = limits;
  if (!limit || limits.length > 1 || !division || division.bucket) return undefined;
  const all = run({
    ...plan,
    where: plan.where.filter((one) => one !== limit),
    measures: [{ as: "known", op: "count", field: limit.field }],
    sort: [],
    limit: 200,
  });
  if (all.kind !== "summary" || all.groups.length < all.total) return undefined;
  return new Map(
    all.groups.flatMap(({ by: [name = null], figures: { known } }) =>
      known && "value" in known && known.value !== null ? [[name, Number(known.value)]] : [],
    ),
  );
}

function toAnalysed(
  { answer, language, access }: Awaited<ReturnType<typeof runQueryAgent>>,
  today: string,
  previousPlan: Plan | undefined,
  personal: readonly FocusContent[] | undefined,
): Analysed {
  if (answer.kind !== "answer") return { ...answer, language };
  const { plan, result, limitations, matched, understood, besides = [] } = answer;
  const { also } = answer;
  const answered = toAnswered(plan, result, [...limitations]);
  const asked = { matched, understood, previousPlan, besides: also };
  const { told, followUps } = telling(access, answered, today, asked, personal);
  return {
    ...answered,
    language,
    asksForTarget: also.target,
    telling: { told: [...told, ...besides.map(notKept)], followUps },
  };
}

/** What they have asked and nothing here answers. Without it they would think that everything was. */
const leftOpen = (said: string): Telling["told"][number] => ({
  kind: "note",
  text: { en: WORDS.en.leftOpen(isolated(said)), ar: WORDS.ar.leftOpen(isolated(said)) },
});

/** Somebody who says what matters to them in the same breath as a question must not think that it is remembered. */
const notKept = (said: string): Telling["told"][number] => ({
  kind: "note",
  text: {
    en: `You also told me about yourself: “${isolated(said)}”. I have not remembered it. Say it on its own, and I can.`,
    ar: `قلتلي كمان عن نفسك: «${isolated(said)}». ده ما اتحفظش. قوله لوحده وأقدر أفتكره.`,
  },
});

const fromInsight = ({ id, question, title, plan, result }: Insight) => ({
  id,
  question,
  title,
  ...toAnswered(plan, result),
});

/** A time beside a day never moves the day, so nobody has to confirm it. */
const openReadings = ({ ambiguities }: Pick<FieldProfile, "ambiguities">) =>
  ambiguities.flatMap(({ kind, options }) =>
    kind === "time_of_day" ? [] : [{ kind, options: [...options] }],
  );

/** What to ask the person about the columns. First what keeps one from being used, then what would only make the overview better. */
function toConfirm(access: DatasetAccess, { fields }: DatasetProfile): Discovered["toConfirm"] {
  const waiting = fields.map((field) => ({
    ...{ field: field.name, type: field.type },
    open: openReadings(field),
    isPlain: needsUse(access, field),
  }));
  const numberUse = { kind: "number_use" as const, options: [...NUMBER_USES] };
  return [
    ...waiting
      .filter(({ open }) => open.length > 0)
      .map(({ field, type, open, isPlain }) => {
        const isAsked = open.some(({ kind }) => kind === "quantity_or_identifier");
        return { field, type, open: isPlain && !isAsked ? [...open, numberUse] : open };
      }),
    ...waiting
      .filter(({ open, isPlain }) => open.length === 0 && isPlain)
      .map(({ field, type }) => ({ field, type, open: [numberUse] })),
  ];
}

const toDescription = ({ rowCount, fields }: DatasetProfile): Description => ({
  recordCount: rowCount,
  fields: fields.map(({ name, type, ambiguities, totalsOnly }) => ({
    name,
    type,
    unclear: ambiguities.find(({ assumed }) => assumed === null)?.options ?? null,
    open: openReadings({ ambiguities }),
    totalsOnly: totalsOnly ?? null,
  })),
});

/**
 * The engine of MS-D02-07 and the personal workspace of MS-D02-09 behind the dataset routes. Only `ask` needs a model, so
 * without one there are still an overview, suggestions and kept views.
 */
export function engineAnalysis(model?: AgentModel): DatasetAnalysis {
  return {
    describe: (access) => {
      try {
        return toDescription(profileFor(access));
      } catch (error) {
        return orNull(error);
      }
    },
    discover: (access) => {
      try {
        const { profile, discovery } = discoverWithProfile(access);
        return {
          description: toDescription(profile),
          questions: discovery.questions.map(fromInsight),
          overview: discovery.overview?.map(fromInsight) ?? null,
          // From the profile and not from `discovery`, which says nothing about a table with two records.
          toConfirm: toConfirm(access, profile),
        };
      } catch (error) {
        return orNull(error);
      }
    },
    keep: (access, plan, presentation) => {
      try {
        return keepView(access, { plan, presentation });
      } catch (error) {
        // This person cannot get this answer, or not any more.
        if (error instanceof DatasetError) return null;
        throw error;
      }
    },
    repeat: (access, plan) => {
      try {
        const { profile, run } = examine(access);
        return toAnswered(checkPlan(plan, profile), run(plan)).answer;
      } catch (error) {
        if (error instanceof DatasetError) return null;
        throw error;
      }
    },
    follow: (access, plan) => {
      try {
        const { profile, run } = examine(access);
        const checked = checkPlan(plan, profile);
        return toAnswered(checked, run(checked));
      } catch (error) {
        if (error instanceof DatasetError) return null;
        throw error;
      }
    },
    tell: (access, answered, today, personal) =>
      telling(access, answered, today, undefined, personal),
    open: (access, stored) => {
      const opened = openView(access, stored);
      switch (opened.status) {
        case "ready": {
          const { plan, result, display, displays, notices } = opened;
          const { answer } = toAnswered(plan, result);
          return {
            status: "ready",
            answer,
            display,
            displays: [...displays],
            notices: [...notices],
          };
        }
        case "fields_not_available":
          return { status: "fields_not_available", fields: [...opened.fields] };
        case "changed":
          return { status: "changed", fields: [...opened.fields] };
        default:
          return opened;
      }
    },
    resume: (access, stored) => {
      const opened = openView(access, stored);
      return opened.status === "ready" ? toAnswered(opened.plan, opened.result) : null;
    },
    ...(model && {
      ask: async (request, { previousPlan, ...context }, cancelled) => {
        try {
          const before = (previousPlan ?? undefined) as Plan | undefined;
          const outcome = await runQueryAgent(
            model,
            request,
            // The agent checks an earlier plan again before it uses it.
            { ...context, previousPlan: before },
            {
              cancelled,
              // Counts, time and the kind of outcome, without any content.
              report: (metrics) => console.info("Dataset run:", JSON.stringify(metrics)),
            },
          );
          return toAnalysed(outcome, context.today, before, context.personal);
        } catch (error) {
          return orNull(error);
        }
      },
    }),
  };
}
