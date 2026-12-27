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
import { findQuestion, savePreview } from "../views/previews.store.js";
import { proposeView } from "../views/propose.js";
import { assertWorkspaceAccess, readSavedView, readSituation } from "../views/views.service.js";
import { interpretSafely, type UntrustedInterpretation } from "./interpret-safely.js";
import type { Interpreter } from "./interpreter.js";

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
  if (answersPreviewId) findQuestion(db, userId, workspace, answersPreviewId);

  // Outside the transaction: a model can take seconds, and nobody should wait for it to write.
  const { version: viewVersion, view } = readSavedView(db, userId, workspace);
  const interpretation = await interpretSafely(interpret, request, person.role, view);

  return transaction(db, () => {
    const response = PreviewResponseSchema.parse(answer(interpretation));
    if (response.status !== "failure") savePreview(db, userId, workspace, response);
    return response;
  });

  function answer(result: UntrustedInterpretation): PreviewResponse {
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
      // The view that was interpreted, which may have changed since. Applying is then refused.
      viewVersion,
      recordsVersion: readRecordsVersion(db),
      clock: currentClock(),
    };
    return { previewId, basedOn, ...proposeView(view.data, readSituation(db, userId)) };
  }
}
