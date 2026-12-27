import type { MeResponse, PreviewRequest, PreviewResponse, ViewSpec } from "@myside/contracts";

export interface InterpreterContext {
  role: MeResponse["role"];
  /** The view in use, so that a request can build on it. Holds no customer data. */
  currentView: ViewSpec | null;
}

export type Interpretation =
  | { kind: "view"; view: ViewSpec }
  | { kind: "question"; question: string; choices: string[] }
  | { kind: "failure"; reason: Extract<PreviewResponse, { status: "failure" }>["reason"] };

/**
 * Turns words into a view. It proposes only configuration: whatever it answers is validated, tested and
 * judged by code that does not trust it. A model-backed one replaces `phrases.ts` (MS-D02-04) and must
 * not be given more than this context.
 */
export type Interpreter = (
  request: Pick<PreviewRequest, "request" | "workspace" | "locale">,
  context: InterpreterContext,
) => Promise<Interpretation>;
