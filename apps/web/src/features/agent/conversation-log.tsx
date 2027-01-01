import { canApply, sumQuantity, type Proposal } from "@myside/contracts";
import { cn } from "cn";
import {
  Check,
  CloudOff,
  Eye,
  History,
  Hourglass,
  RotateCcw,
  ShieldAlert,
  Undo2,
  WifiOff,
} from "lucide-react";
import { countedIn } from "@/adapters/assessed-view";
import { Coverage } from "@/components/coverage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { WorkingLight } from "@/components/working-light";
import { MemorySuggestionCard } from "@/features/memory/memory-suggestion";
import { RememberedInConversation } from "@/features/memory/remembered";
import { ListenButton, Spoken } from "@/features/speech/listen";
import { useListen } from "@/features/speech/use-listen";
import { useI18n } from "@/i18n/i18n";
import { Request } from "./request";
import { Suggestions } from "./suggestions";
import type { Conversation, Outcome, Turn } from "./use-conversation";

interface ConversationLogProps {
  conversation: Conversation;
  examples: string[];
}

export function ConversationLog({ conversation, examples }: ConversationLogProps) {
  const { turns, isThinking, send, retry } = conversation;
  return (
    <div role="log" className="flex flex-col gap-7">
      {turns.map((turn, index) => {
        const isLatest = index === turns.length - 1;
        return (
          <article
            key={turn.id}
            className="flex animate-arrive flex-col gap-4 motion-reduce:animate-none"
          >
            <Request>{turn.request}</Request>
            <div className="flex min-w-0 flex-col gap-3">
              <Reply
                turn={turn}
                examples={isLatest ? examples : []}
                disabled={isThinking || !isLatest}
                onSend={send}
                onRetry={() => retry(turn)}
              />
            </div>
          </article>
        );
      })}
    </div>
  );
}

interface ReplyProps {
  turn: Turn;
  examples: string[];
  disabled: boolean;
  onSend: Conversation["send"];
  onRetry: () => void;
}

function Reply({ turn, examples, disabled, onSend, onRetry }: ReplyProps) {
  const { t } = useI18n();
  const { reply } = turn;
  if (reply.phase === "thinking") {
    return (
      <>
        <p className="text-muted-foreground">{t.agent.thinking}</p>
        <WorkingLight className="w-full" />
      </>
    );
  }
  if (reply.phase === "noModel") {
    return (
      <>
        <WithoutModel text={t.agent.noModel.unanswered} disabled={disabled} onRetry={onRetry} />
        <Suggestions
          label={t.agent.noModel.examples}
          items={examples}
          disabled={disabled}
          onChoose={(example) => onSend(example)}
        />
      </>
    );
  }
  if (reply.phase === "unreachable" || reply.phase === "limited") {
    const isLimited = reply.phase === "limited";
    const Icon = isLimited ? Hourglass : WifiOff;
    return (
      <>
        <p className="flex items-start gap-2">
          <Icon aria-hidden className="mt-1 size-4 shrink-0 text-destructive" />
          {isLimited ? t.agent.limited(reply.isLong) : t.agent.unreachable}
        </p>
        <Button variant="outline" className="w-fit" disabled={disabled} onClick={onRetry}>
          <RotateCcw aria-hidden />
          {t.agent.retry}
        </Button>
      </>
    );
  }

  if (reply.phase === "expired") return <p>{t.agent.questionExpired}</p>;

  const { response, outcome } = reply;
  // Said before the answer, so that nobody takes a matched phrase for the work of an AI.
  const notice = "withoutModel" in response && response.withoutModel && (
    <WithoutModel text={t.agent.noModel.matched} disabled={disabled} onRetry={onRetry} />
  );
  switch (response.status) {
    case "question":
      return (
        <>
          {notice}
          <p>
            <bdi>{response.question}</bdi>
          </p>
          <Suggestions
            label={t.agent.answers}
            items={response.choices}
            disabled={disabled}
            onChoose={(choice) => onSend(choice)}
          />
        </>
      );
    case "failure":
      return (
        <>
          <p>{t.agent.failure[response.reason]}</p>
          <Suggestions
            label={t.agent.examples}
            items={examples}
            disabled={disabled}
            onChoose={(example) => onSend(example)}
          />
        </>
      );
    case "memory":
      return response.suggestion ? (
        <MemorySuggestionCard suggestion={response.suggestion} />
      ) : (
        <RememberedInConversation />
      );
    default:
      return (
        <>
          {notice}
          <ProposalReply proposal={response} outcome={outcome} />
        </>
      );
  }
}

/** No AI answered. Asking again is offered, because the model may be back. */
function WithoutModel({
  text,
  disabled,
  onRetry,
}: {
  text: string;
  disabled: boolean;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-start gap-3">
      <Notice icon={CloudOff} title={t.agent.noModel.title}>
        <p>{text}</p>
      </Notice>
      <Button variant="outline" className="w-fit" disabled={disabled} onClick={onRetry}>
        <RotateCcw aria-hidden />
        {t.agent.noModel.retry}
      </Button>
    </div>
  );
}

/** What the agent found, in short. The decision itself is made in the workspace. */
function ProposalReply({
  proposal,
  outcome,
}: {
  proposal: Proposal;
  outcome: Outcome | undefined;
}) {
  const { t } = useI18n();
  const { simulation } = proposal.requested;
  const listening = useListen({ kind: "preview", previewId: proposal.previewId });
  return (
    <>
      <p>{useFinding(proposal)}</p>
      {/* Only while there is something to decide: what is over is not said again. */}
      {!outcome && (
        <>
          <span className="w-fit">
            <ListenButton listening={listening} />
          </span>
          <Spoken listening={listening} />
        </>
      )}
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-col gap-3 p-3.5">
          <Coverage simulation={simulation} />
          <p className="flex flex-wrap gap-1.5">
            {canApply(proposal.requested) ? (
              <Badge tone="safe">
                <Check aria-hidden />
                {t.agent.canKeep}
              </Badge>
            ) : (
              <Badge tone="urgent">
                <ShieldAlert aria-hidden />
                {t.agent.cannotKeep}
              </Badge>
            )}
            {proposal.temporary && <Badge>{t.view.temporary}</Badge>}
          </p>
        </div>
        <Outcomes outcome={outcome} />
      </div>
      {proposal.memory && <MemorySuggestionCard suggestion={proposal.memory} />}
    </>
  );
}

const OUTCOMES = { kept: Check, cancelled: Undo2, replaced: History } as const;

/** What became of the preview. While it is open, it is the person's turn, and the orange point says so. */
function Outcomes({ outcome }: { outcome: Outcome | undefined }) {
  const { t } = useI18n();
  const Icon = outcome ? OUTCOMES[outcome] : Eye;
  return (
    <p
      className={cn(
        "flex items-center gap-2 border-t px-3.5 py-2.5 text-sm",
        outcome === "kept"
          ? "bg-safe-surface text-safe"
          : outcome
            ? "text-muted-foreground"
            : "bg-proposed",
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      <span className="flex-1">{outcome ? t.agent.outcome[outcome] : t.agent.reviewing}</span>
      {!outcome && <span aria-hidden className="size-2 shrink-0 rounded-full bg-you" />}
    </p>
  );
}

function useFinding(proposal: Proposal): string {
  const { t, formatNumber } = useI18n();
  const { simulation } = proposal.requested;
  const amount = (count: number) => countedIn(simulation, t)(count, formatNumber);
  const hidden = sumQuantity(simulation.hidden);
  if (hidden === 0) return t.agent.findsAll(amount(simulation.shown));
  const finding = t.agent.findsHidden(amount(hidden));
  const hasAlternative = proposal.status === "warning" && proposal.alternative !== null;
  return hasAlternative ? `${finding} ${t.agent.findsSafer}` : finding;
}
