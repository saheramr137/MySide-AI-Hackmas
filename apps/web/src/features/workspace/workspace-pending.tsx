import { Button } from "@/components/ui/button";
import { WorkspaceFrame, WorkspaceTitle } from "./workspace-frame";

interface WorkspacePendingProps {
  title: string;
  /** Present when loading failed. */
  failure?: { retry: () => void; retrying: boolean } | undefined;
}

/** Stands in for a workspace whose records are not available, at the same size and position. */
export function WorkspacePending({ title, failure }: WorkspacePendingProps) {
  const noun = title.toLowerCase();
  return (
    <section aria-labelledby="workspace-title">
      <WorkspaceTitle>{title}</WorkspaceTitle>
      <p role="status" className="mt-1.5 text-muted-foreground">
        {failure ? `Your ${noun} could not be loaded.` : `Loading your ${noun}…`}
      </p>
      <WorkspaceFrame>
        {failure ? (
          <div className="flex flex-col items-start gap-4 px-5 py-8">
            <p>MySide can't reach the server. Check your connection, then try again.</p>
            <Button className="max-sm:h-11" disabled={failure.retrying} onClick={failure.retry}>
              {failure.retrying ? "Trying again…" : "Try again"}
            </Button>
          </div>
        ) : (
          <div aria-hidden className="divide-y motion-safe:animate-pulse">
            {["w-40", "w-52", "w-32"].map((width) => (
              <div key={width} className="px-5 py-5">
                <div className={`h-4 rounded-sm bg-muted ${width}`} />
              </div>
            ))}
          </div>
        )}
      </WorkspaceFrame>
    </section>
  );
}
