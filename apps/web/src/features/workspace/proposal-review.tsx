import { sumQuantity } from "@myside/contracts";
import { ArrowRight, Check, Eye, ShieldAlert, ShieldCheck, TriangleAlert } from "lucide-react";
import { useId, useState, type ReactNode, type Ref } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Units } from "@/components/units";
import { useI18n } from "@/i18n/i18n";
import type { Review, Stage, StageOption } from "./use-review";

interface ProposalReviewProps {
  ref: Ref<HTMLDivElement>;
  review: Review;
  sampleLabel: string | undefined;
  onChoose: (stage: Stage) => void;
  onKeep: () => void;
  onCancel: () => void;
  /** The records, as the selected view shows them. */
  children: ReactNode;
}

/**
 * The transformation. The same records are shown as they are now, as asked for, and in a safer version;
 * choosing one moves the records to where that view would put them. Nothing is approved until "Keep".
 */
export function ProposalReview(props: ProposalReviewProps) {
  const { ref, review, sampleLabel, onChoose, onKeep, onCancel, children } = props;
  const { t, formatNumber } = useI18n();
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
      className="mt-6 rounded-xl border border-primary ring-1 ring-primary outline-none"
    >
      <div className="flex flex-col gap-4 rounded-t-xl bg-proposed p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <p className="text-xl font-semibold text-balance">
            <bdi>{review.request}</bdi>
          </p>
          {sampleLabel && <Badge className="mt-1">{sampleLabel}</Badge>}
        </div>
        <Stages options={options} selected={selected.stage} onChoose={onChoose} />
      </div>

      <div aria-live="polite" className="px-4 pt-4 empty:hidden sm:px-5 sm:pt-5">
        <Verdict option={selected} />
      </div>

      {children}

      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 rounded-b-xl border-t bg-card p-4 sm:px-5 max-sm:*:flex-1">
        {selected.canKeep ? (
          <Button onClick={onKeep}>
            <Check aria-hidden />
            {hidden > 0 ? t.proposal.keepHiding(formatNumber(hidden)) : t.proposal.keep}
          </Button>
        ) : (
          next && (
            <Button onClick={() => onChoose(next.stage)}>
              {next.stage === "alternative" ? t.proposal.showSafer : t.proposal.showProposed}
              <ArrowRight aria-hidden className="rtl:-scale-x-100" />
            </Button>
          )
        )}
        <Button variant="outline" onClick={onCancel}>
          {t.proposal.cancel}
        </Button>
        <p className="text-sm text-muted-foreground max-sm:hidden">{t.proposal.note}</p>
      </div>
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
    <fieldset>
      <legend className="sr-only">{t.proposal.versions}</legend>
      <div className="grid gap-2 @2xl:auto-cols-fr @2xl:grid-flow-col">
        {options.map((option) => (
          <label
            key={option.stage}
            className="flex cursor-pointer gap-3 rounded-lg border bg-card/60 p-3.5 text-card-foreground transition-colors hover:border-input has-checked:border-primary has-checked:bg-card has-checked:ring-1 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
          >
            <input
              type="radio"
              name={name}
              checked={option.stage === picked}
              onChange={() => {
                setPicked(option.stage);
                onChoose(option.stage);
              }}
              className="mt-1 size-4 shrink-0 accent-primary outline-none"
            />
            <span className="flex min-w-0 flex-col gap-1">
              <span className="font-semibold">{t.proposal.stages[option.stage]}</span>
              <span className="text-sm text-muted-foreground first-letter:uppercase">
                {option.shown.title}
              </span>
              <Coverage option={option} />
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Coverage({ option: { shown } }: { option: StageOption }) {
  const { t, formatNumber } = useI18n();
  const { simulation } = shown;
  if (!simulation) return null;
  const amount = (count: number) => t.units[simulation.unit](count, formatNumber);
  const hidden = sumQuantity(simulation.hidden);
  return (
    <span className="mt-1.5 flex flex-col gap-1.5 text-sm font-medium">
      <Units
        filled={simulation.shown}
        total={simulation.total}
        rest="hidden"
        className="gap-0.75 *:size-2"
      />
      {hidden > 0 ? (
        <span className="text-urgent">{t.proposal.hides(amount(hidden))}</span>
      ) : (
        <span className="text-safe">{t.proposal.showsAll(amount(simulation.total))}</span>
      )}
    </span>
  );
}

/** Why the selected view can or cannot be kept, in terms of the people it affects. */
function Verdict({ option: { stage, shown, assessed, canKeep } }: { option: StageOption }) {
  const { t, formatNumber, formatClockTime } = useI18n();
  if (!assessed) {
    return <Notice icon={Eye} title={t.proposal.nowTitle} />;
  }

  const { simulation, risks } = assessed;
  const oven = risks.find((risk) => risk.kind === "exceeds_oven_capacity");
  if (simulation.hidden.length === 0 && !oven) {
    if (shown.resolved.problem) return null;
    return (
      <Notice
        tone="safe"
        icon={ShieldCheck}
        title={stage === "alternative" ? t.proposal.saferTitle : t.proposal.safeTitle}
      >
        <p>{t.proposal.ordersUnchanged}</p>
      </Notice>
    );
  }

  return (
    <Notice
      tone="urgent"
      icon={canKeep ? TriangleAlert : ShieldAlert}
      title={canKeep ? t.proposal.warningTitle : t.proposal.blockedTitle}
    >
      {simulation.hidden.map((portion) => (
        <p key={portion.orderId}>
          {t.proposal.outOfSight(
            t.units[simulation.unit](portion.quantity, formatNumber),
            portion.customer,
            formatClockTime(portion.pickupTime),
          )}
        </p>
      ))}
      {oven && <p>{t.proposal.ovenTooSmall(formatNumber(oven.confirmedCapacity))}</p>}
    </Notice>
  );
}
