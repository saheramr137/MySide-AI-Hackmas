import {
  AgentStatusSchema,
  PreviewRequestSchema,
  TranscribeQuerySchema,
  TranscribeResponseSchema,
  type MeResponse,
} from "@myside/contracts";
import express, { Router, type Response } from "express";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import { personNow, personOf, type TenantOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import type { MemoryIndex } from "../memory/recall.js";
import { assertWorkspaceAccess } from "../views/views.service.js";
import { preview } from "./agent.service.js";
import type { Assistant } from "./assistant.js";
import { interpretPhrases } from "./phrases.js";
import { countRequest, DEFAULT_DAILY_LIMIT, type PaidService } from "./request-limits.js";
import { looksLike, recordingType, type Transcriber } from "./transcriber.js";

/** The app stops recording after a minute, which is about 1 MB. */
const RECORDING_LIMIT = "4mb";

export interface AgentServices {
  interpret: Assistant;
  /** False when `interpret` knows only set phrases. */
  hasModel: boolean;
  transcribe?: Transcriber | undefined;
  /** How often everyone together may use each provider in a day. */
  dailyLimit?: number | undefined;
  /** Chooses between many conditions, for those who have allowed a copy of them. */
  memoryIndex?: (() => MemoryIndex | undefined) | undefined;
}

export function agentRoutes(db: Database, tenantOf: TenantOf, services: AgentServices): Router {
  const { interpret, hasModel, transcribe, dailyLimit = DEFAULT_DAILY_LIMIT } = services;
  const count = (person: MeResponse, service: PaidService) =>
    countRequest(db, person.user.id, service, dailyLimit);
  const router = Router();
  router.get("/agent/status", (_req, res) => {
    res.json(AgentStatusSchema.parse({ model: hasModel, speech: transcribe !== undefined }));
  });
  router.post("/agent/preview", async (req, res) => {
    const request = parseInput(PreviewRequestSchema, req.body);
    // Before it is counted: whoever may not ask must not use up what everyone shares.
    assertWorkspaceAccess(personOf(req));
    // Set phrases cost nothing.
    if (hasModel) count(personOf(req), "model");
    const cancelled = whileWaiting(res);
    const setPhrases = hasModel ? interpretPhrases : undefined;
    const now = () => personNow(req);
    const tenantId = tenantOf(req);
    res.json(
      await preview(
        db,
        interpret,
        personOf(req),
        now,
        request,
        tenantId,
        cancelled,
        setPhrases,
        services.memoryIndex?.(),
      ),
    );
  });
  if (transcribe) router.use(transcriptionRoute(transcribe, (person) => count(person, "speech")));
  return router;
}

/** Ends when the person stops the request or closes the page, so that paid work stops too. */
export function whileWaiting(res: Response): AbortSignal {
  const cancelled = new AbortController();
  res.once("close", () => cancelled.abort());
  return cancelled.signal;
}

/** The recording stays in memory until it is answered. It is never stored, and nor is the text. */
function transcriptionRoute(transcribe: Transcriber, count: (person: MeResponse) => void): Router {
  const router = Router();
  const readRecording = express.raw({
    type: (req) => recordingType(req.headers["content-type"]) !== null,
    limit: RECORDING_LIMIT,
    inflate: false,
  });
  router.post("/agent/transcribe", readRecording, async (req, res) => {
    const { language } = parseInput(TranscribeQuerySchema, req.query);
    const type = recordingType(req.get("content-type"));
    const audio: unknown = req.body;
    if (!type || !Buffer.isBuffer(audio) || !looksLike(type, audio)) {
      throw new HttpError("BAD_REQUEST", "This is not a recording that can be used");
    }
    count(await personNow(req));
    const { text, unsure } = await transcribe({ audio, type, language }, whileWaiting(res));
    // The session could have ended in the meantime. Then the answer does not even say whether there was any speech.
    await personNow(req);
    if (!text.trim()) throw new HttpError("BAD_REQUEST", "No speech was heard in the recording");
    res.json(TranscribeResponseSchema.parse({ text, ...(unsure.length > 0 && { unsure }) }));
  });
  return router;
}
