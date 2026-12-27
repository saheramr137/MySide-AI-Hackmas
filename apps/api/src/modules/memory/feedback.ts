import { WORKSPACE_SOURCES, type ViewSpec, type WorkspaceId } from "@myside/contracts";
import { isDeepStrictEqual } from "node:util";
import {
  choiceIn,
  inUse,
  isAbout,
  samePlace,
  type Memory,
  type MemoryChange,
  type Preference,
} from "./memory.js";

/**
 * What a person did with a proposal. Corrections in words are for the agent, not for this. The caller
 * passes those of one person, once each: not again for a repeated request, and none for a temporary view.
 */
export interface Decision {
  workspace: WorkspaceId;
  /** The view in use before, or null for the original one. */
  before: ViewSpec | null;
  /** What was asked for. */
  requested: ViewSpec;
  /** `asked` from the agent's result: what the words were about. The model may have chosen the rest. */
  asked: readonly Preference["key"][];
  /** The view that was applied in the end, or null when none was. */
  applied: ViewSpec | null;
}

export const outcomeOf = ({ requested, applied }: Decision) =>
  applied === null ? "rejected" : isDeepStrictEqual(applied, requested) ? "accepted" : "modified";

/** The same choice this many times in a row is worth a question. */
const REPEATED = 3;

/** How a view without choices looks. */
const ORIGINAL_LAYOUT = "table";

/**
 * Suggests remembering a choice that the person keeps making. It only ever returns a suggestion.
 *
 * Accepting a view is not a preference for all of it: only what the person asked for, and what differs from
 * the view before, counts as a choice. A rejection is no choice at all, because it does not say what was
 * wrong. Returning to the original view is no decision about a proposal, so it neither counts nor
 * interrupts.
 */
export function suggestPreference(
  /** Oldest first. */
  decisions: readonly Decision[],
  workspace: WorkspaceId,
  memories: readonly Memory[],
  /** Suggestions that the person has already turned down. */
  declined: readonly Preference[] = [],
): Extract<MemoryChange, { action: "remember" }> | null {
  const choices = decisions
    .filter((decision) => decision.workspace === workspace)
    .flatMap(choicesIn);
  for (const latest of [...choices].reverse()) {
    const same = choices.filter((choice) => isAbout(choice, latest)).slice(-REPEATED);
    const place = { workspace, preference: latest, when: null };
    const replaces = memories.find((memory) => samePlace(memory, place)) ?? null;
    if (
      same.length === REPEATED &&
      same.every((choice) => isDeepStrictEqual(choice, latest)) &&
      !inUse(memories, workspace, null).some((memory) =>
        isDeepStrictEqual(memory.preference, latest),
      ) &&
      !declined.some((preference) => isDeepStrictEqual(preference, latest))
    ) {
      return { action: "remember", ...place, origin: "suggested", replaces };
    }
  }
  return null;
}

/** The parts of the view that the person asked for and that this decision changed. */
function choicesIn({ workspace, before, asked, applied }: Decision): Preference[] {
  if (!applied || !WORKSPACE_SOURCES[workspace].includes(applied.source)) return [];
  const { source, layout, sort } = applied;
  const layoutBefore = before?.layout ?? ORIGINAL_LAYOUT;
  const sorted = sort ? ({ key: "sort", source, sort } as Preference) : null;
  const changed: Preference[] = [
    ...(layout === layoutBefore ? [] : [{ key: "layout" as const, layout }]),
    ...(sorted && !isDeepStrictEqual(before && choiceIn(before, sorted), sort) ? [sorted] : []),
  ];
  return changed.filter(({ key }) => asked.includes(key));
}
