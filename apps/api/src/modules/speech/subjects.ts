import type { DatasetAnswer, MeResponse, SpeechRequest } from "@myside/contracts";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import type { DatasetAnalysis } from "../dataset-api/analysis.js";
import { findConversation } from "../dataset-api/conversations.js";
import { openKept } from "../dataset-api/saved-views.js";
import { findDataset, openDataset, personFor, type FoundDataset } from "../dataset-api/store.js";
import { PlanSchema } from "../datasets/plan.js";
import { readRecordsVersion } from "../orders/orders.service.js";
import { findPreview } from "../views/previews.store.js";
import { assertWorkspaceAccess } from "../views/views.service.js";
import type { Clearance, Speech } from "./disclosure.js";
import { spokenPreview } from "./spoken-preview.js";
import { spokenSummary, type VerifiedOrder } from "./spoken-summary.js";
import type { SpokenLocale } from "./voices.js";

/*
 * What can be said about something that the server has calculated. The words are made again each time, from what this person can
 * see at that moment. A request brings IDs only, so nobody can have a text of their own read aloud.
 */

export interface SpeechSources {
  db: Database;
  tenantId: string;
  analysis?: DatasetAnalysis | undefined;
  /** Whether MySide itself wrote every order and task here, as in a demonstration. */
  hasMadeUpRecords: boolean;
}

/** Words, and what decides whether a voice may get them. Null words: there is nothing that may be said. */
export interface Utterance {
  speech: Speech | null;
  clearance: Clearance;
}

const NOTHING: Utterance = { speech: null, clearance: { records: "real", classes: {} } };

/**
 * The columns behind the numbers of a preview. They are public only for records that MySide made up, and a limit that a person has
 * confirmed is not among them: a view that it concerns stays silent.
 */
const MADE_UP_RECORDS: Clearance = {
  records: "synthetic",
  classes: {
    "tasks.id": "public",
    "orders.quantity": "public",
    "orders.completed": "public",
    "orders.pickupTime": "public",
  },
};

const notThere = () => new HttpError("NOT_FOUND", "There is nothing to read aloud");
const stale = () => new HttpError("STALE_VERSION", "This has changed since");

/** Refused like the page itself if it is not there, belongs to somebody else, or is not what the person sees any more. */
export function utteranceOf(
  { db, tenantId, analysis, hasMadeUpRecords }: SpeechSources,
  person: MeResponse,
  { subject, locale }: SpeechRequest,
): Utterance {
  if (subject.kind === "preview") {
    assertWorkspaceAccess(person);
    const { response } = findPreview(db, person.user.id, subject.previewId);
    if (response.status === "success" || response.status === "warning") {
      if (response.basedOn.recordsVersion !== readRecordsVersion(db)) throw stale();
    }
    const spoken = spokenPreview(response, locale);
    if (spoken.kind === "text_only") return NOTHING;
    const { text, discloses } = spoken;
    const speech = { text, locale, discloses };
    return {
      speech,
      clearance: hasMadeUpRecords ? MADE_UP_RECORDS : { records: "real", classes: {} },
    };
  }

  if (!analysis) throw notThere();
  const reader = personFor(tenantId, person);
  if (subject.kind === "view") {
    const opened = openKept(db, analysis, reader, subject.viewId);
    if (opened.status !== "ready") throw notThere();
    const { answer, view } = opened;
    if (answer.result.evidence.dataset.version !== subject.datasetVersion) throw stale();
    return about(findDataset(db, reader, view.datasetId), answer, locale);
  }

  const { datasetId, answers } = findConversation(db, reader, subject.conversationId);
  const answered = answers.find(({ id }) => id === subject.answerId);
  if (!answered) throw notThere();
  const found = openDataset(db, reader, datasetId);
  const { given, plan } = answered;
  if (
    given?.datasetVersion !== found.access.dataset.version ||
    given.policyVersion !== found.policyVersion
  ) {
    throw stale();
  }
  const answer = analysis.repeat(found.access, plan);
  if (!answer) throw stale();
  return about(found, { ...answer, limitations: given.limitations }, locale, orderOf(plan));
}

/** Only examples are made up. What somebody imported is real, whatever they said about its columns. */
function about(
  { summary, policy }: Pick<FoundDataset, "summary" | "policy">,
  answer: DatasetAnswer,
  locale: SpokenLocale,
  order?: VerifiedOrder,
): Utterance {
  const { text, discloses } = spokenSummary(answer, { locale, ...(order && { order }) });
  return {
    speech: { text, locale, discloses },
    clearance: {
      records: summary.source === "example" ? "synthetic" : "real",
      classes: policy.fieldClasses ?? {},
    },
  };
}

/** How the engine ordered the groups. Without it, a shortened result is never called the highest or the lowest. */
function orderOf(plan: unknown): VerifiedOrder | undefined {
  const { data } = PlanSchema.safeParse(plan);
  const [first] = data?.kind === "summary" ? data.sort : [];
  if (!first || !("measure" in first)) return undefined;
  const { measure, direction, of } = first;
  return { measure, direction, ...(of && { of }) };
}
