import { canApply, sumQuantity, type Proposal } from "@myside/contracts";
import { Check, Hourglass, RotateCcw, ShieldAlert, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { Coverage } from "@/components/coverage";
import { Mark } from "@/components/mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MemorySuggestionCard } from "@/features/memory/memory-suggestion";
import { RememberedInConversation } from "@/features/memory/remembered";
import { useI18n } from "@/i18n/i18n";
import { Suggestions } from "./suggestions";
import type { Conversation, Outcome, Turn } from "./use-conversation";

interface ConversationLogProps {
  conversation: Conversation;
  examples: string[];
}

export function ConversationLog({ conversation, examples }: ConversationLogProps) {
  const { t } = useI18n();
  const { turns, isThinking, send, retry } = conversation;
  return (
    <div role="log" className="flex flex-col gap-6">
      {turns.map((turn, index) => {
        const isLatest = index === turns.length - 1;
        return (
          <article
            key={turn.id}
            className="flex animate-arrive flex-col gap-4 motion-reduce:animate-none"
          >
            <p className="ms-8 w-fit self-end rounded-lg rounded-ee-sm bg-muted px-3.5 py-2 wrap-anywhere">
              <span className="sr-only">{t.agent.asked} </span>
              <bdi>{turn.request}</bdi>
            </p>
            <div className="flex gap-3">
              <Mark className="mt-0.5 size-5" working={turn.reply.phase === "thinking"} />
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <Reply
                  turn={turn}
                  examples={isLatest ? examples : []}
                  disabled={isThinking || !isLatest}
                  onSend={send}
                  onRetry={() => retry(turn)}
                />
              </div>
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
    return <p className="text-muted-foreground">{t.agent.thinking}</p>;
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
  switch (response.status) {
    case "question":
      return (
        <>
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
      return <ProposalReply proposal={response} outcome={outcome} />;
  }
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
  return (
    <>
      <p>{useFinding(proposal)}</p>
      <Fact>
        <Coverage simulation={simulation} />
        {proposal.temporary && <Badge>{t.view.temporary}</Badge>}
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
      </Fact>
      <p className="text-sm text-muted-foreground">
        {outcome ? t.agent.outcome[outcome] : t.agent.reviewing}
      </p>
      {proposal.memory && <MemorySuggestionCard suggestion={proposal.memory} />}
    </>
  );
}

const Fact = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-end justify-between gap-2 rounded-lg border bg-card p-3">
    {children}
  </div>
);

function useFinding(proposal: Proposal): string {
  const { t, formatNumber } = useI18n();
  const { simulation } = proposal.requested;
  const amount = (count: number) => t.units[simulation.unit](count, formatNumber);
  const hidden = sumQuantity(simulation.hidden);
  if (hidden === 0) return t.agent.findsAll(amount(simulation.shown));
  const finding = t.agent.findsHidden(amount(hidden));
  const hasAlternative = proposal.status === "warning" && proposal.alternative !== null;
  return hasAlternative ? `${finding} ${t.agent.findsSafer}` : finding;
}
