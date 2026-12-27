import {
  AgentStatusSchema,
  PreviewRequestSchema,
  TranscribeResponseSchema,
} from "@myside/contracts";
import express, { Router, type Response } from "express";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import { personOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { preview } from "./agent.service.js";
import type { Assistant } from "./assistant.js";
import { looksLike, recordingType, type Transcriber } from "./transcriber.js";

/** The app stops recording after a minute, which is about 1 MB. */
const RECORDING_LIMIT = "4mb";

export interface AgentServices {
  interpret: Assistant;
  /** False when `interpret` knows only set phrases. */
  hasModel: boolean;
  transcribe?: Transcriber | undefined;
}

export function agentRoutes(db: Database, tenantId: string, services: AgentServices): Router {
  const { interpret, hasModel, transcribe } = services;
  const router = Router();
  router.get("/agent/status", (_req, res) => {
    res.json(AgentStatusSchema.parse({ model: hasModel, speech: transcribe !== undefined }));
  });
  router.post("/agent/preview", async (req, res) => {
    const request = parseInput(PreviewRequestSchema, req.body);
    res.json(await preview(db, interpret, personOf(req), request, tenantId, whileWaiting(res)));
  });
  if (transcribe) router.use(transcriptionRoute(transcribe));
  return router;
}

/** Ends when the person stops the request or closes the page, so that paid work stops too. */
function whileWaiting(res: Response): AbortSignal {
  const cancelled = new AbortController();
  res.once("close", () => cancelled.abort());
  return cancelled.signal;
}

/** The recording stays in memory until it is answered. It is never stored, and nor is the text. */
function transcriptionRoute(transcribe: Transcriber): Router {
  const router = Router();
  const readRecording = express.raw({
    type: (req) => recordingType(req.headers["content-type"]) !== null,
    limit: RECORDING_LIMIT,
    inflate: false,
  });
  router.post("/agent/transcribe", readRecording, async (req, res) => {
    const type = recordingType(req.get("content-type"));
    const audio: unknown = req.body;
    if (!type || !Buffer.isBuffer(audio) || !looksLike(type, audio)) {
      throw new HttpError("BAD_REQUEST", "This is not a recording that can be used");
    }
    const text = await transcribe({ audio, type }, whileWaiting(res));
    if (!text.trim()) throw new HttpError("BAD_REQUEST", "No speech was heard in the recording");
    res.json(TranscribeResponseSchema.parse({ text }));
  });
  return router;
}
