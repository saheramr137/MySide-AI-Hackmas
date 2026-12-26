import { ApiErrorResponseSchema } from "@myside/contracts";
import type { z } from "zod";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Same-origin request to the API whose response is validated against a shared contract. */
export async function apiRequest<T>(
  path: `/api/${string}`,
  schema: z.ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(path, init);
  // Proxies and crashes can answer with non-JSON; treat that as a missing body.
  const body: unknown = await response.json().catch(() => undefined);

  if (!response.ok) {
    const parsed = ApiErrorResponseSchema.safeParse(body);
    if (parsed.success) {
      throw new ApiError(response.status, parsed.data.error.code, parsed.data.error.message);
    }
    throw new ApiError(response.status, "UNKNOWN", "The request failed");
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(
      response.status,
      "INVALID_RESPONSE",
      "The server sent an unexpected response",
    );
  }
  return parsed.data;
}
