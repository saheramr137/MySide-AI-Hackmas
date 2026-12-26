import { OrdersResponseSchema } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { ordersToDataset } from "@/adapters/orders";
import { createSampleAgent } from "@/features/agent/sample/sample-agent";
import { WorkspacePending } from "@/features/workspace/workspace-pending";
import { useI18n } from "@/i18n/i18n";
import { apiRequest } from "@/lib/api-client";
import { AppShell } from "./app-shell";
import { DatasetPage } from "./dataset-page";

export function OrdersPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const orders = useQuery({
    queryKey: ["orders"],
    queryFn: ({ signal }) => apiRequest("/api/orders", OrdersResponseSchema, { signal }),
    select: (response) => ordersToDataset(response.orders, t),
  });

  if (orders.data) {
    return <DatasetPage dataset={orders.data} agent={createSampleAgent("orders", i18n)} />;
  }

  return (
    <AppShell title={t.orders.label} agent={null} agentSheet={null}>
      <WorkspacePending
        title={t.orders.label}
        status={orders.isError ? t.orders.failed : t.orders.loading}
        failure={
          orders.isError
            ? { retry: () => void orders.refetch(), retrying: orders.isFetching }
            : undefined
        }
      />
    </AppShell>
  );
}
