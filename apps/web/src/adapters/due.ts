import { minutesUntil, URGENT_PICKUP_MINUTES } from "@myside/contracts";
import type { FieldDefinition, FieldValue } from "@/features/renderer/dataset";
import type { Messages } from "@/i18n/en";

/** A deadline is urgent by the same rule that decides whether hiding it is allowed. */
export function dueValue(pickupTime: string, clock: string): FieldValue {
  const minutesLeft = minutesUntil(pickupTime, clock);
  return {
    kind: "time",
    value: pickupTime,
    minutesLeft,
    tone: minutesLeft <= URGENT_PICKUP_MINUTES ? "attention" : "neutral",
  };
}

export const dueField = ({ orders: t }: Messages): FieldDefinition => ({
  key: "pickup",
  label: t.due,
  sortLabels: { asc: t.earliestFirst, desc: t.latestFirst },
});
