import { OrdersResponseSchema } from "@myside/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useActionId } from "@/hooks/use-action-id";
import { useI18n } from "@/i18n/i18n";
import { apiPost } from "@/lib/api-client";
import { ordersQuery, tasksQuery } from "@/lib/queries";

/** Returns the made-up records to their start, for everyone. Asked for twice, because others may be at work. */
export function ResetDemo() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const actionId = useActionId();
  const [isAsking, setIsAsking] = useState(false);
  const [resets, setResets] = useState(0);
  const start = useRef<HTMLButtonElement>(null);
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

  return (
    <div className="flex flex-col gap-2">
      <h2 className="font-semibold">{t.settings.reset.title}</h2>
      <p className="text-sm text-muted-foreground">{t.settings.reset.hint}</p>
      <div className="mt-1 flex flex-wrap gap-2">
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
      <div aria-live="polite" className="text-sm empty:hidden">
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
