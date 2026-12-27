import { randomUUID } from "node:crypto";
import {
  PreviewResponseSchema,
  ViewSpecSchema,
  WORKSPACE_SOURCES,
  type MeResponse,
  type PreviewRequest,
  type PreviewResponse,
} from "@myside/contracts";
import { transaction, type Database } from "../../infrastructure/database.js";
import { currentClock, readRecordsVersion } from "../orders/orders.service.js";
import { findPreview, savePreview } from "../views/previews.store.js";
import { proposeView } from "../views/propose.js";
import { assertWorkspaceAccess, readSavedView, readSituation } from "../views/views.service.js";
import type { Interpretation, Interpreter } from "./interpreter.js";

/** Interprets a request and tests the result on live records. Changes no view and no record. */
export async function preview(
  db: Database,
  interpret: Interpreter,
  person: MeResponse,
  request: PreviewRequest,
): Promise<PreviewResponse> {
  const { workspace, answersPreviewId } = request;
  const userId = person.user.id;
  assertWorkspaceAccess(person, workspace);
  if (answersPreviewId) findPreview(db, userId, answersPreviewId);

  // Outside the transaction: a model can take seconds, and nobody should wait for it to write.
  const { view: currentView } = readSavedView(db, userId, workspace);
  const interpretation = await interpret(request, { role: person.role, currentView });

  return transaction(db, () => {
    const response = PreviewResponseSchema.parse(answer(interpretation));
    if (response.status !== "failure") savePreview(db, userId, workspace, response);
    return response;
  });

  function answer(result: Interpretation): PreviewResponse {
    if (result.kind === "failure") return { status: "failure", reason: result.reason };
    const previewId = randomUUID();
    if (result.kind === "question") {
      const { question, choices } = result;
      return { status: "question", previewId, question, choices };
    }
    const view = ViewSpecSchema.safeParse(result.view);
    if (!view.success || !WORKSPACE_SOURCES[workspace].includes(view.data.source)) {
      return { status: "failure", reason: "not_understood" };
    }
    const basedOn = {
      viewVersion: readSavedView(db, userId, workspace).version,
      recordsVersion: readRecordsVersion(db),
      clock: currentClock(),
    };
    return { previewId, basedOn, ...proposeView(view.data, readSituation(db, userId)) };
  }
}
