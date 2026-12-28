import { z } from "zod";

/** Every error code the API sends, with its HTTP status. Meanings: docs/contracts.md */
export const ERROR_STATUS = {
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  STALE_VERSION: 409,
  ACTION_ID_REUSED: 409,
  /** It would delete records that MySide cannot bring back. */
  RECORDS_PROTECTED: 409,
  PREVIEW_EXPIRED: 410,
  UNSAFE_VIEW: 422,
  /** `Retry-After` gives the seconds until it can work again. */
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  PROVIDER_UNAVAILABLE: 503,
  /** The service answers, but MySide has no access there. Trying again does not help. */
  PROVIDER_FORBIDDEN: 503,
} as const;
export type ErrorCode = keyof typeof ERROR_STATUS;

/** Body of every non-2xx API response. */
export const ApiErrorResponseSchema = z.strictObject({
  error: z.strictObject({
    /** An `ErrorCode`. Kept open so that an older client tolerates a newer code. */
    code: z.string().min(1),
    /** Safe to show to a user; never contains internals. */
    message: z.string().min(1),
  }),
});
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;
