import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { apiPost, apiRequest, hasCode } from "@/lib/api-client";
import {
  DatasetDetailSchema,
  DatasetListResponseSchema,
  DatasetSummarySchema,
  DiscoveryResponseSchema,
  ImportPreviewSchema,
  OpenedViewSchema,
  SavedViewListSchema,
  SavedViewSummarySchema,
  type ChangeViewRequest,
  type ConfirmImportRequest,
  type ConfirmReadingsRequest,
  type KeepViewRequest,
} from "@myside/contracts";

/** Once more, because a connection can fail. What is not there would not be there the second time either. */
const retry = (failures: number, error: Error) => failures < 1 && !hasCode(error, "NOT_FOUND");

export const datasetsQuery = queryOptions({
  queryKey: ["datasets"],
  // Every page asks for it. What changes it here also says so.
  staleTime: 60_000,
  queryFn: ({ signal }) => apiRequest("/api/datasets", DatasetListResponseSchema, { signal }),
});

export const datasetQuery = (id: string) =>
  queryOptions({
    queryKey: ["datasets", id],
    retry,
    queryFn: ({ signal }) =>
      apiRequest(`/api/datasets/${encodeURIComponent(id)}`, DatasetDetailSchema, { signal }),
  });

/** Suggested questions and a first overview. They change only with the data, and then `datasets` is read again as a whole. */
export const discoveryQuery = (id: string) =>
  queryOptions({
    queryKey: ["datasets", id, "discovery"],
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      apiRequest(`/api/datasets/${encodeURIComponent(id)}/discovery`, DiscoveryResponseSchema, {
        signal,
      }),
  });

export const savedViewsQuery = queryOptions({
  queryKey: ["saved-views"],
  queryFn: ({ signal }) => apiRequest("/api/saved-views", SavedViewListSchema, { signal }),
});

/** Calculated by the server each time it is opened. */
export const savedViewQuery = (id: string) =>
  queryOptions({
    queryKey: ["saved-views", id],
    retry,
    queryFn: ({ signal }) =>
      apiRequest(`/api/saved-views/${encodeURIComponent(id)}`, OpenedViewSchema, { signal }),
  });

export const keepView = (request: KeepViewRequest) =>
  apiPost("/api/saved-views", request, SavedViewSummarySchema);

export const changeView = (id: string, request: ChangeViewRequest) =>
  apiRequest(`/api/saved-views/${encodeURIComponent(id)}`, SavedViewSummarySchema, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });

/** A second press finds nothing, which is what was wanted. */
const remove = async (path: `/api/${string}`) => {
  try {
    await apiRequest(path, z.undefined(), { method: "DELETE" });
  } catch (error) {
    if (!hasCode(error, "NOT_FOUND")) throw error;
  }
};
export const removeView = (id: string) => remove(`/api/saved-views/${encodeURIComponent(id)}`);
export const deleteDataset = (id: string) => remove(`/api/datasets/${encodeURIComponent(id)}`);

export const confirmReadings = (id: string, request: ConfirmReadingsRequest) =>
  apiPost(`/api/datasets/${encodeURIComponent(id)}/readings`, request, DatasetSummarySchema);

/** Sends the file as it is. The server reads it, and stores nothing before it is confirmed. */
export const sendFile = (file: Blob) =>
  apiRequest("/api/datasets/imports", ImportPreviewSchema, {
    method: "POST",
    headers: { "content-type": "text/csv" },
    body: file,
  });

export const confirmImport = (importId: string, request: ConfirmImportRequest) =>
  apiPost(`/api/datasets/imports/${importId}/confirm`, request, DatasetSummarySchema);

/** The server deletes it by itself after a while, so nobody has to wait for this. */
export const forgetImport = (importId: string) =>
  void apiRequest(`/api/datasets/imports/${importId}`, z.unknown(), { method: "DELETE" }).catch(
    () => undefined,
  );
