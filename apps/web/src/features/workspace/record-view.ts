import type { Dataset } from "@/features/renderer/dataset";
import { defaultPlan, resolvePlan, type ResolvedPlan } from "@/features/renderer/render-plan";
import type { I18n } from "@/i18n/i18n";

/** How much of the data a view shows, so that hidden records are never forgotten. */
export interface Coverage {
  shown: number;
  total: number;
  unit: string;
}

/** A way of looking at a workspace's records. */
export interface RecordView {
  title?: string;
  coverage?: Coverage;
  /** Untrusted render plan. Omit for the default view. */
  plan?: unknown;
  /** Reshapes the live records, e.g. into trays. It returns new data and never changes the source. */
  project?: (source: Dataset, i18n: I18n) => Dataset;
}

export interface ProposalOption extends RecordView {
  id: string;
  title: string;
  coverage: Coverage;
  /** What would be out of sight, in words. Empty when nothing is. */
  hidden: string[];
}

/** What the interface needs to review a change. Internal to the web app, not a shared contract. */
export interface Proposal {
  request: string;
  /** What was asked for. */
  requested: ProposalOption;
  /** A safer version, when the request has a risk. */
  alternative?: ProposalOption;
}

export interface ShownView {
  title?: string | undefined;
  coverage?: Coverage | undefined;
  dataset: Dataset;
  resolved: ResolvedPlan;
}

export function applyView(view: RecordView, source: Dataset, i18n: I18n): ShownView {
  const dataset = view.project?.(source, i18n) ?? source;
  return {
    title: view.title,
    coverage: view.coverage,
    dataset,
    resolved: resolvePlan(view.plan ?? defaultPlan(dataset), dataset),
  };
}
