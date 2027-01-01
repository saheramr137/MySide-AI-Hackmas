import { createHash } from "node:crypto";
import type { Briefing, Insight } from "@myside/contracts";

/*
 * Which of several true sentences is worth a closer look first. Everything that it goes by is a part of something of its own kind, from 0 to 1: how much of a
 * change, of the exceptions or of the records. So pounds are never weighed against days, and no name of a column counts.
 */

/** Names a question by what it calculates, so that the same one is found again wherever it was asked. */
export const insightId = (plan: unknown): string =>
  createHash("sha256").update(JSON.stringify(plan)).digest("hex").slice(0, 16);

export interface Weights {
  /** 1 for what the person has set a target or a rule for, less for what they have only named, and least for what nobody has spoken of. */
  relevance: number;
  /** How large it is among its own kind. */
  size: number;
  /** How much of what it rests on is known. */
  evidence: number;
}
export interface Candidate extends Omit<Insight, "next"> {
  next: Insight["next"];
  weights: Weights;
}

export const RELEVANCE = { ruled: 1, named: 0.85, other: 0.6 } as const;
/** Something that goes against a target counts more than something that helps it. What nobody has judged stands between them. */
const CONCERN = { risk: 1, fact: 0.8, opportunity: 0.45 } as const;
/** Below this, nothing stands out enough to be called worth a look. */
const ENOUGH = 0.35;

const within = (value: number) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
export const scoreOf = ({ tone, weights }: Pick<Candidate, "tone" | "weights">): number => {
  const { relevance, size, evidence } = weights;
  return within(relevance) * CONCERN[tone] * within(evidence) * (0.4 + 0.6 * within(size));
};

/** The one that is worth the closest look, and the others behind it. Of two that count the same, the one that was found first. */
export function ranked(candidates: readonly Candidate[]): {
  insight: Briefing["insight"];
  observations: Briefing["observations"];
} {
  const sorted = candidates.toSorted((one, other) => scoreOf(other) - scoreOf(one));
  const [first, ...others] = sorted;
  const isEnough = first !== undefined && scoreOf(first) >= ENOUGH;
  const rest = isEnough ? others : sorted;
  return {
    insight: isEnough ? plain(first) : null,
    observations: rest.map(({ tone: kind, text, next }) => ({ kind, text, next })),
  };
}
const plain = ({ kind, tone, text, reason, view, itemId, next }: Candidate): Insight => ({
  ...{ kind, tone, text, reason, view, itemId, next },
});
