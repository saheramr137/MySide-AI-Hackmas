import { sumQuantity, type OrderPortion, type Tray } from "@myside/contracts";
import type { Dataset, SlotGroup } from "@/features/renderer/dataset";
import type { I18n } from "@/i18n/i18n";
import { dueField, dueValue } from "./due";

/**
 * Presents batches that the server has already allocated and filtered. It decides nothing itself.
 * `roster` is the IDs of all orders, finished ones too, so that an order keeps its color as others finish.
 */
export function batchesToDataset(
  batches: readonly Tray[],
  hidden: readonly OrderPortion[],
  roster: readonly string[],
  clock: string,
  { t, formatNumber }: Pick<I18n, "t" | "formatNumber">,
): Dataset {
  const orderIds = [
    ...new Set([
      ...roster,
      ...[...batches.flatMap((batch) => batch.portions), ...hidden].map((p) => p.orderId),
    ]),
  ];
  const group = (portion: OrderPortion): SlotGroup => ({
    label: portion.customer,
    count: portion.quantity,
    series: orderIds.indexOf(portion.orderId),
  });
  const earliest = (portions: readonly OrderPortion[]) =>
    portions.map((portion) => portion.pickupTime).toSorted()[0];

  return {
    id: "trays",
    label: t.batches.label,
    titleLabel: t.batches.record,
    emptyMessage: t.batches.empty,
    fields: [
      { key: "contents", label: t.batches.contents },
      {
        key: "filled",
        label: t.batches.filled,
        sortLabels: { asc: t.batches.fullestFirst, desc: t.batches.emptiestFirst },
      },
      dueField(t),
    ],
    records: batches.map(({ number, capacity, portions }) => {
      const due = earliest(portions);
      return {
        id: String(number),
        title: t.batches.name(formatNumber(number)),
        emphasized: false,
        values: {
          contents: { kind: "slots", capacity, groups: portions.map(group) },
          filled: { kind: "progress", done: sumQuantity(portions), total: capacity },
          ...(due && { pickup: dueValue(due, clock) }),
        },
      };
    }),
    omitted: hidden.map((portion) => ({
      id: `hidden-${portion.orderId}`,
      title: t.batches.portion(portion.customer),
      emphasized: false,
      values: {
        contents: { kind: "slots", capacity: portion.quantity, groups: [group(portion)] },
        pickup: dueValue(portion.pickupTime, clock),
      },
    })),
  };
}
