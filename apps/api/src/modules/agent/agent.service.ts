import { randomUUID } from "node:crypto";
import {
  canApply,
  PreviewResponseSchema,
  ViewSpecSchema,
  WORKSPACE_SOURCES,
  type MeResponse,
  type PreviewRequest,
  type PreviewResponse,
  type ViewSpec,
} from "@myside/contracts";
import { transaction, type Database } from "../../infrastructure/database.js";
import { currentClock, readRecordsVersion } from "../orders/orders.service.js";
import { assessView } from "../views/assess.js";
import { findQuestion, savePreview, saveQuestion } from "../views/previews.store.js";
import { proposeView } from "../views/propose.js";
import { assertWorkspaceAccess, readSavedView, readSituation } from "../views/views.service.js";
import { anonymousSituation, type Assistant } from "./assistant.js";
import { interpretSafely, type UntrustedInterpretation } from "./interpret-safely.js";

/** Interprets a request and tests the result on live records. Changes no view and no record. */
export async function preview(
  db: Database,
  interpret: Assistant,
  person: MeResponse,
  request: PreviewRequest,
  cancelled: AbortSignal,
): Promise<PreviewResponse> {
  const { workspace, answersPreviewId } = request;
  const userId = person.user.id;
  assertWorkspaceAccess(person, workspace);
  const followUp = answersPreviewId
    ? findQuestion(db, userId, workspace, answersPreviewId)
    : undefined;

  // Outside the transaction: a model can take seconds, and nobody should wait for it to write.
  const { version: viewVersion, view } = readSavedView(db, userId, workspace);
  const situation = anonymousSituation(readSituation(db, userId), workspace);
  const context = { role: person.role, currentView: view, situation, followUp };
  const interpretation = await interpretSafely(interpret, request, context, cancelled);

  return transaction(db, () => {
    const response = PreviewResponseSchema.parse(answer(interpretation));
    if (response.status !== "failure") savePreview(db, userId, workspace, response);
    if (response.status === "question") {
      // Everything the person has said so far, so that the next answer keeps every condition.
      const said = followUp ? `${followUp.request}\n${request.request}` : request.request;
      saveQuestion(db, response.previewId, said);
    }
    return response;
  });

  function answer(result: UntrustedInterpretation): PreviewResponse {
    if (result.kind === "failure") return { status: "failure", reason: result.reason };
    const previewId = randomUUID();
    if (result.kind === "question") {
      const { question, choices } = result;
      return { status: "question", previewId, question, choices };
    }
    const view = usableView(result.view);
    if (!view) return { status: "failure", reason: "not_understood" };
    const basedOn = {
      // The view that was interpreted, which may have changed since. Applying is then refused.
      viewVersion,
      recordsVersion: readRecordsVersion(db),
      clock: currentClock(),
    };
    // Both are tested on the records as they are now, which may have changed while a model was working.
    const situation = readSituation(db, userId);
    const findings = proposeView(view, situation);
    const suggested = usableView(result.alternative);
    if (findings.status === "warning" && suggested) {
      const alternative = assessView(suggested, situation);
      if (canApply(alternative)) return { previewId, basedOn, ...findings, alternative };
    }
    return { previewId, basedOn, ...findings };
  }

  /** The view, or null if it is not valid or shows something that this workspace cannot. */
  function usableView(value: unknown): ViewSpec | null {
    const { data } = ViewSpecSchema.safeParse(value);
    return data && WORKSPACE_SOURCES[workspace].includes(data.source) ? data : null;
  }
}
