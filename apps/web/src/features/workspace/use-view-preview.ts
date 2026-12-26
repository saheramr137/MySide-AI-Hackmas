import { useState } from "react";
import type { Dataset } from "@/features/renderer/dataset";
import { defaultPlan, resolvePlan } from "@/features/renderer/render-plan";
import { withViewTransition } from "@/lib/view-transition";
import { useKeptViews } from "./kept-views";

/** Holds a proposed view apart from the kept one, so cancelling never needs to undo anything. */
export function useViewPreview(dataset: Dataset) {
  const { views, keep } = useKeptViews();
  const [proposal, setProposal] = useState<{ view: unknown } | null>(null);

  const kept = resolvePlan(views[dataset.id] ?? defaultPlan(dataset), dataset);
  const resolved = proposal ? resolvePlan(proposal.view, dataset) : kept;

  return {
    kept,
    resolved,
    isPreviewing: proposal !== null,
    preview: (view: unknown) => withViewTransition(() => setProposal({ view })),
    cancel: () => withViewTransition(() => setProposal(null)),
    keep: () => {
      if (!proposal || resolved.problem) return;
      keep(dataset.id, resolved.plan);
      setProposal(null);
    },
  };
}
