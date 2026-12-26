import { useEffect, useRef, useState } from "react";
import type { Proposal } from "@/features/workspace/record-view";
import type { AgentPort } from "./agent-port";

export type RequestStatus =
  | { phase: "idle" }
  | { phase: "thinking" }
  | { phase: "message"; text: string }
  | { phase: "failed" };

/** One request at a time. The text stays in the box until it leads to a proposal. */
export function useAgentRequest(agent: AgentPort, onProposal: (proposal: Proposal) => void) {
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<RequestStatus>({ phase: "idle" });
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  async function send(text: string) {
    const request = text.trim();
    if (!request) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setDraft(request);
    setStatus({ phase: "thinking" });
    try {
      const reply = await agent.propose(request, controller.signal);
      if (controller.signal.aborted) return;
      if (reply.kind === "message") {
        setStatus({ phase: "message", text: reply.text });
        return;
      }
      setDraft("");
      setStatus({ phase: "idle" });
      onProposal(reply.proposal);
    } catch {
      if (!controller.signal.aborted) setStatus({ phase: "failed" });
    }
  }

  function stop() {
    active.current?.abort();
    setStatus({ phase: "idle" });
  }

  return { draft, setDraft, status, send: (text: string) => void send(text), stop };
}

export type AgentRequest = ReturnType<typeof useAgentRequest>;
