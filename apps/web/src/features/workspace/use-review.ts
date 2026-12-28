import {
  canApply,
  ViewResponseSchema,
  type AssessedView,
  type MemorySuggestion,
  type PersonalApplyViewRequest,
  type Proposal,
  type ViewResponse,
} from "@myside/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { presentOriginal, presentView, type PresentedView } from "@/adapters/assessed-view";
import type { Dataset } from "@/features/renderer/dataset";
import { useActionId } from "@/hooks/use-action-id";
import { useI18n } from "@/i18n/i18n";
import { apiPost, hasCode } from "@/lib/api-client";
import { viewQuery } from "@/lib/queries";
import { withViewTransition } from "@/lib/view-transition";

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
  /** The records or the view have moved on, so the proposal has to be made again. */
  outdated: boolean;
}

/** `Omit` that keeps the members of a union apart. */
type WithoutId<T> = T extends unknown ? Omit<T, "actionId"> : never;

/** Holds a proposal apart from the saved view, so cancelling never needs to undo anything. */
export function useReview(saved: ViewResponse, source: Dataset) {
  const i18n = useI18n();
  const queryClient = useQueryClient();
  const actionId = useActionId();
  const [open, setOpen] = useState<{ request: string; proposal: Proposal; stage: Stage } | null>(
    null,
  );

  /** A habit that the last change showed. It is offered once, and is no part of the view. */
  const [habit, setHabit] = useState<MemorySuggestion | null>(null);

  const { workspace, current } = saved;
  const kept = current
    ? presentView(current, saved.clock, i18n, source)
    : presentOriginal(source, i18n);

  const apply = useMutation({
    mutationFn: (request: WithoutId<PersonalApplyViewRequest>) =>
      apiPost("/api/view/apply", { ...request, actionId: actionId(request) }, ViewResponseSchema),
    onSuccess: async ({ suggestion, ...response }) => {
      const { queryKey } = viewQuery(workspace);
      // An answer that is already on its way is older than this one.
      await queryClient.cancelQueries({ queryKey });
      withViewTransition(() => {
        queryClient.setQueryData(queryKey, response);
        setOpen(null);
        setHabit(suggestion ?? null);
      });
    },
    onError: () => queryClient.invalidateQueries({ queryKey: viewQuery(workspace).queryKey }),
  });

  const refused = hasCode(
    apply.error,
    "STALE_VERSION",
    "PREVIEW_EXPIRED",
    "UNSAFE_VIEW",
    "NOT_FOUND",
  );
  const review = open && toReview(open);

  function toReview({ request, proposal, stage }: NonNullable<typeof open>): Review {
    const { basedOn } = proposal;
    const option = (name: Stage, assessed: AssessedView): StageOption => {
      const shown = presentView(assessed, basedOn.clock, i18n, source);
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
      outdated:
        refused ||
        saved.recordsVersion > basedOn.recordsVersion ||
        saved.viewVersion > basedOn.viewVersion,
    };
  }

  return {
    current,
    /** The way out when the view in use has become unsafe, tested by the server on the same records. */
    safer: saved.safer ? presentView(saved.safer, saved.clock, i18n, source) : null,
    isOriginal: current === null,
    /** The view in use is only for now, and the saved one is kept behind it. */
    isTemporary: saved.temporary === true,
    habit,
    review,
    shown: review ? review.selected.shown : kept,
    isSaving: apply.isPending,
    /** The last change did not get through. Trying again is safe. */
    failed: apply.isError && !refused,
    propose: (request: string, proposal: Proposal) => {
      apply.reset();
      withViewTransition(() => setOpen({ request, proposal, stage: "requested" }));
    },
    choose: (stage: Stage) =>
      withViewTransition(() => setOpen((value) => value && { ...value, stage })),
    cancel: () => {
      apply.reset();
      withViewTransition(() => setOpen(null));
    },
    keep: (onKept: () => void) => {
      if (!review?.selected.canKeep || review.outdated || review.selected.stage === "now") return;
      apply.mutate(
        {
          target: "preview",
          expectedViewVersion: review.proposal.basedOn.viewVersion,
          previewId: review.proposal.previewId,
          option: review.selected.stage,
        },
        { onSuccess: onKept },
      );
    },
    useSafer: () =>
      apply.mutate({
        target: "safer",
        expectedViewVersion: saved.viewVersion,
        expectedRecordsVersion: saved.recordsVersion,
        workspace,
      }),
    returnToSaved: () =>
      apply.mutate({ target: "saved", expectedViewVersion: saved.viewVersion, workspace }),
    restore: () =>
      apply.mutate({ target: "original", expectedViewVersion: saved.viewVersion, workspace }),
  };
}

export type WorkspaceReview = ReturnType<typeof useReview>;
