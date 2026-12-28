import { sumQuantity } from "@myside/contracts";
import { CircleAlert, RotateCcw, Undo2 } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { MemorySuggestionCard } from "@/features/memory/memory-suggestion";
import { DataView } from "@/features/renderer/data-view";
import { useI18n } from "@/i18n/i18n";
import { ProposalReview } from "./proposal-review";
import type { WorkspaceReview } from "./use-review";
import { SavedRisk } from "./saved-risk";
import { WorkspaceTitle } from "./workspace-title";

interface WorkspaceProps {
  title: string;
  /** What matters about these records right now. Makes way for a proposal while one is reviewed. */
  brief?: ReactNode;
  state: WorkspaceReview;
  /** An operation on a record of the view in use, by record ID. Never offered in a preview. */
  renderAction?: ((recordId: string) => ReactNode) | undefined;
  onKeep: () => void;
  onCancel: () => void;
  onRepeat: (request: string) => void;
}

export function Workspace({
  title,
  brief,
  state,
  renderAction,
  onKeep,
  onCancel,
  onRepeat,
}: WorkspaceProps) {
  const { shown, current, isOriginal, review } = state;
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

  const records = (
    <DataView
      dataset={shown.dataset}
      resolved={shown.resolved}
      renderAction={review ? undefined : renderAction}
    />
  );

  // Cards have edges of their own, which line up with the page. Anything else gets a frame.
  const { plan, problem } = shown.resolved;
  const isCards = plan.component === "cards" && !problem && shown.dataset.records.length > 0;
  const frame = isCards ? "-mx-4 sm:-mx-5" : "mt-4 overflow-hidden rounded-xl border bg-card";

  return (
    <section aria-labelledby="workspace-title" className="@container">
      <WorkspaceTitle ref={titleRef}>{title}</WorkspaceTitle>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
        <p role="status">{status()}</p>
        {!review && state.isTemporary && (
          <>
            <Badge>{t.view.temporary}</Badge>
            <Button
              variant="link"
              size="inline"
              disabled={state.isSaving}
              onClick={() => {
                titleRef.current?.focus();
                state.returnToSaved();
              }}
            >
              <Undo2 aria-hidden className="rtl:-scale-x-100" />
              {t.view.returnToSaved}
            </Button>
          </>
        )}
        {!review && !isOriginal && !state.isTemporary && (
          <Button
            variant="link"
            size="inline"
            disabled={state.isSaving}
            onClick={() => {
              titleRef.current?.focus();
              state.restore();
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
          isSaving={state.isSaving}
          failed={state.failed}
          onChoose={state.choose}
          onKeep={onKeep}
          onCancel={onCancel}
          onRepeat={() => onRepeat(review.request)}
        >
          {records}
        </ProposalReview>
      ) : (
        <>
          {state.failed && (
            <div role="alert" className="mt-6">
              <Notice tone="error" icon={CircleAlert} title={t.proposal.failed} />
            </div>
          )}
          {state.habit && (
            <div className="mt-6">
              <MemorySuggestionCard isHabit suggestion={state.habit} />
            </div>
          )}
          {current && current.risks.length > 0 && (
            <div className="mt-6">
              <SavedRisk
                current={current}
                safer={state.safer}
                isSaving={state.isSaving}
                onUseSafer={() => {
                  titleRef.current?.focus();
                  state.useSafer();
                }}
              />
            </div>
          )}
          {brief && (
            <div className="lit-panel mt-6 rounded-xl border bg-subtle/50 p-4 sm:p-5">{brief}</div>
          )}
          <div className={frame}>{records}</div>
        </>
      )}
    </section>
  );
}
