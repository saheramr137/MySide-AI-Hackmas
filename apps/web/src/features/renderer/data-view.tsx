import { ErrorBoundary } from "@/components/error-boundary";
import { useI18n } from "@/i18n/i18n";
import type { Dataset } from "./dataset";
import { registry } from "./registry";
import { arrangeRecords, defaultPlan, type RenderPlan, type ResolvedPlan } from "./render-plan";

interface DataViewProps {
  dataset: Dataset;
  resolved: ResolvedPlan;
}

/** Renders any dataset. Whatever goes wrong with the plan, the records stay visible. */
export function DataView({ dataset, resolved: { plan, problem } }: DataViewProps) {
  const { t } = useI18n();
  if (dataset.records.length === 0 && !dataset.omitted?.length) {
    return <p className="px-5 py-10 text-muted-foreground">{dataset.emptyMessage}</p>;
  }
  const fallback = (
    <>
      <p role="alert" className="border-b bg-urgent-surface px-5 py-4 text-sm">
        {t.view.cannotShow}
      </p>
      <Planned dataset={dataset} plan={defaultPlan(dataset)} />
    </>
  );
  if (problem) return fallback;
  return (
    // Keyed so that a new plan gets a fresh attempt after a failure.
    <ErrorBoundary key={JSON.stringify(plan)} fallback={fallback}>
      <Planned dataset={dataset} plan={plan} />
    </ErrorBoundary>
  );
}

function Planned({ dataset, plan }: { dataset: Dataset; plan: RenderPlan }) {
  const { Block } = registry[plan.component];
  const fields = plan.fields.flatMap((key) => dataset.fields.find((f) => f.key === key) ?? []);
  return <Block dataset={dataset} fields={fields} records={arrangeRecords(dataset, plan)} />;
}
