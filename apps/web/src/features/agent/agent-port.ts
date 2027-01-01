import type { PersonalPreviewResponse, SpokenInput, TranscribeResponse } from "@myside/contracts";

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
  limits?: { label: string; notice: string } | undefined;
  /** False when it is known that nothing here understands speech, so that nobody records in vain. */
  canHear?: boolean | undefined;
  preview: (query: AgentQuery, signal: AbortSignal) => Promise<PersonalPreviewResponse>;
  /** Rejects with `VoiceUnavailableError` when there is no transcription service. */
  transcribe: (
    recording: Blob,
    signal: AbortSignal,
    language: SpokenInput,
  ) => Promise<TranscribeResponse>;
}

export class VoiceUnavailableError extends Error {}
