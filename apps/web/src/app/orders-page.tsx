import { OrdersResponseSchema } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { ordersToDataset } from "@/adapters/orders";
import { AgentPanel } from "@/features/agent/agent-panel";
import type { RenderPlan } from "@/features/renderer/render-plan";
import { WorkspacePending } from "@/features/workspace/workspace-pending";
import { apiRequest } from "@/lib/api-client";
import { AppShell } from "./app-shell";
import { DatasetPage } from "./dataset-page";

const largestFirstCards: RenderPlan = {
  component: "cards",
  fields: ["pickup", "baked"],
  sort: { field: "baked", direction: "desc" },
};

export function OrdersPage() {
  const orders = useQuery({
    queryKey: ["orders"],
    queryFn: ({ signal }) => apiRequest("/api/orders", OrdersResponseSchema, { signal }),
    select: (response) => ordersToDataset(response.orders),
  });

  if (orders.data) return <DatasetPage dataset={orders.data} alternative={largestFirstCards} />;

  return (
    <AppShell
      title="Orders"
      agent={<AgentPanel suggestion={null} isPreviewing={false} />}
      agentSheet={null}
    >
      <WorkspacePending
        title="Orders"
        failure={
          orders.isError
            ? { retry: () => void orders.refetch(), retrying: orders.isFetching }
            : undefined
        }
      />
    </AppShell>
  );
}
