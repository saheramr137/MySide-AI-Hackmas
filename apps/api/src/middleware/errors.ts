import { ERROR_STATUS, type ApiErrorResponse, type ErrorCode } from "@myside/contracts";
import type { ErrorRequestHandler, RequestHandler } from "express";

/** Throw from any route or service to return a safe, structured error. */
export class HttpError extends Error {
  readonly status: number;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    readonly code: ErrorCode,
    message: string,
    { retryAfterSeconds }: { retryAfterSeconds?: number } = {},
  ) {
    super(message);
    this.status = ERROR_STATUS[code];
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const body = (code: ErrorCode, message: string): ApiErrorResponse => ({ error: { code, message } });

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json(body("NOT_FOUND", "Not found"));
};

function clientErrorStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("status" in error)) return undefined;
  const { status } = error;
  return typeof status === "number" && status >= 400 && status < 500 ? status : undefined;
}

// Express identifies error handlers by their four parameters.
export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof HttpError) {
    if (error.retryAfterSeconds) res.set("Retry-After", String(error.retryAfterSeconds));
    res.status(error.status).json(body(error.code, error.message));
    return;
  }
  // Raised by Express itself, e.g. malformed JSON or an oversized body.
  const status = clientErrorStatus(error);
  if (status !== undefined) {
    res.status(status).json(body("BAD_REQUEST", "The request could not be processed"));
    return;
  }
  console.error(error);
  res.status(500).json(body("INTERNAL_ERROR", "Something went wrong"));
};
