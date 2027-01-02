import { isDeepStrictEqual } from "node:util";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import type { AnalysisContext, DatasetAnalysis, DatasetPerson, Suggestion } from "./analysis.js";
import type {
  AnswerText,
  DatasetQueryRequest,
  DatasetQueryResponse,
  FocusContent,
} from "@myside/contracts";
import type { Statement } from "../focus/statement.js";
import {
  findConversation,
  newConversation,
  openChoice,
  saveAnswer,
  saveConversation,
  type Conversation,
} from "./conversations.js";
import type { Overviews } from "./overviews.js";
import { accessTo, findDataset, openDataset, type FoundDataset } from "./store.js";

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

type SuggestionRequest = Extract<DatasetQueryRequest, { suggestionId: string }>;
export type ViewRequest = Extract<DatasetQueryRequest, { viewId: string }>;
type FollowUpRequest = Extract<DatasetQueryRequest, { followUpId: string }>;
type Question = Exclude<DatasetQueryRequest, SuggestionRequest | ViewRequest | FollowUpRequest>;

export const isSuggestion = (request: DatasetQueryRequest): request is SuggestionRequest =>
  "suggestionId" in request;
export const isKeptView = (request: DatasetQueryRequest): request is ViewRequest =>
  "viewId" in request;
export const isFollowUp = (request: DatasetQueryRequest): request is FollowUpRequest =>
  "followUpId" in request;
export const today = () => dayIn(TIME_ZONE, new Date());

/** The conversation that a question about this dataset goes on, or a new one. */
export function conversationFor(
  db: Database,
  person: DatasetPerson,
  datasetId: string,
  id?: string,
) {
  const found = id ? findConversation(db, person, id) : newConversation(datasetId);
  if (found.datasetId !== datasetId) {
    throw new HttpError("NOT_FOUND", "There is no such conversation");
  }
  return found;
}

/**
 * Runs a suggestion. The server finds its plan again by its ID, so no words reach a model and no question is counted. The words are
 * not added to the conversation either, because the names in them were written by others.
 */
export function answerSuggestion(
  db: Database,
  overviews: Overviews,
  /** What is offered to this person alone. */
  own: (found: FoundDataset) => readonly Suggestion[],
  analysis: DatasetAnalysis,
  person: DatasetPerson,
  { datasetId, suggestionId, conversationId }: SuggestionRequest,
  personal?: readonly FocusContent[],
): DatasetQueryResponse {
  const found = findDataset(db, person, datasetId);
  const conversation = conversationFor(db, person, datasetId, conversationId);
  const { questions = [], overview = null } = overviews.of(found) ?? {};
  const isMeant = ({ id }: Suggestion) => id === suggestionId;
  const suggestion = questions.find(isMeant) ?? overview?.find(isMeant) ?? own(found).find(isMeant);
  if (!suggestion) throw new HttpError("STALE_VERSION", "This suggestion is not offered any more");
  return saveAnswer(
    db,
    person,
    withoutOpen(conversation),
    suggestion,
    analysis.tell(accessTo(db, found), suggestion, today(), personal),
    found.policyVersion,
  );
}

/** A question that was open is given up. A word that comes later is no answer to it. */
export function withoutOpen(conversation: Conversation): Conversation {
  const { turns } = conversation;
  const answered = turns.at(-1)?.from === "you" ? turns.slice(0, -1) : turns;
  return { ...conversation, turns: answered, open: null, proposal: null };
}

/**
 * Runs a question that an answer has offered, from the server's own copy of its plan. As with a suggestion, no words reach a model,
 * and none are added to the conversation. Access is decided again.
 */
export function answerFollowUp(
  db: Database,
  analysis: DatasetAnalysis,
  person: DatasetPerson,
  { conversationId, answerId, followUpId }: FollowUpRequest,
  /** Called before the table is read. */
  count: () => void,
  personalOf?: (datasetId: string) => readonly FocusContent[],
): DatasetQueryResponse {
  const conversation = findConversation(db, person, conversationId);
  const { followUps = [] } = conversation.answers.find(({ id }) => id === answerId) ?? {};
  const followUp = followUps.find(({ id }) => id === followUpId);
  if (!followUp) throw new HttpError("NOT_FOUND", "There is no such question");
  count();
  const { access, policyVersion } = openDataset(db, person, conversation.datasetId);
  const answered = analysis.follow(access, followUp.plan);
  if (!answered) throw new HttpError("STALE_VERSION", "This question has no answer any more");
  const personal = personalOf?.(conversation.datasetId);
  const telling = analysis.tell(access, answered, today(), personal);
  return saveAnswer(db, person, withoutOpen(conversation), answered, telling, policyVersion);
}

/** After what was asked first, and before what is only said for completeness. */
function withBeside(told: AnswerText, beside: AnswerText): AnswerText {
  const place = told.findLastIndex(({ kind }) => kind === "answer") + 1;
  return [...told.slice(0, place), ...beside, ...told.slice(place)];
}

/**
 * Answers a question about a dataset. Access, version and conversation are looked up again every time; the request
 * holds only words and IDs. A failure of the provider leaves the conversation as it was.
 */
export async function answerQuery(
  db: Database,
  { ask, tell }: Pick<DatasetAnalysis, "tell"> & Required<Pick<DatasetAnalysis, "ask">>,
  person: DatasetPerson,
  /** The same person after the provider has answered. */
  personNow: () => Promise<DatasetPerson>,
  request: Question,
  cancelled: AbortSignal,
  /** Called when everything has been checked, before the provider is asked. */
  count: () => void,
  /** What the person has confirmed about themselves, and what becomes of a statement that the model has understood as one. */
  focus: {
    contents: (datasetId: string) => readonly FocusContent[];
    state: (conversation: Conversation, text: string, statement: Statement) => DatasetQueryResponse;
    /** How a result is beside the target or the limit that they have set. */
    beside: (datasetId: string, plan: unknown) => AnswerText;
  },
): Promise<DatasetQueryResponse> {
  const isChoice = "choiceId" in request;
  const found = isChoice
    ? findConversation(db, person, request.conversationId)
    : conversationFor(db, person, request.datasetId, request.conversationId);
  const { access, policyVersion, grant } = openDataset(db, person, found.datasetId);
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
    conversation = { ...found, open: null, proposal: null };
    text = request.text;
  }
  const heard = isChoice ? undefined : request.heard;
  count();
  // Stored before anything is sent: a choice that is used twice at the same time finds a later revision.
  if (isChoice) conversation = saveConversation(db, person, conversation);

  const context: AnalysisContext = {
    access,
    today: today(),
    timeZone: TIME_ZONE,
    heard,
    earlier: conversation.turns,
    previousPlan: conversation.scope ?? conversation.previousPlan,
    chosen: conversation.chosen,
    isLost: conversation.isLost,
    personal: focus.contents(found.datasetId),
  };
  let analysed;
  try {
    analysed = await ask(text, context, cancelled);
  } catch (error) {
    // The person can pick again when the provider is back.
    if (isChoice) {
      saveConversation(db, person, { ...conversation, chosen: found.chosen, open: found.open });
    }
    throw error;
  }
  if (!analysed) throw new HttpError("NOT_FOUND", "There is no such dataset");

  // The session, the role or the access of that role could have changed while the model was working. An answer for somebody who
  // could see other fields or records is not theirs any more. Nothing is waited for after this.
  const now = openDataset(db, await personNow(), found.datasetId);
  const seesTheSame =
    isDeepStrictEqual(now.grant.fields, grant.fields) &&
    isDeepStrictEqual(now.grant.rows, grant.rows);
  if (now.policyVersion !== policyVersion || !seesTheSame) {
    throw new HttpError("STALE_VERSION", "The access to this dataset has changed");
  }

  const { language } = analysed;
  conversation = { ...conversation, language };
  const { id: conversationId } = conversation;
  const spoken = { conversationId, ...(language && { language }) };
  const said = { from: "person" as const, text, ...(heard && { heard }) };
  if ("answer" in analysed) {
    const turns = [...conversation.turns, said];
    const telling = analysed.telling ?? tell(access, analysed, context.today, context.personal);
    const beside = analysed.asksForTarget ? focus.beside(found.datasetId, analysed.plan) : [];
    const told = withBeside(telling.told, beside);
    return saveAnswer(
      db,
      person,
      { ...conversation, turns },
      analysed,
      { ...telling, told },
      policyVersion,
    );
  }
  switch (analysed.kind) {
    case "statement":
      return {
        ...focus.state(conversation, text, analysed.statement),
        ...(language && { language }),
      };
    case "question": {
      const { question, choices, hidden } = analysed;
      const asked = { from: "you" as const, text: question, ...(hidden && { hidden }) };
      const turns = [...conversation.turns, said, asked];
      saveConversation(db, person, { ...conversation, turns });
      return { ...spoken, kind: "question", question, choices: [...choices] };
    }
    case "value_question": {
      const { field, choices } = analysed;
      const open = openChoice({ request: text, field, said: analysed.said, choices }, versions);
      saveConversation(db, person, { ...conversation, open });
      return {
        ...spoken,
        kind: "value_question",
        questionId: open.questionId,
        field,
        said: analysed.said,
        choices: open.choices.map(({ id, value }) => ({ id, label: value })),
      };
    }
    case "declined":
      saveConversation(db, person, { ...conversation, isLost: true });
      return { ...spoken, kind: "declined", reason: analysed.reason };
  }
}
