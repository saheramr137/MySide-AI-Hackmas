import type { Order } from "@myside/contracts";
import type { Dataset } from "@/features/renderer/dataset";

export function ordersToDataset(orders: readonly Readonly<Order>[]): Dataset {
  return {
    id: "orders",
    label: "Orders",
    titleLabel: "Customer",
    emptyMessage: "There are no open orders.",
    fields: [
      {
        key: "pickup",
        label: "Pickup",
        sortLabels: { asc: "earliest pickup first", desc: "latest pickup first" },
      },
      {
        key: "baked",
        label: "Baked",
        sortLabels: { asc: "fewest left to bake first", desc: "most left to bake first" },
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
