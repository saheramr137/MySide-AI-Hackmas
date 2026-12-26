import type { WorkspaceId } from "@myside/contracts";
import type { ReactNode } from "react";
import { AgentPanel } from "@/features/agent/agent-panel";
import type { AgentPort } from "@/features/agent/agent-port";
import { AgentSheet } from "@/features/agent/agent-sheet";
import { useConversation } from "@/features/agent/use-conversation";
import type { Dataset } from "@/features/renderer/dataset";
import { useReview } from "@/features/workspace/use-review";
import { Workspace } from "@/features/workspace/workspace";
import { AppShell } from "./app-shell";

interface DatasetPageProps {
  workspace: WorkspaceId;
  /** The records in their original view. */
  dataset: Dataset;
  brief?: ReactNode;
  agent: AgentPort;
}

export function DatasetPage({ workspace, dataset, brief, agent }: DatasetPageProps) {
  const { shown, isOriginal, review, propose, choose, keep, cancel, restore } = useReview(
    workspace,
    dataset,
  );
  const conversation = useConversation(agent, propose);
  const panel = <AgentPanel agent={agent} conversation={conversation} />;

  return (
    <AppShell
      title={dataset.label}
      agent={panel}
      agentSheet={review ? null : <AgentSheet>{panel}</AgentSheet>}
    >
      <Workspace
        title={dataset.label}
        brief={brief}
        shown={shown}
        isOriginal={isOriginal}
        review={review}
        sampleLabel={agent.sample?.label}
        onChoose={choose}
        onKeep={() => {
          keep();
          conversation.settle("kept");
        }}
        onCancel={() => {
          cancel();
          conversation.settle("cancelled");
        }}
        onRestore={restore}
      />
    </AppShell>
  );
}
