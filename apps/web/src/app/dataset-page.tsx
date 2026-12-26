import { AgentPanel } from "@/features/agent/agent-panel";
import type { AgentPort } from "@/features/agent/agent-port";
import { AgentSheet } from "@/features/agent/agent-sheet";
import { useAgentRequest } from "@/features/agent/use-agent-request";
import type { Dataset } from "@/features/renderer/dataset";
import { useProposal } from "@/features/workspace/use-proposal";
import { Workspace } from "@/features/workspace/workspace";
import { AppShell } from "./app-shell";

interface DatasetPageProps {
  dataset: Dataset;
  agent: AgentPort;
}

export function DatasetPage({ dataset, agent }: DatasetPageProps) {
  const { shown, kept, isOriginal, review, propose, choose, keep, cancel, restore } =
    useProposal(dataset);
  const request = useAgentRequest(agent, propose);

  const panel = (
    <AgentPanel
      agent={agent}
      request={request}
      reviewing={review ? review.proposal.request : null}
    />
  );

  return (
    <AppShell
      title={dataset.label}
      agent={panel}
      agentSheet={review ? null : <AgentSheet>{panel}</AgentSheet>}
    >
      <Workspace
        title={dataset.label}
        shown={shown}
        kept={kept}
        isOriginal={isOriginal}
        review={review}
        onChoose={choose}
        onKeep={keep}
        onCancel={cancel}
        onRestore={restore}
      />
    </AppShell>
  );
}
