import type { PersonalPreference } from "@myside/contracts";
import type { Messages } from "@/i18n/en";

/** A remembered choice in plain words, such as "cards" or "urgent first". */
export function describePreference(preference: PersonalPreference, t: Messages): string {
  if (preference.key === "layout") return t.view.components[preference.layout];
  const { sort } = preference;
  const [ascending, descending] = {
    priority: [t.tasks.urgentFirst, t.tasks.urgentLast],
    pickup: [t.orders.earliestFirst, t.orders.latestFirst],
    baked: [t.orders.fewestLeftFirst, t.orders.mostLeftFirst],
    filled: [t.batches.fullestFirst, t.batches.emptiestFirst],
  }[sort.field] as [string, string];
  return sort.direction === "asc" ? ascending : descending;
}
