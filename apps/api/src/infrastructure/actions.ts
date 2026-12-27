import type { z } from "zod";
import { HttpError } from "../middleware/errors.js";
import { transaction, type Database } from "./database.js";

/**
 * Performs an action at most once for each person and action ID, in one transaction with recording it.
 * A repeat gets the first answer, whatever has changed since. A failed action is not recorded.
 * The answer is checked before anything is kept: an action never happens and then reports a failure.
 */
export function performOnce<Request extends { actionId: string }, Response>(
  db: Database,
  userId: string,
  request: Request,
  responseSchema: z.ZodType<Response>,
  perform: () => Response,
): Response {
  return transaction(db, () => {
    // Requests are parsed by a schema first, so equal requests always have equal text.
    const text = JSON.stringify(request);
    const earlier = db
      .prepare("SELECT request, response FROM actions WHERE user_id = ? AND action_id = ?")
      .get(userId, request.actionId) as { request: string; response: string } | undefined;
    if (earlier) {
      if (earlier.request !== text) {
        throw new HttpError("ACTION_ID_REUSED", "This action ID was used for something else");
      }
      return responseSchema.parse(JSON.parse(earlier.response));
    }
    const response = responseSchema.parse(perform());
    db.prepare("INSERT INTO actions VALUES (?, ?, ?, ?)").run(
      userId,
      request.actionId,
      text,
      JSON.stringify(response),
    );
    return response;
  });
}
