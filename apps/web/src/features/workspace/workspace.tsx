import type { Task } from "@myside/contracts";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { describeView, type LocalView } from "./local-view";
import { TaskList } from "./task-list";

interface WorkspaceProps {
  tasks: readonly Readonly<Task>[];
  view: LocalView;
  isPreviewing: boolean;
  onKeep: () => void;
  onCancel: () => void;
}

export function Workspace({ tasks, view, isPreviewing, onKeep, onCancel }: WorkspaceProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const wasPreviewing = useRef(false);

  // The control that was used disappears in both directions, so focus must be placed deliberately.
  useEffect(() => {
    if (isPreviewing) previewRef.current?.focus();
    else if (wasPreviewing.current) headingRef.current?.focus();
    wasPreviewing.current = isPreviewing;
  }, [isPreviewing]);

  return (
    <section aria-labelledby="workspace-title">
      <h1
        id="workspace-title"
        ref={headingRef}
        tabIndex={-1}
        className="w-fit rounded-sm text-3xl font-semibold tracking-tight outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        Tasks
      </h1>
      <p role="status" className="mt-1.5 text-muted-foreground">
        {isPreviewing ? "Previewing" : "Showing"} {describeView(view)}.
      </p>

      <div
        data-previewing={isPreviewing || undefined}
        className="mt-6 overflow-hidden rounded-xl border bg-card text-card-foreground data-previewing:border-primary data-previewing:ring-1 data-previewing:ring-primary"
      >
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
              <Button onClick={onKeep}>Keep this view</Button>
            </div>
          </div>
        )}
        <TaskList tasks={tasks} view={view} />
      </div>
    </section>
  );
}
