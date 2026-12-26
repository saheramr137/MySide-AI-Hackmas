import type { Proposal } from "@/features/workspace/record-view";
import type { I18n } from "@/i18n/i18n";
import { VoiceUnavailableError, type AgentPort } from "../agent-port";
import { traysAsDataset } from "./sample-trays";

/**
 * SAMPLE ONLY. Stands in for the AI area's agent until it exists. It recognizes a few fixed requests
 * and returns fixed answers taken from docs/product.md (A4, A5 and A11). It interprets, allocates and
 * simulates nothing. Delete this folder when a real AgentPort is connected.
 */
export function createSampleAgent(workspace: "tasks" | "orders", i18n: I18n): AgentPort {
  const proposals = workspace === "tasks" ? taskProposals(i18n) : orderProposals(i18n);
  const { notice, unknown } = i18n.t.sample;

  return {
    examples: proposals.map((proposal) => proposal.request),
    notice,
    propose: (request) => {
      const proposal = proposals.find((known) => normalize(known.request) === normalize(request));
      return Promise.resolve(
        proposal ? { kind: "proposal", proposal } : { kind: "message", text: unknown },
      );
    },
    transcribe: () => Promise.reject(new VoiceUnavailableError()),
  };
}

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\s.!،,]+/g, " ")
    .trim();

function taskProposals({ t }: I18n): Proposal[] {
  return [
    {
      request: t.sample.urgentCards.request,
      requested: {
        id: "requested",
        title: t.sample.urgentCards.title,
        plan: {
          component: "cards",
          fields: ["priority"],
          sort: { field: "priority", direction: "asc" },
        },
        coverage: { shown: 3, total: 3, unit: t.sample.units.tasks },
        hidden: [],
      },
    },
  ];
}

function orderProposals({ t, formatNumber, formatClockTime }: I18n): Proposal[] {
  const { fullTrays, biggestFirst, units } = t.sample;
  const trayPlan = { component: "cards", fields: ["filled", "contents", "pickup"] };
  return [
    {
      request: fullTrays.request,
      requested: {
        id: "requested",
        title: fullTrays.title,
        plan: trayPlan,
        project: (_source, i18n) => traysAsDataset(i18n, { fullOnly: true }),
        coverage: { shown: 12, total: 14, unit: units.cookies },
        hidden: [fullTrays.hidden(formatNumber(2), "John", formatClockTime("17:00"))],
      },
      alternative: {
        id: "alternative",
        title: fullTrays.alternative,
        plan: trayPlan,
        project: (_source, i18n) => traysAsDataset(i18n, { fullOnly: false }),
        coverage: { shown: 14, total: 14, unit: units.cookies },
        hidden: [],
      },
    },
    {
      request: biggestFirst.request,
      requested: {
        id: "requested",
        title: biggestFirst.title,
        plan: {
          component: "cards",
          fields: ["pickup", "baked"],
          sort: { field: "baked", direction: "desc" },
        },
        coverage: { shown: 14, total: 14, unit: units.cookies },
        hidden: [],
      },
    },
  ];
}
