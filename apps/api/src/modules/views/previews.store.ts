import {
  PreviewResponseSchema,
  type PreviewResponse,
  type Proposal,
  type WorkspaceId,
} from "@myside/contracts";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";

const KEEP_MS = 60 * 60 * 1000;

interface PreviewRow {
  workspace: WorkspaceId;
  response: string;
  createdAt: number;
}

export function savePreview(
  db: Database,
  userId: string,
  workspace: WorkspaceId,
  response: Exclude<PreviewResponse, { status: "failure" }>,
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
}

/** Another person's preview is reported exactly like one that never existed. */
export function findPreview(db: Database, userId: string, previewId: string) {
  const row = db
    .prepare(
      `SELECT workspace, response, created_at AS createdAt FROM previews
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
  };
}

/** Fails unless this is a question that this person was asked in this workspace, not too long ago. */
export function findQuestion(
  db: Database,
  userId: string,
  workspace: WorkspaceId,
  previewId: string,
): void {
  const found = findPreview(db, userId, previewId);
  if (found.workspace !== workspace || found.response.status !== "question") {
    throw new HttpError("NOT_FOUND", "There is no such question");
  }
}

export function findProposal(
  db: Database,
  userId: string,
  previewId: string,
): { workspace: WorkspaceId; proposal: Proposal } {
  const { workspace, response } = findPreview(db, userId, previewId);
  if (response.status !== "success" && response.status !== "warning") {
    throw new HttpError("NOT_FOUND", "There is nothing to apply");
  }
  return { workspace, proposal: response };
}
