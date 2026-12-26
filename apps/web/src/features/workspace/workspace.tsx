import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { DataView } from "@/features/renderer/data-view";
import type { Dataset } from "@/features/renderer/dataset";
import { describePlan, type ResolvedPlan } from "@/features/renderer/render-plan";
import { WorkspaceFrame, WorkspaceTitle } from "./workspace-frame";

interface WorkspaceProps {
  dataset: Dataset;
  resolved: ResolvedPlan;
  isPreviewing: boolean;
  onKeep: () => void;
  onCancel: () => void;
}

export function Workspace({ dataset, resolved, isPreviewing, onKeep, onCancel }: WorkspaceProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const wasPreviewing = useRef(false);

  // The control that was used disappears in both directions, so focus must be placed deliberately.
  useEffect(() => {
    if (isPreviewing) previewRef.current?.focus();
    else if (wasPreviewing.current) titleRef.current?.focus();
    wasPreviewing.current = isPreviewing;
  }, [isPreviewing]);

  return (
    <section aria-labelledby="workspace-title">
      <WorkspaceTitle ref={titleRef}>{dataset.label}</WorkspaceTitle>
      <p role="status" className="mt-1.5 text-muted-foreground">
        {isPreviewing ? "Previewing" : "Showing"} {describePlan(resolved.plan, dataset)}.
      </p>
      <WorkspaceFrame proposed={isPreviewing}>
        {isPreviewing && (
          <div
            ref={previewRef}
            role="group"
            aria-label="Proposed view"
            tabIndex={-1}
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 bg-proposed px-5 py-4 text-proposed-foreground outline-none"
          >
            <p>This is a preview. Your view has not changed.</p>
            <div className="flex gap-2 max-sm:w-full max-sm:*:h-11 max-sm:*:flex-1">
              <Button variant="outline" onClick={onCancel}>
                Cancel
              </Button>
              {!resolved.problem && <Button onClick={onKeep}>Keep this view</Button>}
            </div>
          </div>
        )}
        <DataView dataset={dataset} resolved={resolved} />
      </WorkspaceFrame>
    </section>
  );
}
