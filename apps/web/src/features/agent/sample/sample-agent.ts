import { PreviewResponseSchema, type PreviewResponse, type WorkspaceId } from "@myside/contracts";
import {
  biggestOrdersPreview,
  failureResponse,
  fullTraysPreview,
  traysOfFivePreview,
  urgentTasksPreview,
} from "@myside/contracts/fixtures";
import type { I18n } from "@/i18n/i18n";
import { VoiceUnavailableError, type AgentPort } from "../agent-port";

/**
 * SAMPLE ONLY. Stands in for the real agent until it exists. It recognizes a few fixed requests and
 * answers with the example payloads from the shared contracts. It interprets, allocates and simulates
 * nothing. Delete this folder when a real AgentPort is connected.
 */
export function createSampleAgent(workspace: WorkspaceId, { t }: Pick<I18n, "t">): AgentPort {
  const { requests, question, label, notice } = t.sample;

  const answers: [request: string, response: PreviewResponse][] =
    workspace === "tasks"
      ? [[requests.urgentTasks, urgentTasksPreview]]
      : [
          [requests.fullTrays, fullTraysPreview],
          [requests.traysOfFive, traysOfFivePreview],
          [
            requests.focus,
            {
              status: "question",
              previewId: "preview-question",
              question,
              choices: [requests.biggestOrders, requests.fullTrays],
            },
          ],
          [requests.biggestOrders, biggestOrdersPreview],
        ];

  return {
    examples: answers.map(([request]) => request),
    sample: { label, notice },
    preview: ({ request }) => {
      const match = answers.find(([known]) => normalize(known) === normalize(request));
      // Parsed as a real response would be, so a sample can never show what the contract forbids.
      return Promise.resolve(PreviewResponseSchema.parse(match?.[1] ?? failureResponse));
    },
    transcribe: () => Promise.reject(new VoiceUnavailableError()),
  };
}

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\s.!؟?،,]+/g, " ")
    .trim();
