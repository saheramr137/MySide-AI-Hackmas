import { sumQuantity, type WorkspaceId } from "@myside/contracts";
import { Check, CircleAlert, Eye, RotateCcw, Undo2 } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { MemorySuggestionCard } from "@/features/memory/memory-suggestion";
import { DataView } from "@/features/renderer/data-view";
import { useI18n } from "@/i18n/i18n";
import { ProposalReview } from "./proposal-review";
import type { WorkspaceReview } from "./use-review";
import { SavedRisk } from "./saved-risk";
import { ViewMenu } from "./view-menu";

interface WorkspaceProps {
  id: WorkspaceId;
  title: string;
  /** What matters about these records right now. Makes way for a proposal while one is reviewed. */
  brief?: ReactNode;
  /** Ways to other pages about these records. Not offered during a review. */
  links?: ReactNode;
  state: WorkspaceReview;
  /** An operation on a record of the view in use, by record ID. Never offered in a preview. */
  renderAction?: ((recordId: string) => ReactNode) | undefined;
  /** The agent is trying a request on these records. */
  isTrying: boolean;
  /** Asks for a view. Like any other request, it leads to a preview. */
  onAsk: (request: string) => void;
  onKeep: () => void;
  onCancel: () => void;
  onRepeat: (request: string) => void;
}

export function Workspace({
  id,
  title,
  brief,
  links,
  state,
  renderAction,
  isTrying,
  onAsk,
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
    // A view is kept on the server first. Whoever writes the next request by then goes on writing.
    else if (wasReviewing.current && !document.activeElement?.matches("textarea")) {
      titleRef.current?.focus();
    }
    wasReviewing.current = proposal !== undefined;
  }, [proposal]);

  const records = (
    <DataView
      dataset={shown.dataset}
      resolved={shown.resolved}
      renderAction={review ? undefined : renderAction}
    />
  );
  // What was used goes away with the change, so the focus moves to what stays.
  const change = (run: () => void) => () => {
    titleRef.current?.focus();
    run();
  };

  return (
    <section aria-labelledby="workspace-title" className="@container">
      <PageHeader
        title={title}
        titleRef={titleRef}
        isWorking={isTrying}
        note={
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {isPreview ? (
              <Badge tone="preview">
                <Eye aria-hidden />
                {t.view.preview}
              </Badge>
            ) : review || isOriginal ? null : state.isTemporary ? (
              <Badge>{t.view.temporary}</Badge>
            ) : (
              <Badge tone="safe">
                <Check aria-hidden />
                {t.view.inUse}
              </Badge>
            )}
            <p role="status">{status()}</p>
            {!review && state.isTemporary && (
              <Button
                variant="link"
                size="inline"
                disabled={state.isSaving}
                onClick={change(state.returnToSaved)}
              >
                <Undo2 aria-hidden className="rtl:-scale-x-100" />
                {t.view.returnToSaved}
              </Button>
            )}
            {!review && !isOriginal && !state.isTemporary && (
              <Button
                variant="link"
                size="inline"
                disabled={state.isSaving}
                onClick={change(state.restore)}
              >
                <RotateCcw aria-hidden />
                {t.proposal.restore}
              </Button>
            )}
          </div>
        }
        actions={
          !review && (
            <>
              {links}
              <ViewMenu workspace={id} isBusy={isTrying || state.isSaving} onAsk={onAsk} />
            </>
          )
        }
      />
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
          <div className="flex flex-col gap-4 px-(--gutter) pt-5 empty:hidden">
            {state.failed && (
              <div role="alert">
                <Notice tone="error" icon={CircleAlert} title={t.proposal.failed} />
              </div>
            )}
            {state.habit && <MemorySuggestionCard isHabit suggestion={state.habit} />}
            {current && current.risks.length > 0 && (
              <SavedRisk
                current={current}
                safer={state.safer}
                isSaving={state.isSaving}
                onUseSafer={change(state.useSafer)}
              />
            )}
          </div>
          {brief && <div className="border-b px-(--gutter) py-5">{brief}</div>}
          {records}
        </>
      )}
    </section>
  );
}
