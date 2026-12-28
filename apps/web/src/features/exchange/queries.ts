import {
  ConfirmOrderImportResponseSchema,
  OrderFilesResponseSchema,
  OrderImportPreviewSchema,
  OrderReportSchema,
  SendOrderReportResponseSchema,
  type ConfirmOrderImportRequest,
  type SendOrderReportRequest,
} from "@myside/contracts";
import { queryOptions } from "@tanstack/react-query";
import { apiPost, apiRequest } from "@/lib/api-client";

/** Always asked again, because files are changed outside of MySide. */
export const orderFilesQuery = queryOptions({
  queryKey: ["order-files"],
  queryFn: ({ signal }) =>
    apiRequest("/api/imports/orders/files", OrderFilesResponseSchema, { signal }),
  gcTime: 0,
  retry: false,
  refetchOnWindowFocus: false,
});

export const orderReportQuery = queryOptions({
  queryKey: ["order-report"],
  queryFn: ({ signal }) => apiRequest("/api/reports/orders", OrderReportSchema, { signal }),
  gcTime: 0,
});

export const previewImport = (fileId: string) =>
  apiPost("/api/imports/orders/preview", { fileId }, OrderImportPreviewSchema);

export const confirmImport = (request: ConfirmOrderImportRequest) =>
  apiPost("/api/imports/orders/confirm", request, ConfirmOrderImportResponseSchema);

export const sendReport = (request: SendOrderReportRequest) =>
  apiPost("/api/reports/orders/send", request, SendOrderReportResponseSchema);
