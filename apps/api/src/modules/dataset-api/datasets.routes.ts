import type { DatasetQueryResponse, MeResponse } from "@myside/contracts";
import express, { Router, type Request } from "express";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import { personNow, personOf, type TenantOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { whileWaiting } from "../agent/agent.routes.js";
import type { DatasetAnalysis, DatasetPerson, Description } from "./analysis.js";
import {
  ChangeFocusRequestSchema,
  ChangeViewRequestSchema,
  ClearFocusRequestSchema,
  ConfirmFocusRequestSchema,
  ConfirmImportRequestSchema,
  ConfirmReadingsRequestSchema,
  CoverageFocusRequestSchema,
  DatasetDetailSchema,
  DatasetListResponseSchema,
  DatasetQueryRequestSchema,
  DatasetQueryResponseSchema,
  DiscoveryResponseSchema,
  ExploreRequestSchema,
  FocusListSchema,
  HomeRequestSchema,
  HomeResponseSchema,
  IMPORT_LIMITS,
  ImportPreviewSchema,
  KeepViewRequestSchema,
  LayoutFocusRequestSchema,
  ProposeFocusRequestSchema,
  ProposeFocusResponseSchema,
  SavedViewListSchema,
  SeenFocusRequestSchema,
} from "@myside/contracts";
import { canImport, cancelImport, confirmImport, confirmReadings, startImport } from "./imports.js";
import { keepOverviews } from "./overviews.js";
import {
  answerFollowUp,
  answerQuery,
  answerSuggestion,
  conversationFor,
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
import {
  allFocus,
  changeByHand,
  clearByHand,
  confirmFocus,
  focusOf,
  forgetByHand,
  keepCoverage,
  keepLayout,
  previewFocus,
  proposeByHand,
  seeFocus,
} from "../focus/focus.service.js";
import { startFromHome } from "../focus/start.js";
import { besideTarget } from "../focus/beside.js";
import { deskFor, exploreFocus, keepBriefings, ownInsights } from "../focus/pages.js";
import { languageOf } from "../datasets/evidence.js";
import type { Plan } from "../datasets/plan.js";
import { answerPersonal, answerSituation, asTheyLike, stateFocus } from "../focus/personal.js";
import {
  fittingSituation,
  inSituation,
  isSituation,
  situationSaid,
  type Situation,
} from "../focus/situations.js";
import type { MemoryIndex } from "../memory/recall.js";
import { indexFor } from "../memory/search-copy.js";
import { listFocus } from "../focus/store.js";
import { deleteDataset, findDataset, listDatasets, personFor, type FoundDataset } from "./store.js";

export interface DatasetServices {
  /** Without it, datasets can only be imported and listed. */
  analysis?: DatasetAnalysis | undefined;
  /** Finds a situation that is said in other words, for those who have allowed a copy of theirs. */
  memoryIndex?: (() => MemoryIndex | undefined) | undefined;
  /** Counts a question before it reaches the provider, or refuses it. */
  count: (person: MeResponse) => void;
  /** The same for an overview that has to be calculated, which costs time instead. */
  countOverview: (userId: string) => void;
  /** And for what somebody tries or changes on a page that is there. */
  countTry: (userId: string) => void;
}

export function datasetsRoutes(
  db: Database,
  tenantOf: TenantOf,
  { analysis, memoryIndex, count, countOverview, countTry }: DatasetServices,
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
  const briefings = keepBriefings(db, { page: countOverview, attempt: countTry });
  const contentsOf = (reader: DatasetPerson, datasetId?: string, now: Situation | null = null) =>
    inSituation(listFocus(db, reader, datasetId), now).map(({ content }) => content);
  /** The situation that somebody speaks of, if they have told about one like that. Most people have not, and then nothing is read or searched. */
  const situationIn = async (reader: DatasetPerson, datasetId: string, text: string) => {
    const known = listFocus(db, reader, datasetId).filter(isSituation);
    if (known.length === 0) return null;
    const said = situationSaid(text, briefings.of(findDataset(db, reader, datasetId)).profile);
    if (!said) return null;
    const index = indexFor(db, reader, memoryIndex?.());
    const fitting = await fittingSituation(said, known, reader, index);
    return fitting && { ...said, fitting };
  };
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
    /** In the way that this person likes their answers, in the situation that they have spoken of. */
    let now: Situation | null = null;
    const send = (answer: DatasetQueryResponse) =>
      res.json(
        DatasetQueryResponseSchema.parse(
          asTheyLike(answer, contentsOf(reader, now?.datasetId ?? undefined, now), now),
        ),
      );
    if (isSuggestion(request)) {
      const own = (found: FoundDataset) => ownInsights(briefings, found);
      const personal = contentsOf(reader, request.datasetId);
      send(answerSuggestion(db, overviews, own, engine(), reader, request, personal));
      return;
    }
    if (isKeptView(request)) {
      send(continueView(db, engine(), reader, request));
      return;
    }
    if (isFollowUp(request)) {
      // It costs time as an overview does, and no request to a model.
      const read = () => countOverview(reader.userId);
      const personal = (datasetId: string) => contentsOf(reader, datasetId);
      send(answerFollowUp(db, engine(), reader, request, read, personal));
      return;
    }
    const { ask } = analysis ?? {};
    // What somebody says about themselves needs no model, and is counted by none.
    if (analysis && "text" in request) {
      const conversation = conversationFor(db, reader, request.datasetId, request.conversationId);
      now =
        listFocus(db, reader, request.datasetId)
          .filter(isSituation)
          .find(({ id }) => id === request.situation) ?? null;
      const answer = answerPersonal(db, briefings, reader, conversation, request.text, {
        hasModel: ask !== undefined,
        view: request.view ?? null,
        follow: (next) =>
          answerFollowUp(db, engine(), reader, { ...next, conversationId: conversation.id }, () => {
            countOverview(reader.userId);
          }),
      });
      const { columns } = findDataset(db, reader, request.datasetId);
      /** What they get is in the language that they have asked in, whoever has answered. */
      const inTheirs = (own: DatasetQueryResponse): DatasetQueryResponse => ({
        ...own,
        language: own.language ?? languageOf(request.text, columns),
      });
      if (answer) {
        send(inTheirs(answer));
        return;
      }
      const meant = await situationIn(reader, request.datasetId, request.text);
      if (meant?.isAll) {
        // The search can take a moment, and the access could have ended in it.
        await personNow(req);
        const inTurn = answerSituation(db, briefings, readerOf(req), conversation, meant.fitting);
        send(inTheirs(inTurn));
        return;
      }
      // Beside a question, only a situation that is clear counts. Otherwise the answer comes as usual.
      if (meant?.fitting.kind === "one") now = meant.fitting.item;
    }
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
      {
        contents: (datasetId) => contentsOf(reader, datasetId, now),
        state: (conversation, text, statement) =>
          stateFocus(db, briefings, reader, conversation, text, statement, "model"),
        beside: (datasetId, plan) => {
          const own = findDataset(db, reader, datasetId);
          const { desk } = deskFor(db, own, listFocus(db, reader, datasetId));
          return besideTarget(desk, plan as Plan);
        },
      },
    );
    send(answer);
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
    briefings.forget(summary.id);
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
  router.get("/datasets/:id/focus", (req, res) => {
    const { now } = req.query;
    const situationId = typeof now === "string" ? now : undefined;
    res.json(focusOf(db, briefings, readerOf(req), req.params.id, situationId));
  });
  router.post("/datasets/:id/focus/confirm", (req, res) => {
    const request = parseInput(ConfirmFocusRequestSchema, req.body);
    res.json(confirmFocus(db, briefings, readerOf(req), req.params.id, request));
  });
  router.post("/datasets/:id/focus/preview", (req, res) => {
    const request = parseInput(ConfirmFocusRequestSchema, req.body);
    res.json(previewFocus(db, briefings, readerOf(req), req.params.id, request));
  });
  router.post("/datasets/:id/focus/propose", (req, res) => {
    const request = parseInput(ProposeFocusRequestSchema, req.body);
    const proposed = proposeByHand(db, briefings, readerOf(req), req.params.id, request);
    res.json(ProposeFocusResponseSchema.parse(proposed));
  });
  router.post("/datasets/:id/focus/explore", (req, res) => {
    const request = parseInput(ExploreRequestSchema, req.body);
    const found = findDataset(db, readerOf(req), req.params.id);
    res.json(exploreFocus(db, briefings, found, request));
  });
  router.post("/datasets/:id/focus/seen", (req, res) => {
    const { version } = parseInput(SeenFocusRequestSchema, req.body);
    seeFocus(db, readerOf(req), req.params.id, version);
    res.status(204).end();
  });
  router.put("/datasets/:id/focus/layout", (req, res) => {
    const { view } = parseInput(LayoutFocusRequestSchema, req.body);
    res.json(keepLayout(db, briefings, readerOf(req), req.params.id, view));
  });
  router.put("/datasets/:id/focus/coverage", (req, res) => {
    const request = parseInput(CoverageFocusRequestSchema, req.body);
    res.json(keepCoverage(db, briefings, readerOf(req), req.params.id, request));
  });
  router.post("/focus/start", (req, res) => {
    const { text } = parseInput(HomeRequestSchema, req.body);
    res.json(HomeResponseSchema.parse(startFromHome(db, briefings, readerOf(req), text)));
  });
  router.post("/focus/clear", (req, res) => {
    clearByHand(db, readerOf(req), parseInput(ClearFocusRequestSchema, req.body));
    res.status(204).end();
  });
  router.get("/focus", (req, res) => {
    res.json(FocusListSchema.parse(allFocus(db, readerOf(req))));
  });
  router.patch("/focus/:id", (req, res) => {
    const request = parseInput(ChangeFocusRequestSchema, req.body);
    changeByHand(db, briefings, readerOf(req), req.params.id, request);
    res.status(204).end();
  });
  router.delete("/focus/:id", (req, res) => {
    forgetByHand(db, readerOf(req), req.params.id);
    res.status(204).end();
  });
  router.post("/datasets/:id/readings", (req, res) => {
    const request = parseInput(ConfirmReadingsRequestSchema, req.body);
    const { id } = req.params;
    const summary = confirmReadings(db, tenantOf(req), personOf(req), id, request, analysis);
    overviews.forget(summary.id);
    briefings.forget(summary.id);
    res.json(summary);
  });
  router.delete("/datasets/:id", (req, res) => {
    deleteDataset(db, readerOf(req), req.params.id);
    overviews.forget(req.params.id);
    briefings.forget(req.params.id);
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
