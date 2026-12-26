import { URGENT_PICKUP_MINUTES } from "@myside/contracts";
import type { FieldDefinition, FieldValue } from "@/features/renderer/dataset";
import type { Messages } from "@/i18n/en";
import { minutesUntil } from "@/lib/clock";

/** Pickups are urgent by the same rule that decides whether hiding them is allowed. */
export function pickupValue(pickupTime: string, clock: string): FieldValue {
  const minutesLeft = minutesUntil(pickupTime, clock);
  return {
    kind: "time",
    value: pickupTime,
    minutesLeft,
    tone: minutesLeft <= URGENT_PICKUP_MINUTES ? "attention" : "neutral",
  };
}

export const pickupField = ({ orders: t }: Messages): FieldDefinition => ({
  key: "pickup",
  label: t.pickup,
  sortLabels: { asc: t.earliestFirst, desc: t.latestFirst },
});
