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
    const { interpretation, proposal, memory, asked, temporary } = await runViewAgent(
      cancellable,
      request,
      context,
      {
        // Counts, time and the kind of outcome, without any content.
        report: (metrics) => console.info("Agent run:", JSON.stringify(metrics)),
      },
    );
    if (interpretation.kind === "memory") {
      if (!memory) throw new Error("The agent answered about memory without an answer");
      return { kind: "memory", memory };
    }
    if (interpretation.kind !== "view") return interpretation;
    const alternative = proposal?.status === "warning" ? proposal.alternative?.view : undefined;
    return { ...interpretation, alternative, memory, asked, temporary };
  };
}
