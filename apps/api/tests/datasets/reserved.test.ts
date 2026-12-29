import { expect, it } from "vitest";
import { runQueryAgent } from "../../src/modules/datasets/query-agent.js";
import { RESERVED_TODAY, reservedScenarios } from "./reserved-scenarios.js";
import { isRight } from "./scenarios.js";

// Proves the answers that were calculated by hand, without a model.
it.each(reservedScenarios.map((scenario) => [scenario.name, scenario] as const))(
  "%s has the expected answer for a right plan",
  async (_name, scenario) => {
    const { answer } = await runQueryAgent(
      () => Promise.resolve({ calls: [scenario.right] }),
      scenario.request,
      { access: scenario.access, today: RESERVED_TODAY, timeZone: "Africa/Cairo" },
    );
    expect(answer).toSatisfy((one: typeof answer) => isRight(one, scenario));
  },
);
