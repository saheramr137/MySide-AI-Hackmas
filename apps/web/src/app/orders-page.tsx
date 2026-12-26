import { OrdersResponseSchema } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { ordersToDataset } from "@/adapters/orders";
import { createSampleAgent } from "@/features/agent/sample/sample-agent";
import { PickupBrief } from "@/features/orders/pickup-brief";
import { WorkspacePending } from "@/features/workspace/workspace-pending";
import { useI18n } from "@/i18n/i18n";
import { apiRequest } from "@/lib/api-client";
import { AppShell } from "./app-shell";
import { DatasetPage } from "./dataset-page";

export function OrdersPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const query = useQuery({
    queryKey: ["orders"],
    queryFn: ({ signal }) => apiRequest("/api/orders", OrdersResponseSchema, { signal }),
  });

  if (query.data) {
    const { orders, demoClock } = query.data;
    return (
      <DatasetPage
        workspace="orders"
        dataset={ordersToDataset(orders, demoClock, i18n)}
        brief={<PickupBrief orders={orders} clock={demoClock} />}
        agent={createSampleAgent("orders", i18n)}
      />
    );
  }

  return (
    <AppShell title={t.orders.label} agent={null} agentSheet={null}>
      <WorkspacePending
        title={t.orders.label}
        status={query.isError ? t.orders.failed : t.orders.loading}
        failure={
          query.isError
            ? { retry: () => void query.refetch(), retrying: query.isFetching }
            : undefined
        }
      />
    </AppShell>
  );
}
