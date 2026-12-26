import { HealthResponseSchema } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api-client";

export function SystemStatus() {
  const health = useQuery({
    queryKey: ["health"],
    queryFn: ({ signal }) => apiRequest("/api/health", HealthResponseSchema, { signal }),
  });

  return (
    <div className="flex min-h-9 items-center gap-3 text-sm">
      <p role="status" className="flex items-center gap-2">
        {health.isFetching ? (
          <>
            <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
            Connecting to the API…
          </>
        ) : health.isError ? (
          <>
            <CircleAlert aria-hidden className="size-4 text-destructive" />
            The API is unreachable
          </>
        ) : (
          <>
            <CircleCheck aria-hidden className="size-4" />
            API connected
          </>
        )}
      </p>
      {health.isError && !health.isFetching && (
        <Button variant="outline" size="sm" onClick={() => void health.refetch()}>
          Try again
        </Button>
      )}
    </div>
  );
}
