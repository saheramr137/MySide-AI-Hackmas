import type { PreviewResponse } from "@myside/contracts";

export interface AgentQuery {
  request: string;
  /** The question being answered, when the request answers one. */
  answersPreviewId?: string | undefined;
}

/**
 * Everything the interface needs from an agent. `api-agent.ts` implements it with the real service.
 */
export interface AgentPort {
  /** Requests a person can start from. */
  examples: string[];
  /** What the agent cannot do yet. The label stays in sight during the whole conversation. */
  limits?: { label: string; notice: string };
  preview: (query: AgentQuery, signal: AbortSignal) => Promise<PreviewResponse>;
  /** Rejects with `VoiceUnavailableError` when there is no transcription service. */
  transcribe: (recording: Blob, signal: AbortSignal) => Promise<string>;
}

export class VoiceUnavailableError extends Error {}
