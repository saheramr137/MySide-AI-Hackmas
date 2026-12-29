import type {
  Analysed,
  AnalysisContext,
  DatasetAccess,
  DatasetAnalysis,
} from "../src/modules/dataset-api/analysis.js";
import { engineAnalysis } from "../src/modules/dataset-api/engine-analysis.js";
import type { DatasetAnswer } from "@myside/contracts";

/** A valid answer that says nothing about any data. For tests only: no server uses it. */
export const scriptedAnswer = ({ dataset }: DatasetAccess): DatasetAnswer => ({
  kind: "answer",
  operation: "total",
  groupedBy: [],
  periods: null,
  result: {
    kind: "summary",
    total: 1,
    groups: [{ by: [], figures: { total: { value: "0.30", unit: "EUR", used: 2 } } }],
    evidence: {
      dataset: { id: dataset.id, version: dataset.version },
      filters: [],
      fields: [],
      calculations: [],
      rows: {
        counts: "only_records_you_may_see",
        considered: 2,
        used: 2,
        excluded: { byFilters: 0, outsidePeriods: 0 },
      },
      warnings: [],
    },
  },
  limitations: ["only_records_you_may_see"],
});

type Reply = Analysed | null | ((context: AnalysisContext) => Analysed | Promise<Analysed>);

/** Stands in for the engine and the agent: it gives these replies, and remembers what it was asked. */
export function scriptedAnalysis(...replies: Reply[]) {
  const asked: { request: string; context: AnalysisContext }[] = [];
  const analysis: DatasetAnalysis = {
    ...engineAnalysis(),
    describe: ({ dataset }) => ({
      recordCount: dataset.rows.length,
      fields: dataset.columns.map((name) => ({
        name,
        type: "text",
        unclear: null,
        open: [],
        totalsOnly: null,
      })),
    }),
    ask: async (request, context) => {
      asked.push({ request, context });
      const reply = replies.shift();
      if (reply === undefined) {
        return {
          answer: scriptedAnswer(context.access),
          displays: ["kpi", "table"],
          plan: { step: asked.length },
        };
      }
      return typeof reply === "function" ? reply(context) : reply;
    },
  };
  return { analysis, asked };
}
