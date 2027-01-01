import type { MeResponse } from "@myside/contracts";
import express, { Router, type Request } from "express";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import { personNow, personOf, type TenantOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { whileWaiting } from "../agent/agent.routes.js";
import type { DatasetAnalysis, Description } from "./analysis.js";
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
import { canImport, cancelImport, confirmImport, confirmReadings, startImport } from "./imports.js";
import { keepOverviews } from "./overviews.js";
import {
  answerFollowUp,
  answerQuery,
  answerSuggestion,
  isFollowUp,
  isKeptView,
  isSuggestion,
} from "./query.service.js";
import {
  changeView,
  continueView,
  keepAnswer,
  listViews,
  openKept,
  removeView,
} from "./saved-views.js";
import { deleteDataset, findDataset, listDatasets, personFor, type FoundDataset } from "./store.js";

export interface DatasetServices {
  /** Without it, datasets can only be imported and listed. */
  analysis?: DatasetAnalysis | undefined;
  /** Counts a question before it reaches the provider, or refuses it. */
  count: (person: MeResponse) => void;
  /** The same for an overview that has to be calculated, which costs time instead. */
  countOverview: (userId: string) => void;
}

export function datasetsRoutes(
  db: Database,
  tenantOf: TenantOf,
  { analysis, count, countOverview }: DatasetServices,
): Router {
  const router = Router();
  /** Who asks, and in which workspace. Every query is made for both. */
  const readerOf = (req: Request) => personFor(tenantOf(req), personOf(req));
  const engine = (): DatasetAnalysis => {
    if (!analysis) throw new HttpError("NOT_FOUND", "This server cannot read datasets");
    return analysis;
  };
  // Here and not in the engine, which demonstrations share: each has a database of its own, with the same people in it.
  const overviews = keepOverviews(db, engine, countOverview);
  /** Null as well if it cannot be calculated now. A page needs it for some details only, and the overview itself says why. */
  const descriptionOf = (found: FoundDataset): Description | null => {
    if (!analysis) return null;
    try {
      return overviews.of(found)?.description ?? null;
    } catch (error) {
      // Nobody else would hear of anything unexpected. Only that it happened: an error can quote the records.
      if (!(error instanceof HttpError && error.code === "RATE_LIMITED")) {
        console.error("Dataset overview failed");
      }
      return null;
    }
  };

  router.get("/datasets", (req, res) => {
    const person = personOf(req);
    res.json(
      DatasetListResponseSchema.parse({
        datasets: listDatasets(db, readerOf(req)),
        canImport: canImport(person),
        canAsk: analysis?.ask !== undefined,
      }),
    );
  });

  router.post("/datasets/query", async (req, res) => {
    const request = parseInput(DatasetQueryRequestSchema, req.body);
    const person = personOf(req);
    const reader = readerOf(req);
    if (isSuggestion(request)) {
      const answer = answerSuggestion(db, overviews, engine(), reader, request);
      res.json(DatasetQueryResponseSchema.parse(answer));
      return;
    }
    if (isKeptView(request)) {
      const answer = continueView(db, engine(), reader, request);
      res.json(DatasetQueryResponseSchema.parse(answer));
      return;
    }
    if (isFollowUp(request)) {
      // It costs time as an overview does, and no request to a model.
      const read = () => countOverview(reader.userId);
      const answer = answerFollowUp(db, engine(), reader, request, read);
      res.json(DatasetQueryResponseSchema.parse(answer));
      return;
    }
    const { ask } = analysis ?? {};
    if (!analysis || !ask) {
      throw new HttpError("PROVIDER_UNAVAILABLE", "This server cannot answer questions about data");
    }
    const answer = await answerQuery(
      db,
      { ...analysis, ask },
      reader,
      async () => {
        await personNow(req);
        return readerOf(req);
      },
      request,
      whileWaiting(res),
      () => count(person),
    );
    res.json(DatasetQueryResponseSchema.parse(answer));
  });

  // The body is the file itself. It is never written to disk under its own name, and never opened by another program.
  const readFile = express.raw({ type: "text/csv", limit: IMPORT_LIMITS.bytes, inflate: false });
  router.post("/datasets/imports", readFile, async (req, res) => {
    const file: unknown = req.body;
    if (!Buffer.isBuffer(file)) throw new HttpError("BAD_REQUEST", "Send a CSV file");
    const person = await personNow(req);
    res.json(ImportPreviewSchema.parse(startImport(db, tenantOf(req), person, file, analysis)));
  });
  router.post("/datasets/imports/:id/confirm", (req, res) => {
    const request = parseInput(ConfirmImportRequestSchema, req.body);
    const { id } = req.params;
    const summary = confirmImport(db, tenantOf(req), personOf(req), id, request, analysis);
    overviews.forget(summary.id);
    res.json(summary);
  });
  router.delete("/datasets/imports/:id", (req, res) => {
    cancelImport(db, tenantOf(req), personOf(req), req.params.id);
    res.status(204).end();
  });

  router.get("/datasets/:id", (req, res) => {
    const found = findDataset(db, readerOf(req), req.params.id);
    const { summary, grant, columns, policy } = found;
    const described = descriptionOf(found);
    // As in `authorize`: a column that this person cannot read is not named, and totals are not divided by it.
    const dividedBy = (name: string | null) =>
      name !== null && columns.includes(name) && grant.fields[name] === "read" ? name : null;
    const fields = columns
      .filter((name) => Object.hasOwn(grant.fields, name))
      .map((name) => {
        const field = described?.fields.find((one) => one.name === name);
        const own = grant.fields[name];
        return {
          name,
          type: field?.type ?? null,
          unclear: field?.unclear ? [...field.unclear] : null,
          totalsOnly: typeof own === "object" ? { by: dividedBy(own.totalsBy) } : null,
          sharedWithAi: policy.fieldClasses?.[name] === "public",
        };
      });
    const recordCount = described?.recordCount ?? null;
    res.json(DatasetDetailSchema.parse({ ...summary, recordCount, fields }));
  });

  router.get("/datasets/:id/discovery", (req, res) => {
    const found = findDataset(db, readerOf(req), req.params.id);
    const { summary } = found;
    const { questions = [], overview = null, toConfirm = [] } = overviews.of(found) ?? {};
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
    const { id } = req.params;
    const summary = confirmReadings(db, tenantOf(req), personOf(req), id, request, analysis);
    overviews.forget(summary.id);
    res.json(summary);
  });
  router.delete("/datasets/:id", (req, res) => {
    deleteDataset(db, readerOf(req), req.params.id);
    overviews.forget(req.params.id);
    res.status(204).end();
  });

  router.get("/saved-views", (req, res) => {
    const views = listViews(db, readerOf(req));
    res.json(SavedViewListSchema.parse({ views }));
  });
  router.post("/saved-views", (req, res) => {
    const request = parseInput(KeepViewRequestSchema, req.body);
    res.json(keepAnswer(db, engine(), readerOf(req), request));
  });
  router.get("/saved-views/:id", (req, res) => {
    res.json(openKept(db, engine(), readerOf(req), req.params.id));
  });
  router.patch("/saved-views/:id", (req, res) => {
    const request = parseInput(ChangeViewRequestSchema, req.body);
    res.json(changeView(db, readerOf(req), req.params.id, request));
  });
  router.delete("/saved-views/:id", (req, res) => {
    removeView(db, readerOf(req), req.params.id);
    res.status(204).end();
  });
  return router;
}
