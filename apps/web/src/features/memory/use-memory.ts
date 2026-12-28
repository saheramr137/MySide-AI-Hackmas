import {
  MemoriesResponseSchema,
  type DecideMemoryRequest,
  type MemoriesResponse,
  type MemorySuggestion,
} from "@myside/contracts";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useActionId } from "@/hooks/use-action-id";
import { apiPost, hasCode } from "@/lib/api-client";
import { memoriesQuery, preferencesQuery, viewQuery } from "@/lib/queries";

type Decision = DecideMemoryRequest["decision"];

/**
 * Decides about a suggestion, apart from any view. The decision is kept with the person's data and not in the
 * component, because the conversation closes and opens again on a small screen.
 */
export function useDecideMemory({ suggestionId, changes }: MemorySuggestion) {
  const queryClient = useQueryClient();
  const actionId = useActionId();
  const queryKey = ["memory-decision", suggestionId];
  const decided = useQuery<Decision>({ queryKey, queryFn: skipToken, gcTime: Infinity }).data;
  const decide = useMutation({
    mutationFn: (decision: Decision) => {
      const request = { suggestionId, decision };
      return apiPost(
        "/api/memory/decide",
        { ...request, actionId: actionId(request) },
        MemoriesResponseSchema,
      );
    },
    onSuccess: async (response, decision) => {
      queryClient.setQueryData(queryKey, decision);
      queryClient.setQueryData(memoriesQuery.queryKey, response);
      if (decision === "confirm" && changes.some(({ action }) => action === "set")) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: preferencesQuery.queryKey }),
          queryClient.invalidateQueries({ queryKey: viewQuery("orders").queryKey }),
        ]);
      }
    },
  });
  return {
    decided,
    isDeciding: decide.isPending,
    /** It cannot be decided any more: something has changed, or it is too old. */
    isGone: hasCode(decide.error, "STALE_VERSION", "PREVIEW_EXPIRED", "NOT_FOUND"),
    failed: decide.isError,
    decide: decide.mutate,
  };
}

export function useForgetMemory({ id, version }: MemoriesResponse["memories"][number]) {
  const queryClient = useQueryClient();
  const actionId = useActionId();
  return useMutation({
    mutationFn: () => {
      const request = { id, expectedVersion: version };
      return apiPost(
        "/api/memory/forget",
        { ...request, actionId: actionId(request) },
        MemoriesResponseSchema,
      );
    },
    onSuccess: (response) => queryClient.setQueryData(memoriesQuery.queryKey, response),
    onError: () => queryClient.invalidateQueries({ queryKey: memoriesQuery.queryKey }),
  });
}
