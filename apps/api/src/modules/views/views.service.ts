import {
  canApply,
  ViewResponseSchema,
  ViewSpecSchema,
  WORKSPACE_SOURCES,
  type AssessedView,
  type MeResponse,
  type PersonalApplyViewRequest,
  type ViewResponse,
  type UseSaferViewRequest,
  type ViewSpec,
  type WorkspaceId,
} from "@myside/contracts";
import { performOnce } from "../../infrastructure/actions.js";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import { assertPermission } from "../../middleware/session.js";
import { currentClock, readOrders, readRecordsVersion } from "../orders/orders.service.js";
import { learnFrom } from "../memory/learning.js";
import { confirmedOvenCapacity } from "../preferences/preferences.store.js";
import { readTasks } from "../tasks/tasks.service.js";
import { assessView, type Situation } from "./assess.js";
import { findProposal } from "./previews.store.js";
import { proposeView } from "./propose.js";

/** "Just this time" ends by itself, like a working day. */
const TEMPORARY_MS = 12 * 60 * 60 * 1000;

/** Both workspaces show the shared records, and a view of the tasks is judged against the orders as well. */
export const assertWorkspaceAccess = (person: MeResponse): void =>
  assertPermission(person, "orders.read");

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
 * restore or replace it. A temporary view is in front of the saved one until it ends. Reading never changes
 * what is stored.
 */
export function readCurrentView(
  db: Database,
  userId: string,
  workspace: WorkspaceId,
): { version: number; view: ViewSpec | null; temporary: boolean } {
  const row = db
    .prepare("SELECT version, spec FROM views WHERE user_id = ? AND workspace = ?")
    .get(userId, workspace) as { version: number; spec: string | null } | undefined;
  if (!row) return { version: 0, view: null, temporary: false };
  const { version } = row;
  const forNow = readTemporaryView(db, userId, workspace);
  if (forNow) return { version, view: forNow, temporary: true };
  if (row.spec === null) return { version, view: null, temporary: false };
  const view = parseSavedView(row.spec, workspace);
  if (!view) console.warn(`Ignored a saved view of ${workspace} that is not valid`);
  return { version, view, temporary: false };
}

function readTemporaryView(db: Database, userId: string, workspace: WorkspaceId): ViewSpec | null {
  const row = db
    .prepare(
      "SELECT spec FROM temporary_views WHERE user_id = ? AND workspace = ? AND expires_at > ?",
    )
    .get(userId, workspace, Date.now()) as { spec: string } | undefined;
  return row ? parseSavedView(row.spec, workspace) : null;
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

/** The view that the person uses, tested again on the records as they are now. */
export function viewResponse(
  db: Database,
  person: MeResponse,
  workspace: WorkspaceId,
): ViewResponse {
  assertWorkspaceAccess(person);
  const { version, view, temporary } = readCurrentView(db, person.user.id, workspace);
  const situation = readSituation(db, person.user.id);
  const safer = view && saferThan(view, situation);
  return {
    workspace,
    viewVersion: version,
    recordsVersion: readRecordsVersion(db),
    clock: currentClock(),
    current: view && assessView(view, situation),
    ...(safer && { safer }),
    ...(temporary && { temporary }),
  };
}

/** For a view that was safe when it was kept and no longer is. Null if it still is, or if no version of it would be. */
function saferThan(view: ViewSpec, situation: Situation): AssessedView | null {
  const findings = proposeView(view, situation);
  if (findings.status === "success" || canApply(findings.requested)) return null;
  return findings.alternative;
}

/** Changes only the signed-in person's view, and only to one that has been tested and is safe. */
export function applyView(
  db: Database,
  person: MeResponse,
  request: PersonalApplyViewRequest,
  tenantId: string,
): ViewResponse {
  // Before looking for an earlier answer, which shows the orders to whoever repeats the request.
  assertWorkspaceAccess(person);
  const userId = person.user.id;
  return performOnce(db, userId, request, ViewResponseSchema, () => {
    const chosen =
      request.target === "preview"
        ? chooseOption(db, userId, request)
        : request.target === "safer"
          ? chooseSafer(db, person, request)
          : null;
    const { workspace } = chosen ?? (request as Exclude<typeof request, { target: "preview" }>);

    const before = readCurrentView(db, userId, workspace);
    if (
      before.version !== request.expectedViewVersion ||
      (chosen && chosen.basedOnVersion !== before.version)
    ) {
      throw new HttpError("STALE_VERSION", "Your view has changed since this was prepared");
    }
    if (chosen && !canApply(assessView(chosen.view, readSituation(db, userId)))) {
      throw new HttpError(
        "UNSAFE_VIEW",
        "This view would hide urgent work or go over your batch capacity",
      );
    }
    // The saved view is in use already, so there is nothing to return to.
    if (request.target === "saved" && !before.temporary) return viewResponse(db, person, workspace);

    db.prepare("DELETE FROM temporary_views WHERE user_id = ? AND workspace = ?").run(
      userId,
      workspace,
    );
    const next = before.version + 1;
    const keepsSaved = request.target === "saved" || chosen?.temporary === true;
    if (keepsSaved) {
      db.prepare(
        `INSERT INTO views VALUES (?, ?, ?, NULL)
         ON CONFLICT (user_id, workspace) DO UPDATE SET version = excluded.version`,
      ).run(userId, workspace, next);
    } else {
      db.prepare(
        `INSERT INTO views VALUES (?, ?, ?, ?)
         ON CONFLICT (user_id, workspace) DO UPDATE SET version = excluded.version, spec = excluded.spec`,
      ).run(userId, workspace, next, chosen && JSON.stringify(chosen.view));
    }
    if (chosen?.temporary) {
      db.prepare("INSERT INTO temporary_views VALUES (?, ?, ?, ?)").run(
        userId,
        workspace,
        JSON.stringify(chosen.view),
        Date.now() + TEMPORARY_MS,
      );
    }

    const response = viewResponse(db, person, workspace);
    // A view for now says nothing about what the person likes.
    if (!chosen?.asked || chosen.temporary) return response;
    const suggestion = learnFrom(
      db,
      { tenantId, userId },
      {
        workspace,
        before: before.view,
        requested: chosen.requested,
        asked: chosen.asked,
        applied: chosen.view,
      },
    );
    return suggestion ? { ...response, suggestion } : response;
  });
}

/** Worked out again on the records as they are, which must be those that the person has seen. */
function chooseSafer(
  db: Database,
  person: MeResponse,
  { workspace, expectedRecordsVersion }: UseSaferViewRequest,
) {
  const userId = person.user.id;
  const { version, view, temporary } = readCurrentView(db, userId, workspace);
  const safer = view && saferThan(view, readSituation(db, userId));
  if (!safer || expectedRecordsVersion !== readRecordsVersion(db)) {
    throw new HttpError(
      "STALE_VERSION",
      "The view or the records have changed since this was seen",
    );
  }
  return {
    workspace,
    view: safer.view,
    requested: safer.view,
    basedOnVersion: version,
    temporary,
    // Chosen for safety, so it says nothing about what the person likes.
    asked: null,
  };
}

function chooseOption(
  db: Database,
  userId: string,
  request: Extract<PersonalApplyViewRequest, { target: "preview" }>,
) {
  const { workspace, proposal, asked } = findProposal(db, userId, request.previewId);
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
  return {
    workspace,
    view: option.view,
    requested: proposal.requested.view,
    basedOnVersion: proposal.basedOn.viewVersion,
    temporary: proposal.temporary === true,
    // Someone who has just been asked whether to remember something is not asked again.
    asked: proposal.memory ? null : asked,
  };
}
