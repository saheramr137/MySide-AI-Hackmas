import {
  PersonalPreviewResponseSchema,
  TranscribeResponseSchema,
  type AgentStatus,
  type WorkspaceId,
} from "@myside/contracts";
import type { I18n } from "@/i18n/i18n";
import { apiPost, apiRequest, hasCode } from "@/lib/api-client";
import { VoiceUnavailableError, type AgentPort } from "./agent-port";

/** The agent behind the API. */
export function createApiAgent(
  workspace: WorkspaceId,
  { t, locale }: Pick<I18n, "t" | "locale">,
  /** Undefined until it is known, and then nothing is said about it. */
  status: AgentStatus | undefined,
): AgentPort {
  return {
    examples: t.agent.requests[workspace],
    limits: status?.model === false ? t.agent.limits : undefined,
    canHear: status?.speech,
    preview: ({ request, answersPreviewId }, signal) =>
      apiPost(
        "/api/agent/preview",
        { workspace, request, locale, answersPreviewId },
        PersonalPreviewResponseSchema,
        signal,
      ),
    transcribe,
  };
}

/** What was said in a recording. */
export const transcribe: AgentPort["transcribe"] = async (recording, signal, language) => {
  try {
    return await apiRequest(
      `/api/agent/transcribe?language=${language}`,
      TranscribeResponseSchema,
      {
        method: "POST",
        headers: { "content-type": recording.type },
        body: recording,
        signal,
      },
    );
  } catch (error) {
    // The endpoint does not exist on a server without a speech service.
    if (hasCode(error, "NOT_FOUND")) throw new VoiceUnavailableError();
    throw error;
  }
};
