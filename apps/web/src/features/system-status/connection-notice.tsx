import { HealthResponseSchema } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api-client";

/** Silent while the server is reachable; otherwise says so and offers a retry. */
export function ConnectionNotice() {
  const health = useQuery({
    queryKey: ["health"],
    queryFn: ({ signal }) => apiRequest("/api/health", HealthResponseSchema, { signal }),
  });

  return (
    <div role="alert">
      {health.isError && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-card px-5 py-3 text-sm">
          <p className="flex items-center gap-2">
            <CircleAlert aria-hidden className="size-4 shrink-0 text-destructive" />
            MySide can't reach the server. You can keep viewing your tasks.
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={health.isFetching}
            onClick={() => void health.refetch()}
          >
            {health.isFetching ? "Trying…" : "Try again"}
          </Button>
        </div>
      )}
    </div>
  );
}
