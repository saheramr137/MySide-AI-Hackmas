import { AgentPanel, type SuggestedChange } from "@/features/agent/agent-panel";
import { AgentSheet } from "@/features/agent/agent-sheet";
import type { Dataset } from "@/features/renderer/dataset";
import { defaultPlan, describePlan, type RenderPlan } from "@/features/renderer/render-plan";
import { useViewPreview } from "@/features/workspace/use-view-preview";
import { Workspace } from "@/features/workspace/workspace";
import { useI18n } from "@/i18n/i18n";
import { AppShell } from "./app-shell";

interface DatasetPageProps {
  dataset: Dataset;
  /** PLACEHOLDER for a real proposal; see AgentPanel. */
  alternative: RenderPlan;
}

export function DatasetPage({ dataset, alternative }: DatasetPageProps) {
  const { t } = useI18n();
  const { kept, resolved, isPreviewing, preview, keep, cancel } = useViewPreview(dataset);

  const next = kept.plan.component === alternative.component ? defaultPlan(dataset) : alternative;
  const suggestion: SuggestedChange = {
    description: describePlan(next, dataset, t),
    apply: () => preview(next),
  };

  return (
    <AppShell
      title={dataset.label}
      agent={<AgentPanel suggestion={suggestion} isPreviewing={isPreviewing} />}
      agentSheet={isPreviewing ? null : <AgentSheet suggestion={suggestion} />}
    >
      <Workspace
        dataset={dataset}
        resolved={resolved}
        isPreviewing={isPreviewing}
        onKeep={keep}
        onCancel={cancel}
      />
    </AppShell>
  );
}
