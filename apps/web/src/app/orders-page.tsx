import { sumQuantity } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { ordersToDataset } from "@/adapters/orders";
import { SimulateOrder } from "@/features/demo/simulate-order";
import { ExchangeLinks } from "@/features/exchange/exchange-links";
import { NewOrders, useNewOrders } from "@/features/orders/new-orders";
import { NewlyBaked, useNewlyBaked } from "@/features/orders/newly-baked";
import { PickupBrief } from "@/features/orders/pickup-brief";
import { useMe } from "@/features/session/session";
import { CompleteTray } from "@/features/trays/complete-tray";
import { useI18n } from "@/i18n/i18n";
import { ordersQuery, viewQuery } from "@/lib/queries";
import { DatasetPage } from "./dataset-page";
import { PendingPage } from "./pending-page";

export function OrdersPage() {
  const i18n = useI18n();
  const { permissions } = useMe();
  const orders = useQuery(ordersQuery);
  const view = useQuery(viewQuery("orders"));
  const baked = useNewlyBaked(orders.data?.orders);
  const arrived = useNewOrders(orders.data?.orders);

  if (!orders.data || !view.data) {
    return <PendingPage text={i18n.t.orders} queries={[orders, view]} />;
  }

  const { current, recordsVersion } = view.data;
  const trays = current?.data.source === "trays" ? current.data.trays : [];
  const completeTray = (recordId: string) => {
    const tray = trays.find(({ number }) => String(number) === recordId);
    return (
      tray && (
        <CompleteTray
          key={recordsVersion}
          tray={{
            expectedRecordsVersion: recordsVersion,
            capacity: tray.capacity,
            trayNumber: tray.number,
          }}
          cookies={sumQuantity(tray.portions)}
          // The button that was used goes away with its tray.
          onCompleted={() => document.getElementById("workspace-title")?.focus()}
        />
      )
    );
  };

  return (
    <DatasetPage
      view={view.data}
      dataset={ordersToDataset(orders.data.orders, orders.data.demoClock, i18n)}
      brief={
        <>
          <PickupBrief orders={orders.data.orders} clock={orders.data.demoClock} />
          <NewOrders
            arrived={arrived}
            simulation={
              recordsVersion >= orders.data.recordsVersion ? (current?.simulation ?? null) : null
            }
          />
          <NewlyBaked baked={baked} />
          <SimulateOrder orders={orders.data.orders} />
        </>
      }
      links={<ExchangeLinks />}
      offline={orders.isError || view.isError}
      renderAction={
        permissions.includes("trays.complete") && trays.length > 0 ? completeTray : undefined
      }
    />
  );
}
