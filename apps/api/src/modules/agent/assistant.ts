import { WORKSPACE_SOURCES, type ViewSpec, type WorkspaceId } from "@myside/contracts";
import type { Situation } from "../views/assess.js";
import type { Choice, MemoryAnswer, PersonalContext } from "./personal.js";
import type { Interpretation, Interpreter, InterpreterContext } from "./interpreter.js";

/** What the server gives to whatever understands a request, besides the request itself. */
export interface AssistantContext extends InterpreterContext {
  /** The records that this workspace shows, without names and with made-up IDs. */
  situation: Situation;
  /** What the person said before, and the question they were then asked, when this request answers one. */
  followUp?: { request: string; question: string } | undefined;
  /** What the person has confirmed. An interpreter without a memory ignores it. */
  personal: PersonalContext;
}

/** A safer version may come with a view. Neither is trusted: `preview` tests both again. */
export type Suggestion =
  | Exclude<Interpretation, { kind: "view" }>
  | {
      kind: "view";
      view: ViewSpec;
      alternative?: ViewSpec | undefined;
      /** A lasting change that was asked for with the view. */
      memory?: MemoryAnswer | null;
      /** What the person's words were about. Left out by an interpreter that does not know. */
      asked?: Choice[];
      /** Asked for only for now. */
      temporary?: boolean;
    }
  /** The request was only about memory. */
  | { kind: "memory"; memory: MemoryAnswer };

/** An `Interpreter` is one that needs less. The signal ends when nobody waits for the answer any more. */
export type Assistant = (
  request: Parameters<Interpreter>[0],
  context: AssistantContext,
  signal: AbortSignal,
) => Promise<Suggestion>;

/**
 * Leaves out what another workspace shows and everything that identifies a person. A view needs none of
 * it, and the server tests every suggestion on the real records afterwards.
 */
export function anonymousSituation(situation: Situation, workspace: WorkspaceId): Situation {
  const sources = WORKSPACE_SOURCES[workspace];
  const hasOrders = sources.includes("orders");
  return {
    clock: situation.clock,
    ovenCapacity: hasOrders ? situation.ovenCapacity : null,
    orders: hasOrders
      ? situation.orders.map(({ quantity, completed, pickupTime }, index) => ({
          id: `order-${index + 1}`,
          customer: "-",
          quantity,
          completed,
          pickupTime,
        }))
      : [],
    tasks: sources.includes("tasks")
      ? situation.tasks.map(({ priority }, index) => ({
          id: `task-${index + 1}`,
          title: "-",
          priority,
        }))
      : [],
  };
}
