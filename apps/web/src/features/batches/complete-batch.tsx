import {
  CompleteTrayResponseSchema,
  type CompleteTrayRequest,
  type CompleteTrayResponse,
} from "@myside/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ListChecks } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useActionId } from "@/hooks/use-action-id";
import { useI18n } from "@/i18n/i18n";
import { apiPost, hasCode } from "@/lib/api-client";
import { ordersQuery, viewQuery } from "@/lib/queries";

interface CompleteBatchProps {
  batch: Omit<CompleteTrayRequest, "actionId">;
  units: number;
  onCompleted: (result: CompleteTrayResponse) => void;
}

/**
 * Records a finished batch in the shared orders. The address and the contract call it a tray. It cannot be undone, so it asks once more. Unlike anything
 * the agent does, it changes the records and not a view. Key it by records version: when the orders
 * change, a batch with the same number is a different batch.
 */
export function CompleteBatch({ batch, units, onCompleted }: CompleteBatchProps) {
  const { t, formatNumber } = useI18n();
  const queryClient = useQueryClient();
  const actionId = useActionId();
  const [confirming, setConfirming] = useState(false);
  const [declined, setDeclined] = useState(false);

  const complete = useMutation({
    mutationFn: () =>
      apiPost(
        "/api/trays/complete",
        { actionId: actionId(batch), ...batch },
        CompleteTrayResponseSchema,
      ),
    onSuccess: async (result) => {
      await queryClient.cancelQueries({ queryKey: ordersQuery.queryKey });
      queryClient.setQueryData(ordersQuery.queryKey, result.orders);
      onCompleted(result);
      await queryClient.invalidateQueries({ queryKey: viewQuery("orders").queryKey });
    },
    onError: async (error) => {
      if (!hasCode(error, "STALE_VERSION", "NOT_FOUND")) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ordersQuery.queryKey }),
        queryClient.invalidateQueries({ queryKey: viewQuery("orders").queryKey }),
      ]);
    },
  });

  if (!confirming) {
    return (
      <Button
        variant="outline"
        className="w-full"
        // Declining removes the button that was used, so focus returns to where it started.
        autoFocus={declined}
        onClick={() => setConfirming(true)}
      >
        <ListChecks aria-hidden />
        {t.batches.markCompleted}
      </Button>
    );
  }
  return (
    <div role="group" aria-label={t.batches.markCompleted} className="flex flex-col gap-2">
      <p className="text-sm">{t.batches.confirmCompleted(t.units.units(units, formatNumber))}</p>
      <div className="flex flex-wrap gap-2 *:flex-1">
        <Button autoFocus disabled={complete.isPending} onClick={() => complete.mutate()}>
          <Check aria-hidden />
          {t.batches.confirm}
        </Button>
        <Button
          variant="outline"
          disabled={complete.isPending}
          onClick={() => {
            setDeclined(true);
            setConfirming(false);
          }}
        >
          {t.batches.notYet}
        </Button>
      </div>
      {complete.isError && (
        <p role="alert" className="text-sm text-destructive">
          {hasCode(complete.error, "STALE_VERSION", "NOT_FOUND")
            ? t.batches.changed
            : t.batches.failed}
        </p>
      )}
    </div>
  );
}
