import { MemoryCopyResponseSchema, type MemoryCopyResponse } from "@myside/contracts";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n/i18n";
import { apiRequest } from "@/lib/api-client";

const copyQuery = queryOptions({
  queryKey: ["memory-copy"],
  queryFn: ({ signal }) => apiRequest("/api/memory/copy", MemoryCopyResponseSchema, { signal }),
});

/** Whether the texts of conditions may be copied to a service that searches them. Only where there is one, and off until the person turns it on. */
export function SearchCopy() {
  const { t, formatNumber } = useI18n();
  const words = t.focus.memory.copy;
  const client = useQueryClient();
  const status = useQuery(copyQuery).data;
  const change = useMutation({
    mutationFn: (isAllowed: boolean) =>
      apiRequest("/api/memory/copy", MemoryCopyResponseSchema, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isAllowed }),
      }),
    onSuccess: (next: MemoryCopyResponse) => client.setQueryData(copyQuery.queryKey, next),
  });
  if (!status || (!status.isOffered && !status.isAllowed && status.removing === 0)) return null;
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border p-4">
      <Switch
        label={words.title}
        hint={words.help}
        checked={status.isAllowed}
        disabled={change.isPending}
        onChange={(isOn) => change.mutate(isOn)}
      />
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {status.removing > 0 && words.removing(formatNumber(status.removing))}
      </p>
      {change.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t.focus.known.failed}
        </p>
      )}
    </div>
  );
}
