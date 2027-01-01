import type { AgentModel } from "../../src/modules/agent/workflow.js";
import { runQueryAgent, type QueryContext } from "../../src/modules/datasets/query-agent.js";

/* The real agent with a model that says what a test gives it. */

const TODAY = "2026-03-15";

/** Proposes these plans, the last one again and again. */
export async function askWith(
  text: string,
  plans: object | readonly object[],
  more: Partial<QueryContext> & Pick<QueryContext, "access">,
) {
  const calls = Array.isArray(plans) ? (plans as object[]) : [plans as object];
  const observed: Record<string, unknown>[] = [];
  let turn = 0;
  let heard = "";
  const model: AgentModel = ({ task, steps }) => {
    heard += JSON.stringify({ task, steps: steps.map(({ observations }) => observations) });
    observed.splice(
      0,
      observed.length,
      ...steps.flatMap(({ observations }) => observations as Record<string, unknown>[]),
    );
    const input = calls[Math.min(turn++, calls.length - 1)];
    return Promise.resolve({ calls: [{ tool: "plan_query", input }] });
  };
  const { answer } = await runQueryAgent(model, text, {
    ...{ today: TODAY, timeZone: "Africa/Cairo" },
    ...more,
  });
  const told = observed.flatMap(({ also, ...one }) => [
    one,
    ...((also as Record<string, unknown>[] | undefined) ?? []),
  ]);
  return { answer, told: told.map(({ confirm, error }) => confirm ?? error), calls: turn, heard };
}
