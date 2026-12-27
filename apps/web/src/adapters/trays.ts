import { sumQuantity, type OrderPortion, type Tray } from "@myside/contracts";
import type { Dataset, SlotGroup } from "@/features/renderer/dataset";
import type { I18n } from "@/i18n/i18n";
import { pickupField, pickupValue } from "./pickup";

/**
 * Presents trays that the server has already allocated and filtered. It decides nothing itself.
 * `roster` is the IDs of all orders, finished ones too, so that an order keeps its color as others finish.
 */
export function traysToDataset(
  trays: readonly Tray[],
  hidden: readonly OrderPortion[],
  roster: readonly string[],
  clock: string,
  { t, formatNumber }: Pick<I18n, "t" | "formatNumber">,
): Dataset {
  const orderIds = [
    ...new Set([
      ...roster,
      ...[...trays.flatMap((tray) => tray.portions), ...hidden].map((p) => p.orderId),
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
    label: t.trays.label,
    titleLabel: t.trays.record,
    emptyMessage: t.trays.empty,
    fields: [
      { key: "contents", label: t.trays.contents },
      {
        key: "filled",
        label: t.trays.filled,
        sortLabels: { asc: t.trays.fullestFirst, desc: t.trays.emptiestFirst },
      },
      pickupField(t),
    ],
    records: trays.map(({ number, capacity, portions }) => {
      const pickup = earliest(portions);
      return {
        id: String(number),
        title: t.trays.name(formatNumber(number)),
        emphasized: false,
        values: {
          contents: { kind: "slots", capacity, groups: portions.map(group) },
          filled: { kind: "progress", done: sumQuantity(portions), total: capacity },
          ...(pickup && { pickup: pickupValue(pickup, clock) }),
        },
      };
    }),
    omitted: hidden.map((portion) => ({
      id: `hidden-${portion.orderId}`,
      title: t.trays.portion(portion.customer),
      emphasized: false,
      values: {
        contents: { kind: "slots", capacity: portion.quantity, groups: [group(portion)] },
        pickup: pickupValue(portion.pickupTime, clock),
      },
    })),
  };
}
