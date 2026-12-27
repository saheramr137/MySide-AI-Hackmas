import {
  canApply,
  ViewResponseSchema,
  ViewSpecSchema,
  WORKSPACE_SOURCES,
  type ApplyViewRequest,
  type MeResponse,
  type ViewResponse,
  type ViewSpec,
  type WorkspaceId,
} from "@myside/contracts";
import { performOnce } from "../../infrastructure/actions.js";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import { assertPermission } from "../../middleware/session.js";
import { currentClock, readOrders, readRecordsVersion } from "../orders/orders.service.js";
import { confirmedOvenCapacity } from "../preferences/preferences.store.js";
import { readTasks } from "../tasks/tasks.service.js";
import { assessView, type Situation } from "./assess.js";
import { findProposal } from "./previews.store.js";

export function assertWorkspaceAccess(person: MeResponse, workspace: WorkspaceId): void {
  if (workspace === "orders") assertPermission(person, "orders.read");
}

/** What this person's views are judged against. */
export function readSituation(db: Database, userId: string): Situation {
  return {
    tasks: readTasks(db),
    orders: readOrders(db),
    clock: currentClock(),
    ovenCapacity: confirmedOvenCapacity(db, userId),
  };
}

/**
 * The view is null when none is saved, and also when the saved one can no longer be used: the person then
 * sees the original view, which hides nothing. The version is always the stored one, so that they can
 * restore or replace it. Reading never changes what is stored.
 */
export function readSavedView(
  db: Database,
  userId: string,
  workspace: WorkspaceId,
): { version: number; view: ViewSpec | null } {
  const row = db
    .prepare("SELECT version, spec FROM views WHERE user_id = ? AND workspace = ?")
    .get(userId, workspace) as { version: number; spec: string | null } | undefined;
  if (!row) return { version: 0, view: null };
  if (row.spec === null) return { version: row.version, view: null };
  const view = parseSavedView(row.spec, workspace);
  if (!view) console.warn(`Ignored a saved view of ${workspace} that is not valid`);
  return { version: row.version, view };
}

function parseSavedView(spec: string, workspace: WorkspaceId): ViewSpec | null {
  let value: unknown;
  try {
    value = JSON.parse(spec);
  } catch {
    return null;
  }
  const { data } = ViewSpecSchema.safeParse(value);
  return data && WORKSPACE_SOURCES[workspace].includes(data.source) ? data : null;
}

/** The person's saved view, tested again on the records as they are now. */
export function viewResponse(
  db: Database,
  person: MeResponse,
  workspace: WorkspaceId,
): ViewResponse {
  assertWorkspaceAccess(person, workspace);
  const { version, view } = readSavedView(db, person.user.id, workspace);
  return {
    workspace,
    viewVersion: version,
    recordsVersion: readRecordsVersion(db),
    clock: currentClock(),
    current: view && assessView(view, readSituation(db, person.user.id)),
  };
}

/** Changes only the signed-in person's view, and only to one that has been tested and is safe. */
export function applyView(
  db: Database,
  person: MeResponse,
  request: ApplyViewRequest,
): ViewResponse {
  const userId = person.user.id;
  return performOnce(db, userId, request, ViewResponseSchema, () => {
    const { workspace, view, basedOnVersion } =
      request.target === "original"
        ? { workspace: request.workspace, view: null, basedOnVersion: request.expectedViewVersion }
        : chooseOption(db, userId, request);
    assertWorkspaceAccess(person, workspace);

    const { version } = readSavedView(db, userId, workspace);
    if (version !== request.expectedViewVersion || version !== basedOnVersion) {
      throw new HttpError("STALE_VERSION", "Your view has changed since this was prepared");
    }
    if (view && !canApply(assessView(view, readSituation(db, userId)))) {
      throw new HttpError("UNSAFE_VIEW", "This view would hide urgent work or overfill the oven");
    }

    db.prepare(
      `INSERT INTO views VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id, workspace) DO UPDATE SET version = excluded.version, spec = excluded.spec`,
    ).run(userId, workspace, version + 1, view && JSON.stringify(view));
    return viewResponse(db, person, workspace);
  });
}

function chooseOption(
  db: Database,
  userId: string,
  request: Extract<ApplyViewRequest, { target: "preview" }>,
) {
  const { workspace, proposal } = findProposal(db, userId, request.previewId);
  if (proposal.basedOn.recordsVersion !== readRecordsVersion(db)) {
    throw new HttpError("PREVIEW_EXPIRED", "The records have changed since this preview");
  }
  const option =
    request.option === "requested"
      ? proposal.requested
      : proposal.status === "warning"
        ? proposal.alternative
        : null;
  if (!option || !WORKSPACE_SOURCES[workspace].includes(option.view.source)) {
    throw new HttpError("NOT_FOUND", "The preview has no such version");
  }
  return { workspace, view: option.view, basedOnVersion: proposal.basedOn.viewVersion };
}
