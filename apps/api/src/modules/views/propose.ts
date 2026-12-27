import {
  canApply,
  URGENT_PICKUP_MINUTES,
  type AssessedView,
  type ViewSpec,
} from "@myside/contracts";
import { assessView, type Situation } from "./assess.js";

type Findings =
  | { status: "success"; requested: AssessedView }
  | { status: "warning"; requested: AssessedView; alternative: AssessedView | null };

/** Tests a view and, if it is risky, the nearest version of it that is not. */
export function proposeView(view: ViewSpec, situation: Situation): Findings {
  const requested = assessView(view, situation);
  if (requested.risks.length === 0) return { status: "success", requested };

  const candidate = saferVersion(requested, situation);
  const alternative = candidate && assessView(candidate, situation);
  return {
    status: "warning",
    requested,
    alternative: alternative && canApply(alternative) ? alternative : null,
  };
}

type FullTraysOnly = Extract<
  Extract<ViewSpec, { source: "trays" }>["visibility"],
  { rule: "full_trays_only" }
>;

/** Keeps urgent pickups in sight, and a longer exception that the person asked for. */
const keepUrgentPickups = ({ keepPickupsWithinMinutes = 0 }: FullTraysOnly): FullTraysOnly => ({
  rule: "full_trays_only",
  keepPickupsWithinMinutes: Math.max(keepPickupsWithinMinutes, URGENT_PICKUP_MINUTES),
});

/** Changes only what caused a risk, so that the result stays close to what was asked for. */
function saferVersion({ view, risks }: AssessedView, { ovenCapacity }: Situation): ViewSpec | null {
  if (view.source !== "trays") return null;
  let safer = view;
  for (const { kind } of risks) {
    if (kind === "exceeds_oven_capacity" && ovenCapacity !== null) {
      safer = { ...safer, capacity: ovenCapacity };
    }
    if (kind === "hides_urgent_orders" && safer.visibility.rule === "full_trays_only") {
      safer = {
        ...safer,
        visibility: keepUrgentPickups(safer.visibility),
      };
    }
    // Hidden work that is not urgent has no exception that fits it, so nothing is hidden.
    if (
      kind === "hides_later_orders" &&
      !risks.some((risk) => risk.kind === "hides_urgent_orders")
    ) {
      safer = { ...safer, visibility: { rule: "all" } };
    }
  }
  // A smaller capacity moves cookies between trays and can hide urgent work that was in sight.
  if (safer.capacity !== view.capacity && safer.visibility.rule === "full_trays_only") {
    safer = {
      ...safer,
      visibility: keepUrgentPickups(safer.visibility),
    };
  }
  return safer;
}
