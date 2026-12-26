import type { Proposal } from "@/features/workspace/record-view";

export type AgentReply =
  | { kind: "proposal"; proposal: Proposal }
  /** The agent needs something else from the person, in its own words. */
  | { kind: "message"; text: string };

/**
 * Everything the interface needs from an agent. It is internal to the web app and is not a proposal
 * for the shared contracts. Once the preview and transcription endpoints exist, an implementation
 * that calls them replaces `sample/`, and nothing else in the interface changes.
 */
export interface AgentPort {
  /** Shown under the request box. */
  examples: string[];
  notice?: string;
  propose: (request: string, signal: AbortSignal) => Promise<AgentReply>;
  /** Rejects with `VoiceUnavailableError` when there is no transcription service. */
  transcribe: (recording: Blob, signal: AbortSignal) => Promise<string>;
}

export class VoiceUnavailableError extends Error {}
