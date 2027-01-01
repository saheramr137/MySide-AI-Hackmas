import { transaction, type Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import { SpeechError, type SpeechProvider } from "../speech/speak.js";
import type { PaidService } from "./request-limits.js";
import type { Transcriber } from "./transcriber.js";
import { ModelError, type AgentModel } from "./workflow.js";

/** Whose request it is. Demonstrations have a share of their own, so that they cannot use up everything. */
export type Traffic = "accounts" | "demo";

export interface BudgetLimits {
  /** For the model, in any minute. The free tier of Gemini allows 15. */
  callsPerMinute: number;
  /** For the model, in 24 hours, for everyone. The free tier of Gemini allows 500. */
  callsPerDay: number;
  /** How much of it demonstrations may use. */
  demoCallsPerDay: number;
}

/** Below what the free tier allows, so that the last requests are refused here and not by Google. */
export const DEFAULT_BUDGET: BudgetLimits = {
  callsPerMinute: 14,
  callsPerDay: 450,
  demoCallsPerDay: 300,
};

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** After a refusal that waiting a moment cannot lift, nothing is sent for a while. */
const PAUSE_MS = 10 * MINUTE_MS;
const MAX_PAUSE_MS = 60 * MINUTE_MS;

export interface ProviderBudget {
  /** How long to wait before this may be sent, or null after counting it. */
  take: (service: PaidService, traffic: Traffic) => { waitMs: number; isDaily: boolean } | null;
  /** The provider has refused for longer than a moment. */
  pause: (forMs?: number) => void;
}

/**
 * Counts what is really sent. A person's request can make up to six calls to the model, so counting requests does not
 * protect a provider's quota. A call that failed counts as well, because the provider counts it.
 */
export function providerBudget(db: Database, limits: BudgetLimits): ProviderBudget {
  let pausedUntil = 0;
  return {
    pause: (forMs = PAUSE_MS) => {
      pausedUntil = Date.now() + Math.min(Math.max(forMs, PAUSE_MS), MAX_PAUSE_MS);
    },
    take: (service, traffic) => {
      const now = Date.now();
      if (service === "model" && pausedUntil > now) {
        return { waitMs: pausedUntil - now, isDaily: true };
      }
      return transaction(db, () => {
        db.prepare("DELETE FROM provider_calls WHERE sent_at <= ?").run(now - DAY_MS);
        /** Until the oldest call that is in the way has left the window. */
        const waitFor = (limit: number, windowMs: number, only: Traffic | null) => {
          const row = db
            .prepare(
              `SELECT count(*) AS used, min(sent_at) AS first FROM (
                 SELECT sent_at FROM provider_calls
                 WHERE service = ? AND sent_at > ? AND traffic = ifnull(?, traffic)
                 ORDER BY sent_at DESC LIMIT ?
               )`,
            )
            .get(service, now - windowMs, only, limit) as { used: number; first: number | null };
          return row.used < limit ? null : (row.first ?? now) + windowMs - now;
        };
        const day =
          waitFor(limits.callsPerDay, DAY_MS, null) ??
          (traffic === "demo" ? waitFor(limits.demoCallsPerDay, DAY_MS, "demo") : null);
        if (day !== null) return { waitMs: day, isDaily: true };
        const minute = service === "model" ? waitFor(limits.callsPerMinute, MINUTE_MS, null) : null;
        if (minute !== null) return { waitMs: minute, isDaily: false };
        db.prepare("INSERT INTO provider_calls VALUES (?, ?, ?)").run(service, traffic, now);
        return null;
      });
    },
  };
}

/** Speech for demonstrations, counted like the model. The person is told to try again later. */
export function speechWithinBudget(
  transcribe: Transcriber,
  budget: ProviderBudget,
  traffic: Traffic,
): Transcriber {
  return (recording, cancelled) => {
    const refused = budget.take("speech", traffic);
    if (refused) {
      throw new HttpError("RATE_LIMITED", "Too many recordings. Try again later", {
        retryAfterSeconds: Math.ceil(refused.waitMs / 1000),
      });
    }
    return transcribe(recording, cancelled);
  };
}

/** A voice, asked only while the budget allows it. It shares the count of speech, and what it refuses leaves the text. */
export function voiceWithinBudget(
  voice: SpeechProvider,
  budget: ProviderBudget,
  traffic: Traffic,
): SpeechProvider {
  return (request, signal) => {
    if (budget.take("speech", traffic)) throw new SpeechError("quota_exhausted");
    return voice(request, signal);
  };
}

/** The model, asked only while the budget allows it. What it refuses looks like the provider's own refusal. */
export function withinBudget(
  model: AgentModel,
  budget: ProviderBudget,
  traffic: Traffic,
): AgentModel {
  return async (request) => {
    const refused = budget.take("model", traffic);
    if (refused) {
      throw new ModelError(refused.isDaily ? "quota_exhausted" : "rate_limited", {
        retryAfterMs: refused.waitMs,
      });
    }
    try {
      return await model(request);
    } catch (error) {
      // Neither a used-up quota nor a refused key gets better by asking again for each person.
      if (
        error instanceof ModelError &&
        (error.kind === "quota_exhausted" || error.kind === "authentication")
      ) {
        budget.pause(error.retryAfterMs);
      }
      throw error;
    }
  };
}
