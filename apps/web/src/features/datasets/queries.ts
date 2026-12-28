import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { apiPost, apiRequest } from "@/lib/api-client";
import {
  DatasetDetailSchema,
  DatasetListResponseSchema,
  DatasetSummarySchema,
  ImportPreviewSchema,
  type ConfirmImportRequest,
} from "@myside/contracts";

export const datasetsQuery = queryOptions({
  queryKey: ["datasets"],
  // Every page asks for it. What changes it here also says so.
  staleTime: 60_000,
  queryFn: ({ signal }) => apiRequest("/api/datasets", DatasetListResponseSchema, { signal }),
});

export const datasetQuery = (id: string) =>
  queryOptions({
    queryKey: ["datasets", id],
    queryFn: ({ signal }) =>
      apiRequest(`/api/datasets/${encodeURIComponent(id)}`, DatasetDetailSchema, { signal }),
  });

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
