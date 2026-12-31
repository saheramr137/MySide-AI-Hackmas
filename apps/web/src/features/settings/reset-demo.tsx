import { OrdersResponseSchema } from "@myside/contracts";
import { isExampleOrder } from "@myside/contracts/fixtures";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, PackageCheck, RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useActionId } from "@/hooks/use-action-id";
import { useI18n } from "@/i18n/i18n";
import { apiPost, hasCode } from "@/lib/api-client";
import { ordersQuery, tasksQuery } from "@/lib/queries";

/** Returns the made-up records, which everyone shares, to their start. Asked for twice, because others may be at work. */
export function ResetDemo() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const actionId = useActionId();
  const [isAsking, setIsAsking] = useState(false);
  const [resets, setResets] = useState(0);
  const start = useRef<HTMLButtonElement>(null);
  const orders = useQuery(ordersQuery).data?.orders;
  const reset = useMutation({
    // A retry repeats the same reset. Only the next one gets a new ID.
    mutationFn: () =>
      apiPost("/api/demo/reset", { actionId: actionId({ resets }) }, OrdersResponseSchema),
    onSuccess: async (orders) => {
      setResets((count) => count + 1);
      setIsAsking(false);
      queryClient.setQueryData(ordersQuery.queryKey, orders);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: tasksQuery.queryKey }),
        queryClient.invalidateQueries({ queryKey: ["view"] }),
      ]);
    },
  });
  // Said before anyone tries. The server decides, because an order can arrive at any moment.
  const isProtected =
    orders?.some((order) => !isExampleOrder(order)) || hasCode(reset.error, "RECORDS_PROTECTED");

  if (isProtected) {
    return (
      <div className="flex flex-col gap-3">
        <h2 className="heading-section">{t.settings.reset.title}</h2>
        <div role="status">
          <Notice icon={PackageCheck} title={t.settings.reset.protected}>
            <p>{t.settings.reset.protectedHelp}</p>
          </Notice>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="heading-section">{t.settings.reset.title}</h2>
        <p className="text-sm text-pretty text-muted-foreground">{t.settings.reset.hint}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {isAsking ? (
          <>
            <Button autoFocus disabled={reset.isPending} onClick={() => reset.mutate()}>
              {t.settings.reset.confirm}
            </Button>
            <Button
              variant="outline"
              disabled={reset.isPending}
              onClick={() => {
                reset.reset();
                setIsAsking(false);
              }}
            >
              {t.settings.reset.cancel}
            </Button>
          </>
        ) : (
          <Button
            ref={start}
            variant="outline"
            onClick={() => {
              reset.reset();
              setIsAsking(true);
            }}
          >
            <RotateCcw aria-hidden />
            {t.settings.reset.start}
          </Button>
        )}
      </div>
      <div aria-live="polite" className="basis-full text-sm empty:hidden">
        {reset.isError ? (
          <p className="flex items-start gap-1.5 text-destructive">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t.settings.reset.failed}
          </p>
        ) : (
          reset.isSuccess && <p className="text-safe">{t.settings.reset.done}</p>
        )}
      </div>
    </div>
  );
}
