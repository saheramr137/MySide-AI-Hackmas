import { Check, EyeOff } from "lucide-react";
import { useId, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import type { Proposal, ProposalOption } from "./record-view";

interface ProposalReviewProps {
  ref: Ref<HTMLDivElement>;
  proposal: Proposal;
  option: ProposalOption;
  /** The view in use today, in plain words. */
  currentView: string;
  /** False when the proposed view cannot be displayed. */
  canKeep: boolean;
  onChoose: (optionId: string) => void;
  onKeep: () => void;
  onCancel: () => void;
}

/** Everything needed to decide, directly above the records it would affect. */
export function ProposalReview(props: ProposalReviewProps) {
  const { ref, proposal, option, currentView, canKeep, onChoose, onKeep, onCancel } = props;
  const { t, formatNumber } = useI18n();
  const hiddenCount = option.coverage.total - option.coverage.shown;

  return (
    <div
      ref={ref}
      role="group"
      aria-label={t.proposal.label}
      tabIndex={-1}
      className="flex flex-col gap-4 bg-proposed p-5 text-proposed-foreground outline-none"
    >
      <div>
        <p className="text-lg leading-snug font-medium">
          <bdi>{proposal.request}</bdi>
        </p>
        <p className="mt-1 text-sm">
          {t.proposal.note} {t.proposal.now(currentView)}
        </p>
      </div>

      {proposal.alternative ? (
        <Versions
          options={[proposal.requested, proposal.alternative]}
          chosenId={option.id}
          onChoose={onChoose}
        />
      ) : (
        <Consequence option={option} />
      )}

      <div className="flex flex-wrap gap-2 max-sm:*:h-11 max-sm:*:flex-1">
        {canKeep && (
          <Button onClick={onKeep}>
            {hiddenCount > 0 ? t.proposal.keepHiding(formatNumber(hiddenCount)) : t.proposal.keep}
          </Button>
        )}
        <Button variant="outline" onClick={onCancel}>
          {t.proposal.cancel}
        </Button>
      </div>
    </div>
  );
}

interface VersionsProps {
  options: ProposalOption[];
  chosenId: string;
  onChoose: (optionId: string) => void;
}

function Versions({ options, chosenId, onChoose }: VersionsProps) {
  const { t } = useI18n();
  const name = useId();
  return (
    <fieldset>
      <legend className="sr-only">{t.proposal.versions}</legend>
      <div className="grid gap-3 md:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.id}
            className="flex cursor-pointer gap-3 rounded-lg border border-input bg-card p-4 text-card-foreground has-checked:border-primary has-checked:ring-1 has-checked:ring-primary has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
          >
            <input
              type="radio"
              name={name}
              // Uncontrolled: the choice shows at once, while the records are still moving.
              defaultChecked={option.id === chosenId}
              onChange={() => onChoose(option.id)}
              className="mt-1 size-4 shrink-0 accent-primary outline-none"
            />
            <span className="flex flex-col gap-2">
              <span className="font-medium">{option.title}</span>
              <Consequence option={option} />
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Consequence({ option: { coverage, hidden } }: { option: ProposalOption }) {
  const { t, formatNumber } = useI18n();
  const { shown, total, unit } = coverage;
  return (
    <span className="flex flex-col gap-1 text-sm">
      <span>{t.proposal.coverage(formatNumber(shown), formatNumber(total), unit)}</span>
      {hidden.length === 0 ? (
        <span className="flex items-start gap-1.5">
          <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t.proposal.nothingHidden}
        </span>
      ) : (
        hidden.map((item) => (
          <span key={item} className="flex items-start gap-1.5 font-medium text-urgent">
            <EyeOff aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t.proposal.hides(item)}
          </span>
        ))
      )}
    </span>
  );
}
