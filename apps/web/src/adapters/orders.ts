import type { Order } from "@myside/contracts";
import type { Dataset } from "@/features/renderer/dataset";
import type { Messages } from "@/i18n/en";

export function ordersToDataset(
  orders: readonly Readonly<Order>[],
  { orders: t }: Messages,
): Dataset {
  return {
    id: "orders",
    label: t.label,
    titleLabel: t.record,
    emptyMessage: t.empty,
    fields: [
      {
        key: "pickup",
        label: t.pickup,
        sortLabels: { asc: t.earliestFirst, desc: t.latestFirst },
      },
      {
        key: "baked",
        label: t.baked,
        sortLabels: { asc: t.fewestLeftFirst, desc: t.mostLeftFirst },
      },
    ],
    records: orders.map((order) => ({
      id: order.id,
      title: order.customer,
      emphasized: false,
      values: {
        pickup: { kind: "time", value: order.pickupTime },
        baked: { kind: "progress", done: order.completed, total: order.quantity },
      },
    })),
  };
}
