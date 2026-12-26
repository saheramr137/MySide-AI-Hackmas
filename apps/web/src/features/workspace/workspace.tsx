import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { DataView } from "@/features/renderer/data-view";
import { describePlan } from "@/features/renderer/render-plan";
import { useI18n } from "@/i18n/i18n";
import { ProposalReview } from "./proposal-review";
import type { Proposal, ProposalOption, ShownView } from "./record-view";
import { WorkspaceFrame, WorkspaceTitle } from "./workspace-frame";

interface WorkspaceProps {
  title: string;
  shown: ShownView;
  kept: ShownView;
  isOriginal: boolean;
  review: { proposal: Proposal; option: ProposalOption } | null;
  onChoose: (optionId: string) => void;
  onKeep: () => void;
  onCancel: () => void;
  onRestore: () => void;
}

export function Workspace(props: WorkspaceProps) {
  const { title, shown, kept, isOriginal, review } = props;
  const { t, formatNumber } = useI18n();
  const describe = (view: ShownView) =>
    view.title ?? describePlan(view.resolved.plan, view.dataset, t);
  const status = () => {
    if (isReviewing) return t.view.previewing(describe(shown));
    const { coverage } = shown;
    const showing = t.view.showing(describe(shown));
    if (!coverage || coverage.shown === coverage.total) return showing;
    const { shown: count, total, unit } = coverage;
    return `${showing} ${t.proposal.coverage(formatNumber(count), formatNumber(total), unit)}.`;
  };

  const titleRef = useRef<HTMLHeadingElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const wasReviewing = useRef(false);
  const isReviewing = review !== null;

  // The control that was used disappears in both directions, so focus must be placed deliberately.
  useEffect(() => {
    if (isReviewing) reviewRef.current?.focus();
    else if (wasReviewing.current) titleRef.current?.focus();
    wasReviewing.current = isReviewing;
  }, [isReviewing]);

  return (
    <section aria-labelledby="workspace-title">
      <WorkspaceTitle ref={titleRef}>{title}</WorkspaceTitle>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 text-muted-foreground">
        <p role="status">{status()}</p>
        {!isReviewing && !isOriginal && (
          <Button
            variant="link"
            className="h-auto p-0 max-sm:h-11"
            onClick={() => {
              titleRef.current?.focus();
              props.onRestore();
            }}
          >
            {t.proposal.restore}
          </Button>
        )}
      </div>
      <WorkspaceFrame proposed={isReviewing}>
        {review && (
          <ProposalReview
            ref={reviewRef}
            proposal={review.proposal}
            option={review.option}
            currentView={describe(kept)}
            canKeep={shown.resolved.problem === null}
            onChoose={props.onChoose}
            onKeep={props.onKeep}
            onCancel={props.onCancel}
          />
        )}
        <DataView dataset={shown.dataset} resolved={shown.resolved} />
      </WorkspaceFrame>
    </section>
  );
}
