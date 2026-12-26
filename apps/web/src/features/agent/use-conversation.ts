import type { PreviewResponse, Proposal } from "@myside/contracts";
import { useEffect, useRef, useState } from "react";
import type { AgentPort } from "./agent-port";

export type Outcome = "kept" | "cancelled" | "replaced";

/** One request and what became of it. */
export interface Turn {
  id: number;
  request: string;
  answersPreviewId?: string | undefined;
  reply:
    | { phase: "thinking" }
    /** The agent could not be reached. The request can be sent again. */
    | { phase: "unreachable" }
    | { phase: "answered"; response: PreviewResponse; outcome?: Outcome };
}

export const isProposal = (response: PreviewResponse): response is Proposal =>
  response.status === "success" || response.status === "warning";

/** The exchange with the agent. One request at a time; the text of a stopped one returns to the box. */
export function useConversation(
  agent: AgentPort,
  onProposal: (request: string, proposal: Proposal) => void,
) {
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<readonly Turn[]>([]);
  const nextId = useRef(1);
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  const update = (id: number, reply: Turn["reply"]) =>
    setTurns((current) => current.map((turn) => (turn.id === id ? { ...turn, reply } : turn)));

  async function ask({ id, request, answersPreviewId }: Omit<Turn, "reply">) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    try {
      const response = await agent.preview({ request, answersPreviewId }, controller.signal);
      if (controller.signal.aborted) return;
      if (isProposal(response)) settle("replaced");
      update(id, { phase: "answered", response });
      if (isProposal(response)) onProposal(request, response);
    } catch {
      if (!controller.signal.aborted) update(id, { phase: "unreachable" });
    }
  }

  function send(text: string, answersPreviewId?: string) {
    const request = text.trim();
    if (!request || isThinking) return;
    const turn = { id: nextId.current++, request, answersPreviewId };
    setDraft("");
    setTurns((current) => [...current, { ...turn, reply: { phase: "thinking" } }]);
    void ask(turn);
  }

  function retry(turn: Turn) {
    update(turn.id, { phase: "thinking" });
    void ask(turn);
  }

  function stop() {
    active.current?.abort();
    const last = turns.at(-1);
    if (last?.reply.phase !== "thinking") return;
    setTurns((current) => current.filter((turn) => turn.id !== last.id));
    setDraft(last.request);
  }

  /** Records what became of the proposal that is still open, if there is one. */
  function settle(outcome: Outcome) {
    setTurns((current) =>
      current.map((turn) =>
        turn.reply.phase === "answered" && isProposal(turn.reply.response) && !turn.reply.outcome
          ? { ...turn, reply: { ...turn.reply, outcome } }
          : turn,
      ),
    );
  }

  const isThinking = turns.at(-1)?.reply.phase === "thinking";
  return { draft, setDraft, turns, isThinking, send, retry, stop, settle };
}

export type Conversation = ReturnType<typeof useConversation>;
