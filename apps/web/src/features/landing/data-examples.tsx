import type { DatasetAnswer, DatasetFigure } from "@myside/contracts";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BarChart, LineChart } from "@/features/datasets/charts";
import { chooseVisual } from "@/features/datasets/visual";
import { useI18n } from "@/i18n/i18n";

const KINDS = ["expenses", "projects", "campaigns"] as const;
type Kind = (typeof KINDS)[number];

/** The totals of the made-up datasets that the workspace offers, so what is shown here can be found there. */
const TOTALS: Record<Kind, { bucket: "month" | null; unit: string; values: [string, string][] }> = {
  expenses: {
    bucket: null,
    unit: "EGP",
    values: [
      ["Home", "30720"],
      ["Food", "5424.75"],
      ["Clothes", "2150"],
      ["Health", "1800"],
      ["Fun", "1630"],
      ["Transport", "775.25"],
    ],
  },
  projects: {
    bucket: null,
    unit: "EGP",
    values: [
      ["Orion Labs", "69250.00"],
      ["Harbor Co", "45100.00"],
      ["Delta Foods", "42200.00"],
      ["Nour Studio", "19250.00"],
    ],
  },
  campaigns: {
    bucket: "month",
    unit: "EGP",
    values: [
      ["2026-10", "27000.75"],
      ["2026-11", "38151.15"],
      ["2026-12", "36050.10"],
    ],
  },
};

function answerOf(kind: Kind, measure: string): DatasetAnswer {
  const { bucket, unit, values } = TOTALS[kind];
  const figure = (value: string): DatasetFigure => ({ value, unit });
  return {
    kind: "answer",
    operation: "breakdown",
    groupedBy: [{ field: measure, bucket }],
    periods: null,
    result: {
      kind: "summary",
      groups: values.map(([by, value]) => ({ by: [by], figures: { [measure]: figure(value) } })),
      total: values.length,
      evidence: {
        dataset: { id: "example", version: 1 },
        filters: [],
        fields: [],
        calculations: [],
        rows: {
          counts: "only_records_you_may_see",
          considered: 0,
          used: 0,
          excluded: { byFilters: 0, outsidePeriods: 0 },
        },
        warnings: [],
      },
    },
    limitations: [],
  };
}

/** Three kinds of work in the product's own charts. They are written examples, and say so. */
export function DataExamples() {
  const { t } = useI18n();
  const words = t.welcome.examples;
  const [kind, setKind] = useState<Kind>("expenses");
  const { question, measure } = words.kinds[kind];
  const visual = chooseVisual(answerOf(kind, measure));
  return (
    <figure className="@container flex flex-col gap-5 rounded-xl border bg-card p-5 text-card-foreground sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label={words.label} className="flex flex-wrap gap-0.5">
          {KINDS.map((one) => (
            <Button
              key={one}
              variant={one === kind ? "default" : "ghost"}
              aria-pressed={one === kind}
              onClick={() => setKind(one)}
            >
              {words.kinds[one].name}
            </Button>
          ))}
        </div>
        <Badge>{t.landing.example}</Badge>
      </div>
      <p className="text-lg font-semibold">{question}</p>
      <div className="min-h-64">
        {visual.kind === "bars" && <BarChart {...visual} name={visual.measure} />}
        {visual.kind === "line" && <LineChart {...visual} name={visual.measure} />}
      </div>
      <figcaption className="text-sm text-muted-foreground">{words.caption}</figcaption>
    </figure>
  );
}
