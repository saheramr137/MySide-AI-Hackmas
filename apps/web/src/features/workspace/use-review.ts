import { canApply, type AssessedView, type Proposal, type WorkspaceId } from "@myside/contracts";
import { useState } from "react";
import { presentOriginal, presentView, type PresentedView } from "@/adapters/assessed-view";
import type { Dataset } from "@/features/renderer/dataset";
import { useI18n } from "@/i18n/i18n";
import { withViewTransition } from "@/lib/view-transition";
import { useKeptViews } from "./kept-views";

/** What the workspace shows during a review: the view in use, what was asked for, or a safer version. */
export type Stage = "now" | "requested" | "alternative";

export interface StageOption {
  stage: Stage;
  shown: PresentedView;
  /** Null for the view in use, which is not up for approval. */
  assessed: AssessedView | null;
  canKeep: boolean;
}

export interface Review {
  request: string;
  proposal: Proposal;
  options: StageOption[];
  selected: StageOption;
}

/** Holds a proposal apart from the kept view, so cancelling never needs to undo anything. */
export function useReview(workspace: WorkspaceId, source: Dataset) {
  const i18n = useI18n();
  const { views, keep } = useKeptViews();
  const [open, setOpen] = useState<{ request: string; proposal: Proposal; stage: Stage } | null>(
    null,
  );

  const saved = views[workspace];
  const kept = saved ? presentView(saved.view, saved.clock, i18n) : presentOriginal(source, i18n);

  const review = open && toReview(open);

  function toReview({ request, proposal, stage }: NonNullable<typeof open>): Review {
    const option = (name: Stage, assessed: AssessedView): StageOption => {
      const shown = presentView(assessed, proposal.basedOn.clock, i18n);
      const canKeep = canApply(assessed) && shown.resolved.problem === null;
      return { stage: name, shown, assessed, canKeep };
    };
    // The original view shows everything there is, which the simulation has just counted.
    const { unit, total } = proposal.requested.simulation;
    const simulation = kept.simulation ?? { unit, total, shown: total, hidden: [] };
    const now: StageOption = {
      stage: "now",
      shown: { ...kept, simulation },
      assessed: null,
      canKeep: false,
    };
    const requested = option("requested", proposal.requested);
    const options = [now, requested];
    if (proposal.status === "warning" && proposal.alternative) {
      options.push(option("alternative", proposal.alternative));
    }
    return {
      request,
      proposal,
      options,
      selected: options.find((candidate) => candidate.stage === stage) ?? requested,
    };
  }

  return {
    kept,
    isOriginal: saved === undefined,
    review,
    shown: review ? review.selected.shown : kept,
    propose: (request: string, proposal: Proposal) =>
      withViewTransition(() => setOpen({ request, proposal, stage: "requested" })),
    choose: (stage: Stage) =>
      withViewTransition(() => setOpen((current) => current && { ...current, stage })),
    cancel: () => withViewTransition(() => setOpen(null)),
    keep: () => {
      if (!review?.selected.canKeep || !review.selected.assessed) return;
      keep(workspace, { view: review.selected.assessed, clock: review.proposal.basedOn.clock });
      setOpen(null);
    },
    restore: () => withViewTransition(() => keep(workspace, undefined)),
  };
}
