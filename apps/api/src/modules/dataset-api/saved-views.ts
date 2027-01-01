import { randomUUID } from "node:crypto";
import {
  OpenedViewSchema,
  SavedViewSummarySchema,
  type ChangeViewRequest,
  type DatasetQueryResponse,
  type KeepViewRequest,
  type OpenedView,
  type PreferredDisplay,
  type SavedViewSummary,
} from "@myside/contracts";
import { performOnce } from "../../infrastructure/actions.js";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import type { DatasetAnalysis, DatasetPerson } from "./analysis.js";
import { findConversation, newConversation, saveAnswer } from "./conversations.js";
import { today, type ViewRequest } from "./query.service.js";
import { listDatasets, openDataset } from "./store.js";

/*
 * Views that a person has kept: a checked plan, a title and a preferred display. No result is stored, so opening one
 * calculates it again, with the access and the records of that moment. Every query names the tenant and the person.
 */

const MOST_PER_PERSON = 50;

interface ViewRow {
  id: string;
  datasetId: string;
  version: number;
  title: string;
  display: PreferredDisplay;
  view: string;
}

const SELECT = `SELECT id, dataset_id AS datasetId, version, title, display, view FROM saved_views
  WHERE tenant_id = ? AND user_id = ?`;

const notFound = () => new HttpError("NOT_FOUND", "There is no such view");

function summaries(db: Database, person: DatasetPerson, rows: ViewRow[]): SavedViewSummary[] {
  const titles = new Map(listDatasets(db, person).map(({ id, title }) => [id, title]));
  return rows.map(({ id, datasetId, version, title, display }) => ({
    id,
    version,
    datasetId,
    // Without access it has no title, and nothing says whether the dataset still exists.
    datasetTitle: titles.get(datasetId) ?? null,
    title,
    display,
  }));
}

export const listViews = (db: Database, person: DatasetPerson): SavedViewSummary[] =>
  summaries(
    db,
    person,
    db
      .prepare(`${SELECT} ORDER BY created_at DESC, id`)
      .all(person.tenantId, person.userId) as unknown as ViewRow[],
  );

function findView(db: Database, person: DatasetPerson, id: string) {
  const row = db.prepare(`${SELECT} AND id = ?`).get(person.tenantId, person.userId, id) as
    ViewRow | undefined;
  const [summary] = row ? summaries(db, person, [row]) : [];
  if (!row || !summary) throw notFound();
  return { row, summary };
}

/** The plan comes from the server's own copy of the conversation, and is checked and run again before it is stored. */
export function keepAnswer(
  db: Database,
  analysis: DatasetAnalysis,
  person: DatasetPerson,
  request: KeepViewRequest,
): SavedViewSummary {
  const kept = performOnce(db, person.userId, request, SavedViewSummarySchema, () => {
    const { datasetId, answers } = findConversation(db, person, request.conversationId);
    const answer = answers.find(({ id }) => id === request.answerId);
    if (!answer) throw new HttpError("NOT_FOUND", "There is no such answer");
    const { access } = openDataset(db, person, datasetId);
    const { title, display } = request;
    // How a column was read for one answer only is unknown to whoever opens the view later.
    const view = answer.canKeep ? analysis.keep(access, answer.plan, { title, display }) : null;
    if (!view) throw new HttpError("BAD_REQUEST", "This answer cannot be kept");
    const { count } = db
      .prepare("SELECT count(*) AS count FROM saved_views WHERE tenant_id = ? AND user_id = ?")
      .get(person.tenantId, person.userId) as { count: number };
    if (count >= MOST_PER_PERSON) throw new HttpError("BAD_REQUEST", "There are too many views");
    const id = randomUUID();
    db.prepare("INSERT INTO saved_views VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)").run(
      id,
      person.tenantId,
      person.userId,
      datasetId,
      title,
      display,
      JSON.stringify(view),
      Date.now(),
    );
    return findView(db, person, id).summary;
  });
  // An earlier answer has the title of data that this person may have lost since.
  const canOpen = listDatasets(db, person).some(({ id }) => id === kept.datasetId);
  return canOpen ? kept : { ...kept, datasetTitle: null };
}

/** What the analysis reads. The title and the display can have been changed since; neither takes part in the calculation. */
const storedOf = ({ view }: ViewRow, { title, display }: SavedViewSummary) => ({
  ...(JSON.parse(view) as object),
  presentation: { title, display },
});

export function openKept(
  db: Database,
  analysis: DatasetAnalysis,
  person: DatasetPerson,
  id: string,
): OpenedView {
  const { row, summary: view } = findView(db, person, id);
  if (view.datasetTitle === null) return { status: "not_available", view };
  const { access } = openDataset(db, person, view.datasetId);
  return OpenedViewSchema.parse({ ...analysis.open(access, storedOf(row, view)), view });
}

/**
 * Goes on from a kept view. Its answer of now begins a new conversation, whose next question can build on the plan. Nothing is sent
 * to a model for this, and the title is no part of the conversation.
 */
export function continueView(
  db: Database,
  analysis: DatasetAnalysis,
  person: DatasetPerson,
  { datasetId, viewId }: ViewRequest,
): DatasetQueryResponse {
  const { row, summary: view } = findView(db, person, viewId);
  if (view.datasetTitle === null || view.datasetId !== datasetId) throw notFound();
  const { access, policyVersion } = openDataset(db, person, datasetId);
  const answered = analysis.resume(access, storedOf(row, view));
  if (!answered) throw new HttpError("STALE_VERSION", "This view gives no answer now");
  const telling = analysis.tell(access, answered, today());
  return saveAnswer(db, person, newConversation(datasetId), answered, telling, policyVersion);
}

export function changeView(
  db: Database,
  person: DatasetPerson,
  id: string,
  { version, title, display }: ChangeViewRequest,
): SavedViewSummary {
  const { changes } = db
    .prepare(
      `UPDATE saved_views SET title = ?, display = ?, version = version + 1
       WHERE tenant_id = ? AND user_id = ? AND id = ? AND version = ?`,
    )
    .run(title, display, person.tenantId, person.userId, id, version);
  const { summary } = findView(db, person, id);
  if (changes === 0) throw new HttpError("STALE_VERSION", "The view has changed since");
  return summary;
}

export function removeView(db: Database, person: DatasetPerson, id: string): void {
  const { changes } = db
    .prepare("DELETE FROM saved_views WHERE tenant_id = ? AND user_id = ? AND id = ?")
    .run(person.tenantId, person.userId, id);
  if (changes === 0) throw notFound();
}
