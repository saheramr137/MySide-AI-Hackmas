import { useState } from "react";
import type { Dataset } from "@/features/renderer/dataset";
import { useI18n } from "@/i18n/i18n";
import { withViewTransition } from "@/lib/view-transition";
import { useKeptViews } from "./kept-views";
import { applyView, type Proposal } from "./record-view";

const ORIGINAL = {};

/** Holds a proposal apart from the kept view, so cancelling never needs to undo anything. */
export function useProposal(source: Dataset) {
  const i18n = useI18n();
  const { views, keep } = useKeptViews();
  const [review, setReview] = useState<{ proposal: Proposal; optionId: string } | null>(null);

  const keptView = views[source.id];
  const kept = applyView(keptView ?? ORIGINAL, source, i18n);
  const option =
    review &&
    (review.proposal.alternative?.id === review.optionId
      ? review.proposal.alternative
      : review.proposal.requested);

  return {
    kept,
    isOriginal: keptView === undefined,
    review: review && option && { proposal: review.proposal, option },
    shown: option ? applyView(option, source, i18n) : kept,
    propose: (proposal: Proposal) =>
      withViewTransition(() => setReview({ proposal, optionId: proposal.requested.id })),
    choose: (optionId: string) =>
      withViewTransition(() => setReview((current) => current && { ...current, optionId })),
    cancel: () => withViewTransition(() => setReview(null)),
    keep: () => {
      if (!option) return;
      keep(source.id, option);
      setReview(null);
    },
    restore: () => withViewTransition(() => keep(source.id, undefined)),
  };
}
