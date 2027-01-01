import type { AssessedView, Simulation, ViewSpec } from "@myside/contracts";
import type { Dataset } from "@/features/renderer/dataset";
import {
  defaultPlan,
  describePlan,
  resolvePlan,
  type ResolvedPlan,
} from "@/features/renderer/render-plan";
import type { Messages } from "@/i18n/en";
import type { I18n } from "@/i18n/i18n";
import { batchesToDataset } from "./batches";
import { ordersToDataset } from "./orders";
import { tasksToDataset } from "./tasks";

type Wording = Pick<I18n, "t" | "formatNumber">;

/** A view that is ready to render, whatever kind of record it holds. */
export interface PresentedView {
  /** In plain words, e.g. "Full batches only". */
  title: string;
  dataset: Dataset;
  resolved: ResolvedPlan;
  /** What it shows and hides. Null for the original view, which hides nothing. */
  simulation: Simulation | null;
}

/** What a view is counted in, in words. The contract calls the units of orders "cookies": see its trays.ts. */
export const countedIn = ({ unit }: Simulation, t: Messages) =>
  t.units[unit === "cookies" ? "units" : unit];

/** The only place where ViewSpec becomes something the renderer understands. */
export function presentView(
  { view, data, simulation }: AssessedView,
  clock: string,
  i18n: Wording,
  /** The original records, or null when there is only this view. */
  source: Dataset | null = null,
): PresentedView {
  const dataset = toDataset(data, simulation, clock, i18n, source);
  const resolved = resolvePlan(
    { component: view.layout, fields: view.fields, sort: view.sort },
    dataset,
  );
  return { title: describeView(view, dataset, resolved, i18n), dataset, resolved, simulation };
}

export function presentOriginal(dataset: Dataset, { t }: Pick<I18n, "t">): PresentedView {
  const plan = defaultPlan(dataset);
  return {
    title: describePlan(plan, dataset, t),
    dataset,
    resolved: { plan, problem: null },
    simulation: null,
  };
}

function toDataset(
  data: AssessedView["data"],
  { hidden }: Simulation,
  clock: string,
  i18n: Wording,
  source: Dataset | null,
): Dataset {
  switch (data.source) {
    case "tasks":
      return tasksToDataset(data.tasks, i18n);
    case "orders":
      return ordersToDataset(data.orders, clock, i18n);
    case "trays":
      return batchesToDataset(
        data.trays,
        hidden,
        source?.records.map(({ id }) => id) ?? [],
        clock,
        i18n,
      );
  }
}

function describeView(
  view: ViewSpec,
  dataset: Dataset,
  { plan }: ResolvedPlan,
  { t, formatNumber }: Wording,
): string {
  if (view.source !== "trays") return describePlan(plan, dataset, t);
  if (view.visibility.rule === "all") return t.batches.all(formatNumber(view.capacity));
  const { keepPickupsWithinMinutes: minutes } = view.visibility;
  return minutes === undefined ? t.batches.fullOnly : t.batches.fullPlusSoon(formatNumber(minutes));
}
