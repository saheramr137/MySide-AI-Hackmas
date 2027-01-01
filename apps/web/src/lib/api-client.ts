import { ApiErrorResponseSchema, DEMO_ROLE_HEADER, type ErrorCode } from "@myside/contracts";
import type { z } from "zod";
import { demoRole } from "./demo";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** Seconds until the same request can work again, if the server knows. */
    readonly retryAfter = 0,
  ) {
    super(message);
  }
}

/** Same-origin request to the API whose response is validated against a shared contract. */
export async function apiRequest<T>(
  path: `/api/${string}`,
  schema: z.ZodType<T>,
  init?: RequestInit,
  /** The same request, if the page has already sent it. */
  sent?: Promise<Response>,
): Promise<T> {
  const response = await (sent ?? fetch(path, withDemoRole(init)));
  // Proxies and crashes can answer with non-JSON; treat that as a missing body.
  const body: unknown = await response.json().catch(() => undefined);

  if (!response.ok) {
    const parsed = ApiErrorResponseSchema.safeParse(body);
    if (parsed.success) {
      const { code, message } = parsed.data.error;
      const retryAfter = Number(response.headers.get("retry-after")) || 0;
      throw new ApiError(response.status, code, message, retryAfter);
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

/** Every request of a tab that shows a demonstration says so, unless it names a role itself. See `DEMO_ROLE_HEADER`. */
function withDemoRole(init?: RequestInit): RequestInit | undefined {
  const role = demoRole();
  const headers = new Headers(init?.headers);
  if (!role || headers.has(DEMO_ROLE_HEADER)) return init;
  headers.set(DEMO_ROLE_HEADER, role);
  return { ...init, headers };
}

export function apiPost<T>(
  path: `/api/${string}`,
  body: unknown,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
): Promise<T> {
  return apiRequest(path, schema, posting(body, signal));
}

const posting = (body: unknown, signal?: AbortSignal): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
  ...(signal && { signal }),
});

/** Sound from the server, or what it says instead of it. */
export async function apiSound<T>(
  path: `/api/${string}`,
  body: unknown,
  schema: z.ZodType<T>,
  signal: AbortSignal,
): Promise<ArrayBuffer | T> {
  const response = await fetch(path, withDemoRole(posting(body, signal)));
  const isSound = response.headers.get("content-type")?.startsWith("audio/") ?? false;
  if (response.ok && isSound) return response.arrayBuffer();
  return apiRequest(path, schema, undefined, Promise.resolve(response));
}

export const hasCode = (error: unknown, ...codes: ErrorCode[]): boolean =>
  error instanceof ApiError && (codes as string[]).includes(error.code);
