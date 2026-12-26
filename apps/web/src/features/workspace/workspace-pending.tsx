import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import { WorkspaceFrame, WorkspaceTitle } from "./workspace-frame";

interface WorkspacePendingProps {
  title: string;
  /** What is happening, e.g. that records are loading. */
  status: string;
  /** Present when loading failed. */
  failure?: { retry: () => void; retrying: boolean } | undefined;
}

/** Stands in for a workspace whose records are not available, at the same size and position. */
export function WorkspacePending({ title, status, failure }: WorkspacePendingProps) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="workspace-title">
      <WorkspaceTitle>{title}</WorkspaceTitle>
      <p role="status" className="mt-1.5 text-muted-foreground">
        {status}
      </p>
      <WorkspaceFrame>
        {failure ? (
          <div className="flex flex-col items-start gap-4 px-5 py-8">
            <p>{t.failure.help}</p>
            <Button className="max-sm:h-11" disabled={failure.retrying} onClick={failure.retry}>
              {failure.retrying ? t.failure.retrying : t.failure.retry}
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
