import type { MeResponse } from "@myside/contracts";
import express, { Router } from "express";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import { personOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { whileWaiting } from "../agent/agent.routes.js";
import type { DatasetAnalysis } from "./analysis.js";
import {
  ChangeViewRequestSchema,
  ConfirmImportRequestSchema,
  ConfirmReadingsRequestSchema,
  DatasetDetailSchema,
  DatasetListResponseSchema,
  DatasetQueryRequestSchema,
  DatasetQueryResponseSchema,
  DiscoveryResponseSchema,
  IMPORT_LIMITS,
  ImportPreviewSchema,
  KeepViewRequestSchema,
  SavedViewListSchema,
} from "@myside/contracts";
import { addExamples } from "./examples.js";
import { canImport, cancelImport, confirmImport, confirmReadings, startImport } from "./imports.js";
import { answerQuery, answerSuggestion, isSuggestion } from "./query.service.js";
import { changeView, keepAnswer, listViews, openKept, removeView } from "./saved-views.js";
import { deleteDataset, listDatasets, openDataset, personFor } from "./store.js";

export interface DatasetServices {
  /** Without it, datasets can only be imported and listed. */
  analysis?: DatasetAnalysis | undefined;
  /** Counts a question before it reaches the provider, or refuses it. */
  count: (person: MeResponse) => void;
}

export function datasetsRoutes(
  db: Database,
  tenantId: string,
  { analysis, count }: DatasetServices,
): Router {
  addExamples(db, tenantId);
  const router = Router();
  const engine = (): DatasetAnalysis => {
    if (!analysis) throw new HttpError("NOT_FOUND", "This server cannot read datasets");
    return analysis;
  };

  router.get("/datasets", (req, res) => {
    const person = personOf(req);
    res.json(
      DatasetListResponseSchema.parse({
        datasets: listDatasets(db, personFor(tenantId, person)),
        canImport: canImport(person),
        canAsk: analysis?.ask !== undefined,
      }),
    );
  });

  router.post("/datasets/query", async (req, res) => {
    const request = parseInput(DatasetQueryRequestSchema, req.body);
    const person = personOf(req);
    if (isSuggestion(request)) {
      const answer = answerSuggestion(db, engine(), personFor(tenantId, person), request);
      res.json(DatasetQueryResponseSchema.parse(answer));
      return;
    }
    if (!analysis?.ask) {
      throw new HttpError("PROVIDER_UNAVAILABLE", "This server cannot answer questions about data");
    }
    const answer = await answerQuery(
      db,
      analysis.ask,
      personFor(tenantId, person),
      request,
      whileWaiting(res),
      () => count(person),
    );
    res.json(DatasetQueryResponseSchema.parse(answer));
  });

  // The body is the file itself. It is never written to disk under its own name, and never opened by another program.
  const readFile = express.raw({ type: "text/csv", limit: IMPORT_LIMITS.bytes, inflate: false });
  router.post("/datasets/imports", readFile, (req, res) => {
    const file: unknown = req.body;
    if (!Buffer.isBuffer(file)) throw new HttpError("BAD_REQUEST", "Send a CSV file");
    res.json(ImportPreviewSchema.parse(startImport(db, tenantId, personOf(req), file, analysis)));
  });
  router.post("/datasets/imports/:id/confirm", (req, res) => {
    const request = parseInput(ConfirmImportRequestSchema, req.body);
    res.json(confirmImport(db, tenantId, personOf(req), req.params.id, request, analysis));
  });
  router.delete("/datasets/imports/:id", (req, res) => {
    cancelImport(db, tenantId, personOf(req), req.params.id);
    res.status(204).end();
  });

  router.get("/datasets/:id", (req, res) => {
    const person = personFor(tenantId, personOf(req));
    const { summary, access, grant } = openDataset(db, person, req.params.id);
    const described = analysis?.describe(access);
    const fields = access.dataset.columns
      .filter((name) => Object.hasOwn(grant.fields, name))
      .map((name) => {
        const field = described?.fields.find((one) => one.name === name);
        const own = grant.fields[name];
        return {
          name,
          type: field?.type ?? null,
          unclear: field?.unclear ? [...field.unclear] : null,
          totalsOnly: field?.totalsOnly ?? (typeof own === "object" ? { by: own.totalsBy } : null),
          sharedWithAi: access.policy.fieldClasses?.[name] === "public",
        };
      });
    const recordCount = described?.recordCount ?? null;
    res.json(DatasetDetailSchema.parse({ ...summary, recordCount, fields }));
  });

  router.get("/datasets/:id/discovery", (req, res) => {
    const person = personFor(tenantId, personOf(req));
    const { summary, access } = openDataset(db, person, req.params.id);
    const { questions = [], overview = null, toConfirm = [] } = engine().discover(access) ?? {};
    res.json(
      DiscoveryResponseSchema.parse({
        dataset: summary,
        questions: questions.map(({ id, question }) => ({ id, text: question })),
        overview:
          overview?.map(({ id, title, question, displays, answer }) => ({
            id,
            title,
            question,
            displays,
            answer,
          })) ?? null,
        // Only its importer can settle it, so nobody else is asked.
        toConfirm: summary.mine ? toConfirm : [],
      }),
    );
  });
  router.post("/datasets/:id/readings", (req, res) => {
    const request = parseInput(ConfirmReadingsRequestSchema, req.body);
    res.json(confirmReadings(db, tenantId, personOf(req), req.params.id, request, analysis));
  });
  router.delete("/datasets/:id", (req, res) => {
    deleteDataset(db, personFor(tenantId, personOf(req)), req.params.id);
    res.status(204).end();
  });

  router.get("/saved-views", (req, res) => {
    const views = listViews(db, personFor(tenantId, personOf(req)));
    res.json(SavedViewListSchema.parse({ views }));
  });
  router.post("/saved-views", (req, res) => {
    const request = parseInput(KeepViewRequestSchema, req.body);
    res.json(keepAnswer(db, engine(), personFor(tenantId, personOf(req)), request));
  });
  router.get("/saved-views/:id", (req, res) => {
    res.json(openKept(db, engine(), personFor(tenantId, personOf(req)), req.params.id));
  });
  router.patch("/saved-views/:id", (req, res) => {
    const request = parseInput(ChangeViewRequestSchema, req.body);
    res.json(changeView(db, personFor(tenantId, personOf(req)), req.params.id, request));
  });
  router.delete("/saved-views/:id", (req, res) => {
    removeView(db, personFor(tenantId, personOf(req)), req.params.id);
    res.status(204).end();
  });
  return router;
}
