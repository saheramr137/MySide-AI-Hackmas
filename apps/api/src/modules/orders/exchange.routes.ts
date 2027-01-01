import {
  ConfirmOrderImportRequestSchema,
  ConfirmOrderImportResponseSchema,
  ORDER_IMPORT_LIMITS,
  OrderFilesResponseSchema,
  OrderImportPreviewSchema,
  OrderReportSchema,
  OrderSchema,
  PreviewOrderImportRequestSchema,
  SendOrderReportRequestSchema,
  SendOrderReportResponseSchema,
  type MeResponse,
  type OrderImportPreview,
} from "@myside/contracts";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { findAnswer, performOnce } from "../../infrastructure/actions.js";
import { readTransaction, type Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import { assertPermission, personNow, personOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import type { FileContent, FileStore } from "../files/file-store.js";
import { idsFor, judge, readOrderFile, refuseFile } from "./import.js";
import { receiveOrders } from "./intake.js";
import { ordersResponse, readOrders, readRecordsVersion } from "./orders.service.js";
import { reportFile, reportRows } from "./report.js";

/**
 * Brings in orders from files outside of MySide, and sends reports there. Another service is only asked before a transaction
 * and never in one, because a transaction keeps everyone else waiting.
 */
export function orderExchangeRoutes(db: Database, tenantId: string, files: FileStore): Router {
  const router = Router();
  const toId = idsFor(tenantId, files.source);

  /** Reads the file. Nothing of it is kept. */
  const judgeFile = ({ bytes }: FileContent) => {
    const content = bytes ? readOrderFile(bytes) : refuseFile("too_large");
    if ("problems" in content) return { content, verdict: null };
    return { content, verdict: judge(content.rows, readOrders(db), toId) };
  };

  router.get("/imports/orders/files", async (req, res) => {
    allowed(req);
    const list = await files.list(whileWaiting(res));
    await stillAllowed(req);
    res.json(OrderFilesResponseSchema.parse(list));
  });

  router.post("/imports/orders/preview", async (req, res) => {
    allowed(req);
    const { fileId } = parseInput(PreviewOrderImportRequestSchema, req.body);
    const read = await files.read(fileId, ORDER_IMPORT_LIMITS.bytes, whileWaiting(res));
    await stillAllowed(req);
    const { id, name, version, checksum } = read;
    const file = { id, name, version, checksum };
    const { content, verdict } = judgeFile(read);
    res.json(OrderImportPreviewSchema.parse(preview()));

    function preview(): OrderImportPreview {
      if (!verdict) return { status: "invalid", file, ...content };
      if (verdict.status !== "ready") return { ...verdict, file };
      const { added, known, repeated } = verdict;
      const isNew = new Set(added.map((order) => order.id));
      const orders = content.rows.flatMap(({ number, customer, quantity, pickupTime }) =>
        // Deleting it leaves the first line of an order that is there twice.
        isNew.delete(toId(number)) ? [{ number, customer, quantity, pickupTime }] : [],
      );
      const { day, ignoredColumns } = content;
      return { status: "ready", file, orders, known, repeated, day, ignoredColumns };
    }
  });

  router.post("/imports/orders/confirm", async (req, res) => {
    const { user } = allowed(req);
    const request = parseInput(ConfirmOrderImportRequestSchema, req.body);
    const earlier = findAnswer(db, user.id, request, ConfirmOrderImportResponseSchema);
    if (earlier) {
      res.json(earlier);
      return;
    }
    const read = await files.read(request.fileId, ORDER_IMPORT_LIMITS.bytes, whileWaiting(res));
    await stillAllowed(req);
    if (read.version !== request.version || read.checksum !== request.checksum) throw changed();
    res.json(
      performOnce(db, user.id, request, ConfirmOrderImportResponseSchema, () => {
        // Judged again on the orders as they are now, which nobody can change before the end of this transaction.
        const { verdict } = judgeFile(read);
        if (verdict?.status !== "ready") throw changed();
        receiveOrders(db, z.array(OrderSchema).parse(verdict.added));
        const { added, known } = verdict;
        return { added: added.length, known, orders: ordersResponse(db) };
      }),
    );
  });

  const readReport = () =>
    readTransaction(db, () => ({ orders: readOrders(db), version: readRecordsVersion(db) }));

  router.get("/reports/orders", (req, res) => {
    allowed(req);
    const { orders, version } = readReport();
    const canSend = files.send !== undefined;
    res.json(
      OrderReportSchema.parse({ recordsVersion: version, rows: reportRows(orders), canSend }),
    );
  });

  router.get("/reports/orders.csv", (req, res) => {
    allowed(req);
    const { orders, version } = readReport();
    res.attachment(`myside-orders-v${version}.csv`).type("text/csv; charset=utf-8");
    res.send(Buffer.from(reportFile(orders)));
  });

  router.post("/reports/orders/send", async (req, res) => {
    const { user } = allowed(req);
    if (!files.send) throw new HttpError("NOT_FOUND", "Not found");
    const request = parseInput(SendOrderReportRequestSchema, req.body);
    const earlier = findAnswer(db, user.id, request, SendOrderReportResponseSchema);
    if (earlier) {
      res.json(earlier);
      return;
    }
    const { orders, version } = readReport();
    if (version !== request.expectedRecordsVersion) throw changed();
    // The name comes from the request, so that repeating it after a lost answer finds the report that is there.
    const fileName = `myside-orders-v${version}-${request.actionId}.csv`;
    await files.send(fileName, reportFile(orders), whileWaiting(res));
    res.json(
      performOnce(db, user.id, request, SendOrderReportResponseSchema, () => ({ fileName })),
    );
  });

  return router;
}

/** Checked on every request. Only an owner whom the identity provider has signed in has this permission. */
function allowed(req: Request): MeResponse {
  const person = personOf(req);
  assertPermission(person, "orders.exchange");
  return person;
}

/** The same after the service has answered, which can take a while. */
async function stillAllowed(req: Request): Promise<void> {
  await personNow(req);
  allowed(req);
}

const changed = () =>
  new HttpError("STALE_VERSION", "Something has changed since this was shown. Look at it again.");

/** Ends when the person closes the page, so that nothing goes on for nobody. */
function whileWaiting(res: Response): AbortSignal {
  const cancelled = new AbortController();
  res.once("close", () => cancelled.abort());
  return cancelled.signal;
}
