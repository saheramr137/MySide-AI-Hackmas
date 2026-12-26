import { useI18n } from "@/i18n/i18n";
import type { AgentPort } from "./agent-port";
import { Composer } from "./composer";
import type { AgentRequest } from "./use-agent-request";

interface AgentPanelProps {
  agent: AgentPort;
  request: AgentRequest;
  /** The request whose proposal is being reviewed in the workspace. */
  reviewing: string | null;
}

export function AgentPanel({ agent, request, reviewing }: AgentPanelProps) {
  const { t } = useI18n();

  if (reviewing !== null) {
    return (
      <div className="flex flex-col gap-1.5">
        <p className="text-sm text-muted-foreground">{t.agent.asked}</p>
        <p className="font-medium">
          <bdi>{reviewing}</bdi>
        </p>
        <p className="mt-3 text-muted-foreground">{t.agent.reviewing}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Composer agent={agent} request={request} />
      {agent.examples.length > 0 && (
        <div>
          <p className="mb-1 text-sm text-muted-foreground">{t.agent.examples}</p>
          <ul className="divide-y border-y">
            {agent.examples.map((example) => (
              <li key={example}>
                <button
                  type="button"
                  disabled={request.status.phase === "thinking"}
                  onClick={() => request.send(example)}
                  className="min-h-11 w-full rounded-sm py-2.5 text-start underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
                >
                  {example}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {agent.notice && <p className="text-sm text-muted-foreground">{agent.notice}</p>}
    </div>
  );
}
