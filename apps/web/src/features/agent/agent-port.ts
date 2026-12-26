import type { PreviewResponse } from "@myside/contracts";

export interface AgentQuery {
  request: string;
  /** The question being answered, when the request answers one. */
  answersPreviewId?: string | undefined;
}

/**
 * Everything the interface needs from an agent. `sample/` implements it today. Once the preview and
 * transcription endpoints exist, an implementation that calls them through `apiRequest` replaces it,
 * and nothing else in the interface changes.
 */
export interface AgentPort {
  /** Requests a person can start from. */
  examples: string[];
  /** Present while answers are samples. The interface labels every answer with it. */
  sample?: { label: string; notice: string };
  preview: (query: AgentQuery, signal: AbortSignal) => Promise<PreviewResponse>;
  /** Rejects with `VoiceUnavailableError` when there is no transcription service. */
  transcribe: (recording: Blob, signal: AbortSignal) => Promise<string>;
}

export class VoiceUnavailableError extends Error {}
