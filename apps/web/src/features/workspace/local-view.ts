import type { Task } from "@myside/contracts";

/**
 * TEMPORARY local view configuration for MS-D01-01. It exists only in the browser and is not a
 * proposal for the ViewSpec contract, which replaces it in MS-D01-02.
 */
export interface LocalView {
  layout: "table" | "cards";
  order: "original" | "urgent-first";
}

export const originalView: LocalView = { layout: "table", order: "original" };
export const urgentCardsView: LocalView = { layout: "cards", order: "urgent-first" };

/** Returns a new array. The input order is never changed, so cancelling can always restore it. */
export function arrangeTasks(
  tasks: readonly Readonly<Task>[],
  order: LocalView["order"],
): readonly Readonly<Task>[] {
  if (order === "original") return tasks;
  const rank = (task: Readonly<Task>) => (task.priority === "urgent" ? 0 : 1);
  return tasks.toSorted((a, b) => rank(a) - rank(b));
}

/** The view in plain words, e.g. "cards with urgent tasks first". */
export function describeView({ layout, order }: LocalView): string {
  const shape = layout === "table" ? "a table" : "cards";
  return order === "original"
    ? `${shape} in the original order`
    : `${shape} with urgent tasks first`;
}
