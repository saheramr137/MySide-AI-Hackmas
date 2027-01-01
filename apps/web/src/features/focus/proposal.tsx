import type {
  CoverageQuestion,
  FocusContent,
  FocusProposal,
  FocusResponse,
} from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { Brain, Check, CircleAlert, Pencil, Sparkles } from "lucide-react";
import { useId, useState } from "react";
import { Button, Point } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import { hasCode } from "@/lib/api-client";
import { canBeChanged, ContentFields, isFilled } from "./content-fields";
import { plainText } from "./figures";
import { focusQuery, useConfirmFocus, usePreviewFocus, useProposeFocus } from "./queries";

export type Outcome = "saved" | "declined" | "tried";
/** What a page needs to show something that is only tried, and to keep it after all. */
export interface Trial {
  focus: FocusResponse;
  request: { conversationId: string; proposalId: string; items: string[]; isComplete?: boolean };
}

interface ProposalProps {
  datasetId: string;
  conversationId: string;
  proposal: FocusProposal;
  /** Something else has been said since. */
  disabled: boolean;
  /** What the person has decided, if they have. */
  settled: Outcome | undefined;
  onSettled: (outcome: Outcome) => void;
  /** Shows the page as it would be. Without it, that is not offered. */
  onTry?: ((trial: Trial) => void) | undefined;
}

/**
 * What MySide has understood about the person, and what it would change. Each part can be changed or taken out, tried without keeping it, and nothing
 * is stored before they say yes.
 */
export function FocusProposalCard(props: ProposalProps) {
  const { datasetId, disabled, settled, onSettled, onTry } = props;
  const { t, locale } = useI18n();
  const words = t.focus.proposal;
  /** After a change by hand, the server has made a new proposal of it. */
  const [own, setOwn] = useState({
    conversationId: props.conversationId,
    proposal: props.proposal,
  });
  const { conversationId, proposal } = own;
  const { proposalId, action, items, effects, asksCoverage, notes, understoodBy } = proposal;
  const [left, setLeft] = useState<readonly string[]>(() => items.map(({ id }) => id));
  const [isComplete, setComplete] = useState<boolean | undefined>(undefined);
  const [changing, setChanging] = useState<string | null>(null);
  const confirm = useConfirmFocus(datasetId, () => onSettled("saved"));
  const preview = usePreviewFocus(datasetId);
  const propose = useProposeFocus(datasetId);
  const isForget = action === "forget";
  /** Of what they said, and not of what they have changed by hand since. */
  const { leftOut = [] } = props.proposal;
  const title = isForget ? words.forget : words.remember;
  const isDone = settled === "saved" || settled === "declined";
  const isOpen = !isDone && !disabled;
  const isWorking = confirm.isPending || preview.isPending || propose.isPending;
  const request = {
    ...{ conversationId, proposalId, items: [...left] },
    ...(isComplete !== undefined && asksCoverage && { isComplete }),
  };
  const error = confirm.error ?? preview.error ?? propose.error;

  /** Everything that was proposed, with one part as the person wants it. */
  function change(id: string, content: FocusContent) {
    const contents = items.flatMap((one) =>
      one.id === id ? [content] : left.includes(one.id) ? [one.content] : [],
    );
    propose.mutate(
      { contents, conversationId },
      {
        onSuccess: (made) => {
          setOwn(made);
          setLeft(made.proposal.items.map((one) => one.id));
          setComplete(undefined);
          setChanging(null);
        },
      },
    );
  }

  return (
    <div
      role="group"
      aria-label={title}
      className="flex flex-col gap-4 rounded-xl border bg-card p-4 text-card-foreground"
    >
      <p className="flex items-start gap-2 font-semibold">
        <Brain aria-hidden className="mt-0.5 size-4.5 shrink-0 text-primary" />
        {title}
      </p>
      <ul className="flex flex-col gap-1">
        {items.map(({ id, text, content, replaces }) => (
          <li key={id} className="flex flex-col gap-2">
            <div className="flex items-start gap-1">
              <label className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-md py-1.5 has-disabled:cursor-default max-lg:min-h-11">
                <input
                  type="checkbox"
                  checked={left.includes(id)}
                  disabled={!isOpen || isWorking}
                  className="focus-ring mt-1 size-4 shrink-0 accent-primary"
                  onChange={({ target }) =>
                    setLeft((known) =>
                      target.checked ? [...known, id] : known.filter((one) => one !== id),
                    )
                  }
                />
                <span className="min-w-0">
                  <bdi>{text[locale]}</bdi>
                  {replaces && (
                    <span className="block text-sm text-muted-foreground">
                      <bdi>{words.instead(replaces[locale])}</bdi>
                    </span>
                  )}
                </span>
              </label>
              {isOpen && !isForget && canBeChanged(content) && changing !== id && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={words.editThis(plainText(text[locale]))}
                  title={words.edit}
                  onClick={() => setChanging(id)}
                >
                  <Pencil aria-hidden />
                </Button>
              )}
            </div>
            {changing === id && (
              <EditPart
                datasetId={datasetId}
                content={content}
                isWorking={propose.isPending}
                onCancel={() => setChanging(null)}
                onUse={(next) => change(id, next)}
              />
            )}
          </li>
        ))}
      </ul>
      {notes.map((note) => (
        <p key={note.en} className="text-sm text-pretty text-muted-foreground">
          <bdi>{note[locale]}</bdi>
        </p>
      ))}
      {leftOut.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-lg bg-subtle p-3.5 text-sm">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-urgent" />
          <div className="flex min-w-0 flex-col gap-1 text-pretty">
            <p className="font-medium">{words.leftOut}</p>
            <ul className="flex flex-col gap-1">
              {leftOut.map((said) => (
                <li key={said} className="wrap-anywhere">
                  {words.quoted(said)}
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground">{words.leftOutHelp}</p>
          </div>
        </div>
      )}
      {isOpen && asksCoverage && (
        <Completeness question={asksCoverage} value={isComplete} onChoose={setComplete} />
      )}
      {isOpen && effects.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t pt-3.5 text-sm">
          <p className="flex items-center gap-1.5 font-medium">
            <Sparkles aria-hidden className="size-4 text-primary" />
            {words.changes}
          </p>
          <ul className="flex flex-col gap-1 text-pretty text-muted-foreground">
            {effects.map((effect) => (
              <li key={effect.en}>
                <bdi>{effect[locale]}</bdi>
              </li>
            ))}
          </ul>
        </div>
      )}
      {isOpen && (
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={left.length === 0 || isWorking || changing !== null}
            onClick={() => confirm.mutate(request)}
          >
            {isForget ? words.yesForget : words.yes}
            <Point icon={Check} />
          </Button>
          {!isForget && onTry && (
            <Button
              variant="outline"
              disabled={left.length === 0 || isWorking || changing !== null}
              onClick={() =>
                preview.mutate(request, {
                  onSuccess: (focus) => {
                    onTry({ focus, request });
                    onSettled("tried");
                  },
                })
              }
            >
              {words.once}
            </Button>
          )}
          <Button variant="ghost" disabled={isWorking} onClick={() => onSettled("declined")}>
            {words.no}
          </Button>
        </div>
      )}
      {isOpen && (
        <p className="text-xs text-pretty text-muted-foreground">
          {words.understood[understoodBy]}
        </p>
      )}
      <div aria-live="polite" className="text-sm empty:hidden">
        {settled === "saved" ? (
          <p className="flex items-start gap-1.5 text-safe">
            <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
            {isForget ? words.forgotten : words.saved}
          </p>
        ) : settled === "declined" ? (
          <p className="text-muted-foreground">{words.declined}</p>
        ) : error ? (
          <p className="flex items-start gap-1.5 text-destructive">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {hasCode(error, "STALE_VERSION", "NOT_FOUND") ? words.gone : words.failed}
          </p>
        ) : (
          settled === "tried" && <p className="text-muted-foreground">{words.tried}</p>
        )}
      </div>
    </div>
  );
}

function EditPart({
  datasetId,
  content,
  isWorking,
  onUse,
  onCancel,
}: {
  datasetId: string;
  content: FocusContent;
  isWorking: boolean;
  onUse: (content: FocusContent) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const options = useQuery(focusQuery(datasetId)).data?.options;
  const [next, setNext] = useState<FocusContent>(content);
  return (
    <form
      className="flex flex-wrap items-end gap-3 rounded-lg bg-subtle p-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (isFilled(next)) onUse(next);
      }}
    >
      <ContentFields content={next} options={options} onChange={setNext} />
      <div className="flex gap-2">
        <Button type="submit" disabled={!isFilled(next) || isWorking}>
          {t.focus.proposal.done}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          {t.focus.known.cancel}
        </Button>
      </div>
    </form>
  );
}

/** Whether all records of a period are there. The data shows how far it goes, and only a person knows whether something is missing. */
export function Completeness({
  question,
  value,
  onChoose,
}: {
  question: CoverageQuestion;
  value: boolean | undefined;
  onChoose: (isComplete: boolean) => void;
}) {
  const { t, locale, formatDay, formatNumber } = useI18n();
  const words = t.focus.proposal.complete;
  const id = useId();
  const { name, records, firstRecord, lastRecord } = question;
  return (
    <fieldset className="flex flex-col gap-2 border-t pt-3.5">
      <legend className="sr-only">{words.question(name[locale])}</legend>
      <p aria-hidden className="font-medium text-pretty">
        <bdi>{words.question(name[locale])}</bdi>
      </p>
      <p id={id} className="text-sm text-pretty text-muted-foreground">
        {words.facts(formatNumber(records), formatDay(firstRecord), formatDay(lastRecord))}
      </p>
      <div className="flex flex-wrap gap-2">
        {([true, false] as const).map((one) => (
          <label
            key={String(one)}
            className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-full border px-3.5 text-sm font-medium transition-colors hover:border-input has-checked:border-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring max-lg:min-h-11"
          >
            <input
              type="radio"
              name={id}
              aria-describedby={id}
              checked={value === one}
              className="size-4 accent-you outline-none"
              onChange={() => onChoose(one)}
            />
            {one ? words.yes : words.no}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
