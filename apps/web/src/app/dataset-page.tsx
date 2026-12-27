import type { ViewResponse } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { CloudOff } from "lucide-react";
import type { ReactNode } from "react";
import { Notice } from "@/components/ui/notice";
import { AgentPanel } from "@/features/agent/agent-panel";
import { createApiAgent } from "@/features/agent/api-agent";
import { AgentSheet } from "@/features/agent/agent-sheet";
import { useConversation } from "@/features/agent/use-conversation";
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
  /** The records could not be read again, so they may be out of date. */
  offline: boolean;
  renderAction?: ((recordId: string) => ReactNode) | undefined;
}

export function DatasetPage({ view, dataset, brief, offline, renderAction }: DatasetPageProps) {
  const i18n = useI18n();
  const agent = createApiAgent(view.workspace, i18n, useQuery(agentStatusQuery).data);
  const state = useReview(view, dataset);
  const conversation = useConversation(agent, state.propose);
  const panel = <AgentPanel agent={agent} conversation={conversation} />;

  return (
    <AppShell
      title={dataset.label}
      agent={panel}
      agentSheet={state.review ? null : <AgentSheet>{panel}</AgentSheet>}
    >
      {offline && (
        <div role="alert" className="mb-6">
          <Notice tone="error" icon={CloudOff} title={i18n.t.failure.stale} />
        </div>
      )}
      <Workspace
        title={dataset.label}
        brief={brief}
        state={state}
        renderAction={renderAction}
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
