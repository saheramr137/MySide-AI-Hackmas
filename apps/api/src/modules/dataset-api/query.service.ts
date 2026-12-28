import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import type { AnalysisContext, DatasetAnalysis, DatasetPerson } from "./analysis.js";
import type { DatasetQueryRequest, DatasetQueryResponse } from "@myside/contracts";
import {
  findConversation,
  newConversation,
  openChoice,
  saveConversation,
  type Conversation,
} from "./conversations.js";
import { openDataset } from "./store.js";

/** The day of the people who use it. The server is elsewhere, and a browser could say anything. */
const TIME_ZONE = "Africa/Cairo";

export const dayIn = (timeZone: string, now: Date): string => {
  const parts = new Intl.DateTimeFormat("en-u-ca-gregory-nu-latn", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((one) => one.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
};

/**
 * Answers a question about a dataset. Access, version and conversation are looked up again every time; the request
 * holds only words and IDs. A failure of the provider leaves the conversation as it was.
 */
export async function answerQuery(
  db: Database,
  analysis: DatasetAnalysis,
  person: DatasetPerson,
  request: DatasetQueryRequest,
  cancelled: AbortSignal,
  /** Called when everything has been checked, before the provider is asked. */
  count: () => void,
): Promise<DatasetQueryResponse> {
  const isChoice = "choiceId" in request;
  const found = request.conversationId
    ? findConversation(db, person, request.conversationId)
    : newConversation(isChoice ? "" : request.datasetId);
  if (!isChoice && found.datasetId !== request.datasetId) {
    throw new HttpError("NOT_FOUND", "There is no such conversation");
  }
  const { access, policyVersion } = openDataset(db, person, found.datasetId);
  const versions = { datasetVersion: access.dataset.version, policyVersion };

  let conversation: Conversation;
  let text: string;
  if (isChoice) {
    const { open } = found;
    const choice = open?.choices.find(({ id }) => id === request.choiceId);
    if (
      !open ||
      !choice ||
      open.questionId !== request.questionId ||
      open.datasetVersion !== versions.datasetVersion ||
      open.policyVersion !== versions.policyVersion
    ) {
      throw new HttpError("STALE_VERSION", "This question is no longer open");
    }
    const { field, said } = open;
    text = open.request;
    conversation = {
      ...found,
      chosen: [...found.chosen, { field, said, value: choice.value }],
      open: null,
    };
  } else {
    // A new request, so that an earlier question has been given up.
    conversation = { ...found, open: null };
    text = request.text;
  }
  count();
  // Stored before anything is sent: a choice that is used twice at the same time finds a later revision.
  if (isChoice) conversation = saveConversation(db, person, conversation);

  const context: AnalysisContext = {
    access,
    today: dayIn(TIME_ZONE, new Date()),
    timeZone: TIME_ZONE,
    earlier: conversation.turns,
    previousPlan: conversation.previousPlan,
    chosen: conversation.chosen,
  };
  let analysed;
  try {
    analysed = await analysis.ask(text, context, cancelled);
  } catch (error) {
    // The person can pick again when the provider is back.
    if (isChoice) {
      saveConversation(db, person, { ...conversation, chosen: found.chosen, open: found.open });
    }
    throw error;
  }
  if (!analysed) throw new HttpError("NOT_FOUND", "There is no such dataset");

  // Access could have ended while the model was working.
  const now = openDataset(db, person, found.datasetId);
  if (now.policyVersion !== policyVersion) {
    throw new HttpError("STALE_VERSION", "The access to this dataset has changed");
  }

  const { id: conversationId } = conversation;
  const said = { from: "person" as const, text };
  if ("answer" in analysed) {
    const { answer, plan } = analysed;
    const turns = [...conversation.turns, said];
    saveConversation(db, person, { ...conversation, turns, previousPlan: plan });
    return { ...answer, conversationId };
  }
  switch (analysed.kind) {
    case "question": {
      const { question, choices } = analysed;
      const turns = [...conversation.turns, said, { from: "you" as const, text: question }];
      saveConversation(db, person, { ...conversation, turns });
      return { conversationId, kind: "question", question, choices: [...choices] };
    }
    case "value_question": {
      const { field, choices } = analysed;
      const open = openChoice({ request: text, field, said: analysed.said, choices }, versions);
      saveConversation(db, person, { ...conversation, open });
      return {
        conversationId,
        kind: "value_question",
        questionId: open.questionId,
        field,
        said: analysed.said,
        choices: open.choices.map(({ id, value }) => ({ id, label: value })),
      };
    }
    case "declined":
      saveConversation(db, person, conversation);
      return { conversationId, kind: "declined", reason: analysed.reason };
  }
}
