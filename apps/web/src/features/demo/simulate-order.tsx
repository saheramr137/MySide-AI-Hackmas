import { OrdersResponseSchema, type Order } from "@myside/contracts";
import { incomingOrder } from "@myside/contracts/fixtures";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, PackagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMe } from "@/features/session/session";
import { useActionId } from "@/hooks/use-action-id";
import { useI18n } from "@/i18n/i18n";
import { apiPost } from "@/lib/api-client";
import { ordersQuery, viewQuery } from "@/lib/queries";

/** In a demonstration nobody orders anything, so the visitor can let an order arrive and see what happens to the views. */
export function SimulateOrder({ orders }: { orders: readonly Order[] }) {
  const { t } = useI18n();
  const { demo } = useMe();
  const queryClient = useQueryClient();
  const actionId = useActionId();
  const { recordsVersion } = queryClient.getQueryData(ordersQuery.queryKey) ?? {};
  const arrive = useMutation({
    mutationFn: () =>
      apiPost("/api/demo/order", { actionId: actionId({ recordsVersion }) }, OrdersResponseSchema),
    onSuccess: async (response) => {
      await queryClient.cancelQueries({ queryKey: ordersQuery.queryKey });
      queryClient.setQueryData(ordersQuery.queryKey, response);
      await queryClient.invalidateQueries({ queryKey: viewQuery("orders").queryKey });
    },
  });
  if (!demo || orders.some(({ id }) => id === incomingOrder.id)) return null;

  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-4">
      <Button variant="outline" disabled={arrive.isPending} onClick={() => arrive.mutate()}>
        <PackagePlus aria-hidden />
        {t.demo.order.action}
      </Button>
      {arrive.isError ? (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t.demo.order.failed}
        </p>
      ) : (
        <p className="min-w-0 flex-1 basis-56 text-sm text-pretty text-muted-foreground">
          {t.demo.order.hint}
        </p>
      )}
    </div>
  );
}
