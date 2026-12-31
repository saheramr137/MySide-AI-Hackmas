import { CloudOff, FileQuestion } from "lucide-react";
import { Link } from "react-router";
import { PageBody, PageHeader } from "@/components/page-header";
import { StatePanel } from "@/components/state-panel";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";

interface WorkspacePendingProps {
  title: string;
  /** What is happening, e.g. that records are loading. */
  status: string;
  /** Present when loading failed. */
  failure?: { retry: () => void; retrying: boolean; isMissing: boolean } | undefined;
}

/** Stands in for a workspace whose records are not available, at the same size and position. */
export function WorkspacePending({ title, status, failure }: WorkspacePendingProps) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="workspace-title">
      <PageHeader
        title={title}
        isWorking={!failure || failure.retrying}
        note={<p role="status">{status}</p>}
      />
      {failure ? (
        <PageBody>
          {failure.isMissing ? (
            // Asking again would not bring it back.
            <StatePanel
              icon={FileQuestion}
              title={t.data.missing.title}
              actions={
                <Button asChild>
                  <Link to="/data">{t.data.home.back}</Link>
                </Button>
              }
            >
              <p>{t.data.missing.help}</p>
            </StatePanel>
          ) : (
            <StatePanel
              icon={CloudOff}
              title={t.failure.title}
              actions={
                <Button disabled={failure.retrying} onClick={failure.retry}>
                  {failure.retrying ? t.failure.retrying : t.failure.retry}
                </Button>
              }
            >
              <p>{t.failure.help}</p>
            </StatePanel>
          )}
        </PageBody>
      ) : (
        <div aria-hidden className="divide-y border-b motion-safe:animate-pulse">
          {["w-40", "w-52", "w-32", "w-44", "w-36"].map((width) => (
            <div
              key={width}
              className="flex h-11.5 items-center justify-between gap-6 px-(--gutter)"
            >
              <div className={`h-3 rounded-full bg-muted ${width}`} />
              <div className="h-3 w-20 rounded-full bg-muted" />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
