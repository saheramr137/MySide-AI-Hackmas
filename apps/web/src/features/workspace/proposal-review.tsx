import { sumQuantity } from "@myside/contracts";
import { ArrowRight, Check, CircleAlert, RefreshCw, RotateCcw } from "lucide-react";
import { useId, useState, type ReactNode, type Ref } from "react";
import { Coverage } from "@/components/coverage";
import { DecisionBar } from "@/components/decision-bar";
import { Steps } from "@/components/steps";
import { Button, Point } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import type { Review, Stage, StageOption } from "./use-review";
import { Verdict } from "./verdict";

interface ProposalReviewProps {
  ref: Ref<HTMLDivElement>;
  review: Review;
  isSaving: boolean;
  failed: boolean;
  onChoose: (stage: Stage) => void;
  onKeep: () => void;
  onCancel: () => void;
  /** Makes the same request again, on the records as they are now. */
  onRepeat: () => void;
  /** The records, as the selected view shows them. */
  children: ReactNode;
}

/**
 * The transformation. The same records are shown as they are now, as asked for, and in a safer version;
 * choosing one moves the records to where that view would put them. Nothing is approved until "Keep".
 * What is only a preview has a frame of its own and an edge of narrow strips; the decision is made on night.
 */
export function ProposalReview(props: ProposalReviewProps) {
  const { ref, review, isSaving, failed, onChoose, onKeep, onCancel, onRepeat, children } = props;
  const { t, formatNumber } = useI18n();
  const { steps } = t.proposal;
  const { selected, options } = review;
  const hidden = sumQuantity(selected.shown.simulation?.hidden ?? []);
  // Where to go from an option that cannot be kept.
  const next = options.findLast((option) => option.canKeep);

  return (
    <div
      ref={ref}
      role="group"
      aria-label={t.proposal.label}
      tabIndex={-1}
      // It gets the focus, and must then begin below the header of the page, which stays in sight.
      className="m-2 rounded-xl bg-card shadow-proposed ring-2 ring-primary outline-none max-lg:scroll-mt-48 sm:m-3"
    >
      <div className="relative isolate rounded-t-xl bg-proposed px-4 pt-4 pb-9 sm:px-5">
        <Steps
          label={steps.label}
          steps={[steps.asked, steps.preview, steps.decide, steps.inUse]}
          now={isSaving ? 3 : 2}
        />
        <p className="heading-lead mt-3 text-balance">
          <bdi>{review.request}</bdi>
        </p>
        <Stages options={options} selected={selected.stage} onChoose={onChoose} />
        <span aria-hidden className="strips absolute inset-x-0 bottom-0 h-5 rotate-180 bg-card" />
      </div>

      <div aria-live="polite" className="px-4 pt-2 pb-4 empty:hidden sm:px-5">
        {review.outdated ? (
          <Notice icon={RefreshCw} title={t.proposal.outdatedTitle}>
            <p>{t.proposal.outdatedHelp}</p>
          </Notice>
        ) : failed ? (
          <Notice tone="error" icon={CircleAlert} title={t.proposal.failed} />
        ) : (
          <Verdict option={selected} />
        )}
      </div>

      <div className="border-t [--gutter:1rem] sm:[--gutter:1.25rem]">{children}</div>

      <DecisionBar
        className="px-2"
        note={review.proposal.temporary ? t.proposal.temporaryNote : t.proposal.note}
        isWorking={isSaving}
      >
        {review.outdated ? (
          <Button onClick={onRepeat}>
            <RotateCcw aria-hidden />
            {t.proposal.repeat}
          </Button>
        ) : selected.canKeep ? (
          <Button disabled={isSaving} onClick={onKeep}>
            {review.proposal.temporary
              ? t.proposal.useForNow
              : hidden > 0
                ? t.proposal.keepHiding(formatNumber(hidden))
                : t.proposal.keep}
            <Point icon={Check} />
          </Button>
        ) : (
          next && (
            <Button onClick={() => onChoose(next.stage)}>
              {next.stage === "alternative" ? t.proposal.showSafer : t.proposal.showProposed}
              <ArrowRight aria-hidden className="rtl:-scale-x-100" />
            </Button>
          )
        )}
        <Button variant="outline" disabled={isSaving} onClick={onCancel}>
          {t.proposal.cancel}
        </Button>
      </DecisionBar>
    </div>
  );
}

interface StagesProps {
  options: StageOption[];
  selected: Stage;
  onChoose: (stage: Stage) => void;
}

function Stages({ options, selected, onChoose }: StagesProps) {
  const { t } = useI18n();
  const name = useId();
  // The choice shows at once, while the records are still moving to where it puts them.
  const [picked, setPicked] = useState(selected);
  const [synced, setSynced] = useState(selected);
  if (synced !== selected) {
    setSynced(selected);
    setPicked(selected);
  }
  return (
    <fieldset className="mt-4">
      <legend className="sr-only">{t.proposal.versions}</legend>
      <div className="grid gap-2 @2xl:auto-cols-fr @2xl:grid-flow-col">
        {options.map((option) => (
          <label
            key={option.stage}
            className="flex cursor-pointer gap-3 rounded-lg border border-transparent bg-card/55 p-3.5 text-card-foreground transition-colors hover:border-input has-checked:border-primary has-checked:bg-card has-checked:shadow-raised has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
          >
            <input
              type="radio"
              name={name}
              checked={option.stage === picked}
              onChange={() => {
                setPicked(option.stage);
                onChoose(option.stage);
              }}
              className="mt-1 size-3.5 shrink-0 cursor-pointer appearance-none rounded-full border-[1.5px] border-input outline-none checked:border-you checked:bg-you"
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-semibold">{t.proposal.stages[option.stage]}</span>
              <span className="text-sm text-muted-foreground first-letter:uppercase">
                {option.shown.title}
              </span>
              {option.shown.simulation && (
                <span className="mt-1.5">
                  <Coverage simulation={option.shown.simulation} />
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
