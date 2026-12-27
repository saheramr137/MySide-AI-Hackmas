import type { Assistant } from "./assistant.js";
import { runViewAgent } from "./view-agent.js";
import type { AgentModel } from "./workflow.js";

/**
 * Connects the agent to `POST /api/agent/preview`. The agent has its own limits and retries, so nothing is
 * repeated here. Its steps are left behind: they are for development and never leave the server.
 */
export function modelAssistant(model: AgentModel): Assistant {
  return async (request, context, cancelled) => {
    const cancellable: AgentModel = async (turn) => {
      // Thrown before anything is sent, so that a retry after cancelling costs nothing.
      cancelled.throwIfAborted();
      return model({ ...turn, signal: AbortSignal.any([turn.signal, cancelled]) });
    };
    const { interpretation, proposal } = await runViewAgent(cancellable, request, context, {
      // Counts, time and the kind of outcome, without any content.
      report: (metrics) => console.info("Agent run:", JSON.stringify(metrics)),
    });
    if (interpretation.kind !== "view" || proposal?.status !== "warning") return interpretation;
    return { ...interpretation, alternative: proposal.alternative?.view };
  };
}
