import type { AgentModel } from "../agent/workflow.js";
import { DatasetError } from "../datasets/dataset.js";
import { discoverWithProfile, needsUse, NUMBER_USES, type Insight } from "../datasets/discovery.js";
import { displaysFor } from "../datasets/display.js";
import { examine, profileFor } from "../datasets/engine.js";
import { operationOf } from "../datasets/explain.js";
import { checkPlan, type Plan } from "../datasets/plan.js";
import type { DatasetProfile, FieldProfile } from "../datasets/profile.js";
import { runQueryAgent, type QueryAnswer } from "../datasets/query-agent.js";
import type { Result } from "../datasets/result.js";
import { keepView, openView } from "../datasets/saved-view.js";
import type {
  Analysed,
  Answered,
  DatasetAccess,
  DatasetAnalysis,
  Description,
  Discovered,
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

function toAnswered(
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
      // The route checks it against the contract before it is sent. The types differ only in `readonly`.
      result: structuredClone(result) as Answered["answer"]["result"],
      limitations,
    },
  };
}

const toAnalysed = (answer: QueryAnswer): Analysed =>
  answer.kind === "answer"
    ? toAnswered(answer.plan, answer.result, [...answer.limitations])
    : answer;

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
          const { answer } = await runQueryAgent(
            model,
            request,
            // The agent checks an earlier plan again before it uses it.
            { ...context, previousPlan: (previousPlan ?? undefined) as Plan | undefined },
            {
              cancelled,
              // Counts, time and the kind of outcome, without any content.
              report: (metrics) => console.info("Dataset run:", JSON.stringify(metrics)),
            },
          );
          return toAnalysed(answer);
        } catch (error) {
          return orNull(error);
        }
      },
    }),
  };
}
