import {
  ExploreResponseSchema,
  FocusListSchema,
  FocusResponseSchema,
  HomeResponseSchema,
  ProposeFocusResponseSchema,
  type ChangeFocusRequest,
  type ClearFocusRequest,
  type ConfirmFocusRequest,
  type CoverageFocusRequest,
  type ExploreRequest,
  type ExploreResponse,
  type FocusContent,
  type FocusResponse,
  type FocusView,
} from "@myside/contracts";
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { z } from "zod";
import { apiPost, apiRequest, hasCode } from "@/lib/api-client";
import { withViewTransition } from "@/lib/view-transition";

const retry = (failures: number, error: Error) => failures < 1 && !hasCode(error, "NOT_FOUND");
const addressOf = (datasetId: string, end = "") =>
  `/api/datasets/${encodeURIComponent(datasetId)}/focus${end}` as const;
const sending = (method: "PUT" | "PATCH" | "POST", body: object) => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

/** What is remembered for this dataset, and the page that follows from it. Read again whenever somebody comes back to it. */
export const focusQuery = (datasetId: string, now: string | null = null) =>
  queryOptions({
    // `now` is a situation that the person is in. Its page stands beside the usual one, which is there again at once.
    queryKey: ["focus", datasetId, ...(now === null ? [] : ["now", now])],
    retry,
    queryFn: ({ signal }) =>
      apiRequest(
        addressOf(datasetId, now === null ? "" : `?now=${encodeURIComponent(now)}`),
        FocusResponseSchema,
        { signal },
      ),
  });

export const focusListQuery = queryOptions({
  queryKey: ["focus"],
  queryFn: ({ signal }) => apiRequest("/api/focus", FocusListSchema, { signal }),
});

/** Puts a new page in the place of the one before, as one movement. */
function useArrival(datasetId: string) {
  const client = useQueryClient();
  return (response: FocusResponse, then?: () => void) => {
    withViewTransition(() => {
      client.setQueryData(focusQuery(datasetId).queryKey, response);
      then?.();
    });
    void client.invalidateQueries({ queryKey: ["focus", datasetId, "now"] });
    void client.invalidateQueries({ queryKey: focusListQuery.queryKey, exact: true });
  };
}

/** Keeps what the person has left in a proposal. The page changes with the answer. */
export function useConfirmFocus(datasetId: string, onDone: () => void) {
  const arrive = useArrival(datasetId);
  return useMutation({
    mutationFn: (request: ConfirmFocusRequest) =>
      apiPost(addressOf(datasetId, "/confirm"), request, FocusResponseSchema),
    onSuccess: (response: FocusResponse) => arrive(response, onDone),
  });
}
/** The page as it would be. Nothing is stored, here or on the server. */
export const usePreviewFocus = (datasetId: string) =>
  useMutation({
    mutationFn: (request: ConfirmFocusRequest) =>
      apiPost(addressOf(datasetId, "/preview"), request, FocusResponseSchema),
  });
/** Turns what was filled in by hand into a proposal like any other. */
export const useProposeFocus = (datasetId: string) =>
  useMutation({
    mutationFn: (request: { contents: FocusContent[]; conversationId?: string }) =>
      apiPost(addressOf(datasetId, "/propose"), request, ProposeFocusResponseSchema),
  });

/** The composition to begin with, or null for the original one. */
export function useKeepLayout(datasetId: string) {
  const arrive = useArrival(datasetId);
  return useMutation({
    mutationFn: (view: FocusView | null) =>
      apiRequest(addressOf(datasetId, "/layout"), FocusResponseSchema, sending("PUT", { view })),
    onSuccess: (response) => arrive(response),
  });
}
export function useKeepCoverage(datasetId: string) {
  const arrive = useArrival(datasetId);
  return useMutation({
    mutationFn: (request: CoverageFocusRequest) =>
      apiRequest(addressOf(datasetId, "/coverage"), FocusResponseSchema, sending("PUT", request)),
    onSuccess: (response) => arrive(response),
  });
}
/** The person has seen this version. What is new is shown until they leave the page, so nothing is read again. */
export const useSeeFocus = (datasetId: string) =>
  useMutation({
    mutationFn: (version: number) =>
      apiRequest(addressOf(datasetId, "/seen"), z.undefined(), sending("POST", { version })),
  });

type Of<View extends ExploreRequest["view"]> = Extract<ExploreRequest, { view: View }>;
/**
 * One composition calculated in another way, for now only. What was there before stays in sight until it has come. Null asks for nothing.
 */
export function useExplore<View extends ExploreRequest["view"]>(
  datasetId: string,
  version: number,
  request: Of<View> | null,
) {
  return useQuery({
    queryKey: ["focus-explore", datasetId, version, request],
    enabled: request !== null,
    retry,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) =>
      (await apiPost(
        addressOf(datasetId, "/explore"),
        request ?? {},
        ExploreResponseSchema,
        signal,
      )) as Extract<ExploreResponse, { view: View }>,
  });
}

export const askHome = (text: string, signal: AbortSignal) =>
  apiPost("/api/focus/start", { text }, HomeResponseSchema, signal);

function useRefresh() {
  const client = useQueryClient();
  return async () => {
    // What was calculated with a rule that is gone must not come back.
    client.removeQueries({ queryKey: ["focus-explore"] });
    await client.invalidateQueries({ queryKey: focusListQuery.queryKey });
  };
}
export function useChangeFocus(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (request: ChangeFocusRequest) =>
      apiRequest(`/api/focus/${encodeURIComponent(id)}`, z.undefined(), sending("PATCH", request)),
    onSuccess: refresh,
  });
}
export function useForgetFocus(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async () => {
      try {
        await apiRequest(`/api/focus/${encodeURIComponent(id)}`, z.undefined(), {
          method: "DELETE",
        });
      } catch (error) {
        // It is gone, which is what was wanted.
        if (!hasCode(error, "NOT_FOUND")) throw error;
      }
    },
    onSuccess: refresh,
  });
}
export function useClearFocus() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (request: ClearFocusRequest) =>
      apiRequest("/api/focus/clear", z.undefined(), sending("POST", request)),
    onSuccess: refresh,
  });
}
