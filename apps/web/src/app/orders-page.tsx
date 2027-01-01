import { sumQuantity } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { ordersToDataset } from "@/adapters/orders";
import { CompleteBatch } from "@/features/batches/complete-batch";
import { SimulateOrder } from "@/features/demo/simulate-order";
import { ExchangeLinks } from "@/features/exchange/exchange-links";
import { DeadlineBrief } from "@/features/orders/deadline-brief";
import { NewOrders, useNewOrders } from "@/features/orders/new-orders";
import { NewlyCompleted, useNewlyCompleted } from "@/features/orders/newly-completed";
import { useMe } from "@/features/session/session";
import { useI18n } from "@/i18n/i18n";
import { ordersQuery, viewQuery } from "@/lib/queries";
import { DatasetPage } from "./dataset-page";
import { PendingPage } from "./pending-page";

export function OrdersPage() {
  const i18n = useI18n();
  const { permissions } = useMe();
  const orders = useQuery(ordersQuery);
  const view = useQuery(viewQuery("orders"));
  const completed = useNewlyCompleted(orders.data?.orders);
  const arrived = useNewOrders(orders.data?.orders);

  if (!orders.data || !view.data) {
    return <PendingPage text={i18n.t.orders} queries={[orders, view]} />;
  }

  const { current, recordsVersion } = view.data;
  const batches = current?.data.source === "trays" ? current.data.trays : [];
  const completeBatch = (recordId: string) => {
    const batch = batches.find(({ number }) => String(number) === recordId);
    return (
      batch && (
        <CompleteBatch
          key={recordsVersion}
          batch={{
            expectedRecordsVersion: recordsVersion,
            capacity: batch.capacity,
            trayNumber: batch.number,
          }}
          units={sumQuantity(batch.portions)}
          // The button that was used goes away with its batch.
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
          <DeadlineBrief orders={orders.data.orders} clock={orders.data.demoClock} />
          <NewOrders
            arrived={arrived}
            simulation={
              recordsVersion >= orders.data.recordsVersion ? (current?.simulation ?? null) : null
            }
          />
          <NewlyCompleted completed={completed} />
          <SimulateOrder orders={orders.data.orders} />
        </>
      }
      links={<ExchangeLinks />}
      offline={orders.isError || view.isError}
      renderAction={
        permissions.includes("trays.complete") && batches.length > 0 ? completeBatch : undefined
      }
    />
  );
}
