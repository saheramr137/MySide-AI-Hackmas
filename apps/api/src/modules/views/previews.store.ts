import {
  PreviewResponseSchema,
  type PreviewResponse,
  type Proposal,
  type WorkspaceId,
} from "@myside/contracts";
import { AskedSchema } from "../memory/learning.js";
import type { Decision } from "../memory/feedback.js";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";

const KEEP_MS = 60 * 60 * 1000;

interface PreviewRow {
  workspace: WorkspaceId;
  response: string;
  createdAt: number;
  asked: string | null;
}

export function savePreview(
  db: Database,
  userId: string,
  workspace: WorkspaceId,
  response: Exclude<PreviewResponse, { status: "failure" }>,
  /** What the person's words were about, if that is known. */
  asked?: Decision["asked"],
): void {
  // Expired previews are kept for a second period, so that they are answered as expired.
  db.prepare("DELETE FROM previews WHERE created_at < ?").run(Date.now() - 2 * KEEP_MS);
  db.prepare("INSERT INTO previews VALUES (?, ?, ?, ?, ?)").run(
    response.previewId,
    userId,
    workspace,
    JSON.stringify(response),
    Date.now(),
  );
  if (asked) {
    db.prepare("INSERT INTO preview_subjects VALUES (?, ?)").run(
      response.previewId,
      JSON.stringify(asked),
    );
  }
}

/** Keeps what the person said before a question, in their own words. It is deleted with the question. */
export function saveQuestion(db: Database, previewId: string, request: string): void {
  db.prepare("INSERT INTO questions VALUES (?, ?)").run(previewId, request);
}

/** Another person's preview is reported exactly like one that never existed. */
export function findPreview(db: Database, userId: string, previewId: string) {
  const row = db
    .prepare(
      `SELECT workspace, response, created_at AS createdAt, asked
       FROM previews LEFT JOIN preview_subjects ON preview_id = id
       WHERE id = ? AND user_id = ?`,
    )
    .get(previewId, userId) as PreviewRow | undefined;
  if (!row) throw new HttpError("NOT_FOUND", "There is no such preview");
  if (row.createdAt < Date.now() - KEEP_MS) {
    throw new HttpError("PREVIEW_EXPIRED", "This preview is too old");
  }
  return {
    workspace: row.workspace,
    response: PreviewResponseSchema.parse(JSON.parse(row.response)),
    asked: row.asked === null ? null : AskedSchema.parse(JSON.parse(row.asked)),
  };
}

/** Fails unless this person was asked this question in this workspace, not too long ago. */
export function findQuestion(
  db: Database,
  userId: string,
  workspace: WorkspaceId,
  previewId: string,
): { request: string; question: string } {
  const found = findPreview(db, userId, previewId);
  if (found.workspace !== workspace || found.response.status !== "question") {
    throw new HttpError("NOT_FOUND", "There is no such question");
  }
  const row = db.prepare("SELECT request FROM questions WHERE preview_id = ?").get(previewId) as
    { request: string } | undefined;
  // Asked by a version that did not keep the request, so the answer would have lost its meaning.
  if (!row) throw new HttpError("PREVIEW_EXPIRED", "This question is too old");
  return { request: row.request, question: found.response.question };
}

export function findProposal(
  db: Database,
  userId: string,
  previewId: string,
): { workspace: WorkspaceId; proposal: Proposal; asked: Decision["asked"] | null } {
  const { workspace, response, asked } = findPreview(db, userId, previewId);
  if (response.status !== "success" && response.status !== "warning") {
    throw new HttpError("NOT_FOUND", "There is nothing to apply");
  }
  return { workspace, proposal: response, asked };
}
