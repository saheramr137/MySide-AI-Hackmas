import { ERROR_STATUS, type ApiErrorResponse, type ErrorCode } from "@myside/contracts";
import type { ErrorRequestHandler, Request, RequestHandler } from "express";
import { errorKind } from "../infrastructure/error-kind.js";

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

/** Never throws, whatever was thrown: looking at a proxy can fail as well. */
export function isHttpError(error: unknown): error is HttpError {
  try {
    return error instanceof HttpError;
  } catch {
    return false;
  }
}

const body = (code: ErrorCode, message: string): ApiErrorResponse => ({ error: { code, message } });

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json(body("NOT_FOUND", "Not found"));
};

/** Never throws either. */
function clientErrorStatus(error: unknown): number | undefined {
  try {
    if (typeof error !== "object" || error === null || !("status" in error)) return undefined;
    const { status } = error;
    const isStatus = typeof status === "number" && Number.isInteger(status);
    return isStatus && status >= 400 && status < 500 ? status : undefined;
  } catch {
    return undefined;
  }
}

/** For the log. The place is the route as it is written in the code, never the address that was asked for. */
function kindAndPlace(error: unknown, req: Request): string {
  const { path } = (req.route ?? {}) as { path?: unknown };
  return errorKind(error) + (typeof path === "string" ? ` in ${req.method} ${path}` : "");
}

// Express identifies error handlers by their four parameters.
export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) {
    // Too late for an answer. Express cuts the connection and logs what it is given, so it does not get the error.
    next(`Unexpected error after the answer had begun: ${kindAndPlace(error, req)}`);
    return;
  }
  if (isHttpError(error)) {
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
  console.error(`Unexpected error: ${kindAndPlace(error, req)}`);
  res.status(500).json(body("INTERNAL_ERROR", "Something went wrong"));
};
