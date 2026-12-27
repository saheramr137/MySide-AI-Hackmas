import { sumQuantity } from "@myside/contracts";
import { RotateCcw } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import type { PresentedView } from "@/adapters/assessed-view";
import { Button } from "@/components/ui/button";
import { DataView } from "@/features/renderer/data-view";
import { useI18n } from "@/i18n/i18n";
import { ProposalReview } from "./proposal-review";
import type { Review, Stage } from "./use-review";
import { WorkspaceTitle } from "./workspace-title";

interface WorkspaceProps {
  title: string;
  /** What matters about these records right now. Makes way for a proposal while one is reviewed. */
  brief?: ReactNode;
  shown: PresentedView;
  isOriginal: boolean;
  review: Review | null;
  sampleLabel?: string | undefined;
  onChoose: (stage: Stage) => void;
  onKeep: () => void;
  onCancel: () => void;
  onRestore: () => void;
}

export function Workspace(props: WorkspaceProps) {
  const { title, brief, shown, isOriginal, review } = props;
  const { t, formatNumber } = useI18n();
  const isPreview = review !== null && review.selected.stage !== "now";

  const status = () => {
    if (isPreview) return t.view.previewing(shown.title);
    const showing = t.view.showing(shown.title);
    const { simulation } = shown;
    if (!simulation || simulation.hidden.length === 0) return showing;
    const hidden = formatNumber(sumQuantity(simulation.hidden));
    return `${showing} ${t.view.coverage(formatNumber(simulation.shown), formatNumber(simulation.total), hidden)}.`;
  };

  const titleRef = useRef<HTMLHeadingElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const wasReviewing = useRef(false);
  const proposal = review?.proposal;

  // The control that was used disappears in both directions, so focus must be placed deliberately.
  useEffect(() => {
    if (proposal) reviewRef.current?.focus();
    else if (wasReviewing.current) titleRef.current?.focus();
    wasReviewing.current = proposal !== undefined;
  }, [proposal]);

  const records = <DataView dataset={shown.dataset} resolved={shown.resolved} />;

  // Cards have edges of their own, which line up with the page. Anything else gets a frame.
  const { plan, problem } = shown.resolved;
  const isCards = plan.component === "cards" && !problem && shown.dataset.records.length > 0;
  const frame = isCards ? "-mx-4 sm:-mx-5" : "mt-4 overflow-hidden rounded-xl border bg-card";

  return (
    <section aria-labelledby="workspace-title" className="@container">
      <WorkspaceTitle ref={titleRef}>{title}</WorkspaceTitle>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
        <p role="status">{status()}</p>
        {!review && !isOriginal && (
          <Button
            variant="link"
            size="inline"
            onClick={() => {
              titleRef.current?.focus();
              props.onRestore();
            }}
          >
            <RotateCcw aria-hidden />
            {t.proposal.restore}
          </Button>
        )}
      </div>
      {review ? (
        <ProposalReview
          ref={reviewRef}
          review={review}
          sampleLabel={props.sampleLabel}
          onChoose={props.onChoose}
          onKeep={props.onKeep}
          onCancel={props.onCancel}
        >
          {records}
        </ProposalReview>
      ) : (
        <>
          {brief && (
            <div className="lit-panel mt-6 rounded-xl border bg-subtle/50 p-4 sm:p-5">{brief}</div>
          )}
          <div className={frame}>{records}</div>
        </>
      )}
    </section>
  );
}
