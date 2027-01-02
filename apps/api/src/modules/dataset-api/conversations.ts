import { randomBytes, randomUUID } from "node:crypto";
import type { DatasetAnswer, DatasetQueryResponse, FocusContent } from "@myside/contracts";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import type { Answered, ChosenValue, DatasetPerson, Heard, Telling } from "./analysis.js";

/*
 * What was said about a dataset. The browser has only the ID. Nothing here gives access: that is decided again
 * for every request.
 */

const KEEP_MS = 24 * 60 * 60 * 1000;
const MAX_TURNS = 6;
const MAX_ANSWERS = 20;

/** The question about a value that is open, bound to what the person could see when it was asked. */
export interface OpenChoice {
  questionId: string;
  request: string;
  field: string;
  said: string;
  choices: { id: string; value: string }[];
  datasetVersion: number;
  policyVersion: number;
}

/** An answer that the person has seen and can still keep. Its plan never leaves the server. */
export interface GivenAnswer {
  id: string;
  plan: unknown;
  canKeep: boolean;
  /**
   * What it was calculated from, and what it was said with. Only then can it be said again: the same plan could give something
   * else than what is on the page. Missing in what was stored before answers could be read aloud.
   */
  given?: {
    datasetVersion: number;
    policyVersion: number;
    limitations: DatasetAnswer["limitations"];
  };
  /** The questions that it offers. Missing in what was stored before there were any. */
  followUps?: { id: string; plan: unknown }[];
}

/** What the conversation has suggested to remember or to forget. Nothing of it holds before the person says yes. */
export interface OpenProposal {
  proposalId: string;
  action: "remember" | "forget";
  /** `id` is that of what is remembered, where it is to be forgotten. */
  items: { id: string; content: FocusContent; plan?: unknown }[];
  said: string;
  /** Who understood it. Missing in what was stored before anybody else could. */
  by?: "rules" | "model" | "form";
  /** Of the data that it was made with. With another one it has to be suggested again. */
  datasetVersion?: number;
}

export interface ConversationState {
  turns: {
    from: "person" | "you";
    text: string;
    /** Values in a question that the person may see, and the model not. */
    hidden?: readonly string[] | undefined;
    /** Set if it was spoken. */
    heard?: Heard | undefined;
  }[];
  previousPlan: unknown;
  /**
   * What was spoken of since that answer, as a plan: the amount and the days of a target or of the page. It is no answer and cannot be kept, but the next
   * question goes on from it. Missing if the last thing was an answer.
   */
  scope?: unknown;
  /** The last question had no answer, so that nobody can mean it with "that amount". Nor do they mean the answer before it. */
  isLost?: boolean | undefined;
  /** The last ones. */
  answers: GivenAnswer[];
  chosen: ChosenValue[];
  open: OpenChoice | null;
  /** Missing in what was stored before there were any. */
  proposal?: OpenProposal | null | undefined;
  /** Of the last question in the person's own words. */
  language?: "en" | "ar" | undefined;
}

export interface Conversation extends ConversationState {
  id: string;
  datasetId: string;
  /** Null until it is stored. */
  revision: number | null;
}

export const newConversation = (datasetId: string): Conversation => ({
  id: randomBytes(24).toString("base64url"),
  datasetId,
  revision: null,
  turns: [],
  previousPlan: null,
  answers: [],
  chosen: [],
  open: null,
});

/** Another person's conversation and an expired one are reported like one that never existed. */
export function findConversation(db: Database, person: DatasetPerson, id: string): Conversation {
  const row = db
    .prepare(
      `SELECT dataset_id AS datasetId, revision, state FROM dataset_conversations
       WHERE id = ? AND tenant_id = ? AND user_id = ? AND expires_at > ?`,
    )
    .get(id, person.tenantId, person.userId, Date.now()) as
    { datasetId: string; revision: number; state: string } | undefined;
  if (!row) throw new HttpError("NOT_FOUND", "There is no such conversation");
  return {
    id,
    datasetId: row.datasetId,
    revision: row.revision,
    ...(JSON.parse(row.state) as ConversationState),
  };
}

const stale = () => new HttpError("STALE_VERSION", "The conversation has gone on since");

/** Stores the next state, unless another request was faster. Returns it with its new revision. */
export function saveConversation(
  db: Database,
  person: DatasetPerson,
  conversation: Conversation,
): Conversation {
  const {
    id,
    datasetId,
    revision,
    turns,
    previousPlan,
    scope,
    isLost,
    answers,
    chosen,
    open,
    proposal,
    language,
  } = conversation;
  const kept = {
    turns: turns.slice(-MAX_TURNS),
    previousPlan,
    ...(scope !== undefined && { scope }),
    ...(isLost && { isLost }),
    answers: answers.slice(-MAX_ANSWERS),
    chosen,
    open,
    ...(proposal && { proposal }),
    language,
  };
  const state = JSON.stringify(kept);
  const expiresAt = Date.now() + KEEP_MS;
  if (revision === null) {
    db.prepare("DELETE FROM dataset_conversations WHERE expires_at <= ?").run(Date.now());
    db.prepare("INSERT INTO dataset_conversations VALUES (?, ?, ?, ?, 1, ?, ?)").run(
      id,
      person.tenantId,
      person.userId,
      datasetId,
      state,
      expiresAt,
    );
    return { ...conversation, ...kept, revision: 1 };
  }
  const { changes } = db
    .prepare(
      `UPDATE dataset_conversations SET state = ?, expires_at = ?, revision = revision + 1
       WHERE id = ? AND tenant_id = ? AND user_id = ? AND revision = ?`,
    )
    .run(state, expiresAt, id, person.tenantId, person.userId, revision);
  if (changes === 0) throw stale();
  return { ...conversation, ...kept, revision: revision + 1 };
}

/** Remembers an answer. Follow-up questions build on its plan. */
export function saveAnswer(
  db: Database,
  person: DatasetPerson,
  conversation: Conversation,
  { answer, plan, displays }: Answered,
  { told, followUps }: Telling,
  policyVersion: number,
): Extract<DatasetQueryResponse, { kind: "answer" }> {
  const answerId = randomUUID();
  const canKeep = !answer.limitations.includes("read_as_you_said");
  const { limitations, result } = answer;
  const given = { datasetVersion: result.evidence.dataset.version, policyVersion, limitations };
  const next = followUps.map((one) => ({ ...one, id: randomUUID() }));
  const kept = next.map(({ id, plan: nextPlan }) => ({ id, plan: nextPlan }));
  saveConversation(db, person, {
    ...conversation,
    previousPlan: plan,
    scope: undefined,
    isLost: false,
    answers: [...conversation.answers, { id: answerId, plan, canKeep, given, followUps: kept }],
  });
  const { id: conversationId, language } = conversation;
  return {
    ...answer,
    ...{ conversationId, answerId, displays: [...displays], told },
    ...(language && { language }),
    followUps: next.map(({ id, text }) => ({ id, text })),
  };
}

export const openChoice = (
  asked: { request: string; field: string; said: string; choices: readonly string[] },
  versions: { datasetVersion: number; policyVersion: number },
): OpenChoice => ({
  ...asked,
  ...versions,
  questionId: randomUUID(),
  choices: asked.choices.map((value) => ({ id: randomUUID(), value })),
});
