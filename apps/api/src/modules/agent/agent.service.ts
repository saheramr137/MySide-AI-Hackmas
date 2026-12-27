import { randomUUID } from "node:crypto";
import {
  canApply,
  PersonalPreviewResponseSchema,
  ViewSpecSchema,
  WORKSPACE_SOURCES,
  type MeResponse,
  type PersonalPreviewResponse,
  type PreviewRequest,
  type ViewSpec,
} from "@myside/contracts";
import { transaction, type Database } from "../../infrastructure/database.js";
import type { Owner } from "../memory/memory.js";
import { sqliteMemories } from "../memory/memory.store.js";
import { recall } from "../memory/recall.js";
import { suggest } from "../memory/suggestions.js";
import { currentClock, readRecordsVersion } from "../orders/orders.service.js";
import { readPreferences } from "../preferences/preferences.service.js";
import { sqlitePreferences } from "../preferences/preferences.store.js";
import { assessView } from "../views/assess.js";
import { findQuestion, savePreview, saveQuestion } from "../views/previews.store.js";
import { proposeView } from "../views/propose.js";
import { assertWorkspaceAccess, readCurrentView, readSituation } from "../views/views.service.js";
import { anonymousSituation, type Assistant } from "./assistant.js";
import { interpretSafely, type UntrustedInterpretation } from "./interpret-safely.js";

/** Interprets a request and tests the result on live records. Changes no view and no record. */
export async function preview(
  db: Database,
  interpret: Assistant,
  person: MeResponse,
  request: PreviewRequest,
  tenantId: string,
  cancelled: AbortSignal,
): Promise<PersonalPreviewResponse> {
  const { workspace, answersPreviewId } = request;
  const userId = person.user.id;
  const owner: Owner = { tenantId, userId };
  assertWorkspaceAccess(person, workspace);
  const followUp = answersPreviewId
    ? findQuestion(db, userId, workspace, answersPreviewId)
    : undefined;

  // Outside the transaction: a model can take seconds, and nobody should wait for it to write.
  const { version: viewVersion, view } = readCurrentView(db, userId, workspace);
  const situation = anonymousSituation(readSituation(db, userId), workspace);
  const { memories } = await recall(sqliteMemories(db), owner, request);
  const personal = { memories, settings: readPreferences(sqlitePreferences(db), userId) };
  const context = { role: person.role, currentView: view, situation, followUp, personal };
  const interpretation = await interpretSafely(interpret, request, context, cancelled);

  return transaction(db, () => {
    const response = PersonalPreviewResponseSchema.parse(answer(interpretation));
    if (response.status === "failure" || response.status === "memory") return response;
    const asked = interpretation.kind === "view" ? interpretation.asked : undefined;
    savePreview(db, userId, workspace, response, asked);
    if (response.status === "question") {
      // Everything the person has said so far, so that the next answer keeps every condition.
      const said = followUp ? `${followUp.request}\n${request.request}` : request.request;
      saveQuestion(db, response.previewId, said);
    }
    return response;
  });

  function answer(result: UntrustedInterpretation): PersonalPreviewResponse {
    if (result.kind === "failure") return { status: "failure", reason: result.reason };
    if (result.kind === "memory") {
      // Asked what is remembered, the interface shows the stored records. No model writes that list.
      const { memory } = result;
      return {
        status: "memory",
        suggestion: memory.kind === "changes" ? suggest(db, owner, memory) : null,
      };
    }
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
    const extras = {
      // Decided apart from the view: neither approval includes the other.
      ...(result.memory?.kind === "changes" && { memory: suggest(db, owner, result.memory) }),
      ...(result.temporary && { temporary: true as const }),
    };
    const suggested = usableView(result.alternative);
    if (findings.status === "warning" && suggested) {
      const alternative = assessView(suggested, situation);
      if (canApply(alternative)) {
        return { previewId, basedOn, ...findings, alternative, ...extras };
      }
    }
    return { previewId, basedOn, ...findings, ...extras };
  }

  /** The view, or null if it is not valid or shows something that this workspace cannot. */
  function usableView(value: unknown): ViewSpec | null {
    const { data } = ViewSpecSchema.safeParse(value);
    return data && WORKSPACE_SOURCES[workspace].includes(data.source) ? data : null;
  }
}
