import type { Order } from "@myside/contracts";
import type { Dataset } from "@/features/renderer/dataset";
import type { I18n } from "@/i18n/i18n";
import { dueField, dueValue } from "./due";

export function ordersToDataset(
  orders: readonly Readonly<Order>[],
  clock: string,
  { t }: Pick<I18n, "t">,
): Dataset {
  return {
    id: "orders",
    label: t.orders.label,
    titleLabel: t.orders.record,
    emptyMessage: t.orders.empty,
    fields: [
      dueField(t),
      {
        key: "baked",
        label: t.orders.completed,
        sortLabels: { asc: t.orders.fewestLeftFirst, desc: t.orders.mostLeftFirst },
      },
    ],
    records: orders.map((order) => ({
      id: order.id,
      title: order.customer,
      emphasized: false,
      values: {
        pickup: dueValue(order.pickupTime, clock),
        baked: { kind: "progress", done: order.completed, total: order.quantity },
      },
    })),
  };
}
