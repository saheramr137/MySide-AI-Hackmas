import { useEffect, useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/i18n/i18n";
import type { AgentPort } from "./agent-port";
import { Composer } from "./composer";
import { ConversationLog } from "./conversation-log";
import { Suggestions } from "./suggestions";
import type { Conversation } from "./use-conversation";

interface AgentPanelProps {
  agent: AgentPort;
  conversation: Conversation;
}

export function AgentPanel({ agent, conversation }: AgentPanelProps) {
  const { t } = useI18n();
  const { turns, isThinking, send } = conversation;

  // Keep the newest answer in sight, as it grows from "working" to a result.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (turns.length === 0) return;
    scroller.current?.scrollTo?.({ top: scroller.current.scrollHeight });
  }, [turns]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={scroller}
        role="region"
        aria-label={t.agent.conversation}
        tabIndex={0}
        data-scrolls
        className="focus-ring relative min-h-0 flex-1 overflow-y-auto px-5 pt-2 pb-6 -outline-offset-2!"
      >
        {turns.length === 0 ? (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <p className="heading-lead text-balance">{t.agent.welcome}</p>
              <p className="text-pretty text-muted-foreground">{t.agent.promise}</p>
            </div>
            <Suggestions
              label={t.agent.examples}
              items={agent.examples}
              disabled={isThinking}
              onChoose={(example) => send(example)}
            />
            {agent.limits && (
              <div className="flex flex-col gap-2 text-sm text-muted-foreground">
                <Badge>{agent.limits.label}</Badge>
                <p>{agent.limits.notice}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-start gap-5 *:w-full">
            {agent.limits && <Badge className="w-fit!">{agent.limits.label}</Badge>}
            <ConversationLog conversation={conversation} examples={agent.examples} />
          </div>
        )}
      </div>
      <div className="px-3 pb-3">
        <Composer agent={agent} conversation={conversation} />
      </div>
    </div>
  );
}
