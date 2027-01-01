import type { ViewResponse } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { CloudOff } from "lucide-react";
import type { ReactNode } from "react";
import { Notice } from "@/components/ui/notice";
import { AgentPanel } from "@/features/agent/agent-panel";
import { createApiAgent } from "@/features/agent/api-agent";
import { AgentSheet } from "@/features/agent/agent-sheet";
import { useAgentSheet } from "@/features/agent/use-agent-sheet";
import { isProposal, useConversation } from "@/features/agent/use-conversation";
import type { Dataset } from "@/features/renderer/dataset";
import { useReview } from "@/features/workspace/use-review";
import { Workspace } from "@/features/workspace/workspace";
import { useI18n } from "@/i18n/i18n";
import { agentStatusQuery } from "@/lib/queries";
import { AppShell } from "./app-shell";

interface DatasetPageProps {
  /** The person's saved view of this workspace. */
  view: ViewResponse;
  /** The records in their original view. */
  dataset: Dataset;
  brief?: ReactNode;
  /** Ways to other pages about these records. */
  links?: ReactNode;
  /** The records could not be read again, so they may be out of date. */
  offline: boolean;
  renderAction?: ((recordId: string) => ReactNode) | undefined;
}

export function DatasetPage(props: DatasetPageProps) {
  const { view, dataset, brief, links, offline, renderAction } = props;
  const i18n = useI18n();
  const agent = createApiAgent(view.workspace, i18n, useQuery(agentStatusQuery).data);
  const state = useReview(view, dataset);
  const conversation = useConversation(agent, state.propose);
  const { id, reply } = conversation.turns.at(-1) ?? {};
  const place = useAgentSheet(
    id === undefined || !reply || reply.phase === "thinking"
      ? null
      : { id, isOnPage: reply.phase === "answered" && isProposal(reply.response) },
  );
  const panel = <AgentPanel agent={agent} conversation={conversation} />;

  return (
    <AppShell
      title={dataset.label}
      agent={panel}
      agentSheet={state.review ? null : <AgentSheet place={place}>{panel}</AgentSheet>}
      agentPlace={place}
      onAsk={conversation.send}
    >
      {offline && (
        <div role="alert" className="px-(--gutter) pt-4 pb-1">
          <Notice tone="error" icon={CloudOff} title={i18n.t.failure.stale} />
        </div>
      )}
      <Workspace
        id={view.workspace}
        title={dataset.label}
        brief={brief}
        links={links}
        state={state}
        renderAction={renderAction}
        isTrying={conversation.isThinking}
        onAsk={conversation.send}
        onKeep={() => state.keep(() => conversation.settle("kept"))}
        onCancel={() => {
          state.cancel();
          conversation.settle("cancelled");
        }}
        onRepeat={(request) => conversation.send(request)}
      />
    </AppShell>
  );
}
