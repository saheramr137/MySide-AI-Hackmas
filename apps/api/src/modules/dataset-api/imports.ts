import { randomUUID } from "node:crypto";
import type { MeResponse } from "@myside/contracts";
import { performOnce } from "../../infrastructure/actions.js";
import { transaction, type Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import type { DatasetAnalysis, Interpretation, StoredDataset } from "./analysis.js";
import {
  columnNameKey,
  DatasetSummarySchema,
  type ConfirmImportRequest,
  type DatasetSummary,
  type ImportPreview,
  type ColumnReading,
} from "@myside/contracts";
import { cleanName, isFormula, readCsv, type CsvTable } from "./csv.js";
import { addVersion, openDataset, personFor } from "./store.js";

/*
 * Importing takes two steps. The file is read and described, and only what the person then confirms becomes a dataset.
 */

const KEEP_MS = 30 * 60 * 1000;
const SAMPLES = 3;
const SAMPLE_LENGTH = 80;

/**
 * Only an owner with a real account manages data. A visitor's demonstration has an owner too, who could be anybody.
 * There is no route that writes a dataset in any other way.
 */
export const canImport = ({ role, demo }: MeResponse) => role === "owner" && !demo;
export function assertCanImport(person: MeResponse): void {
  if (!canImport(person)) throw new HttpError("FORBIDDEN", "Your account cannot import data");
}

/** The importer's own view of columns that nobody else can open yet. */
function describe(
  analysis: DatasetAnalysis | undefined,
  tenantId: string,
  person: MeResponse,
  table: Pick<StoredDataset, "columns" | "rows" | "interpretations">,
) {
  const id = "import";
  const fields = Object.fromEntries(table.columns.map((name) => [name, "read" as const]));
  return analysis?.describe({
    dataset: { ...table, id, tenantId, version: 1 },
    policy: {
      tenantId,
      datasetId: id,
      grants: [{ to: { userId: person.user.id }, fields, rows: "all" }],
    },
    person: { ...personFor(tenantId, person), roles: [] },
  });
}

export function startImport(
  db: Database,
  tenantId: string,
  person: MeResponse,
  file: Uint8Array,
  analysis: DatasetAnalysis | undefined,
): ImportPreview {
  assertCanImport(person);
  const table = readCsv(file);
  if ("status" in table) return table;
  const names = table.columns.map(({ name }) => name);
  const described = describe(analysis, tenantId, person, { columns: names, rows: table.rows });
  const importId = randomUUID();
  transaction(db, () => {
    // One at a time for each person, so that files that nobody confirms do not add up.
    db.prepare(
      "DELETE FROM dataset_imports WHERE created_at < ? OR (tenant_id = ? AND user_id = ?)",
    ).run(Date.now() - KEEP_MS, tenantId, person.user.id);
    db.prepare("INSERT INTO dataset_imports VALUES (?, ?, ?, ?, ?)").run(
      importId,
      tenantId,
      person.user.id,
      JSON.stringify(table),
      Date.now(),
    );
  });
  return {
    status: "ready",
    importId,
    rowCount: table.rows.length,
    columns: table.columns.map(({ name, renamed }, index) => {
      const cells = table.rows.flatMap((row) => row[index] ?? []);
      const field = described?.fields.find((one) => one.name === name);
      return {
        index,
        name,
        renamed,
        samples: [...new Set(cells)].slice(0, SAMPLES).map((cell) => cell.slice(0, SAMPLE_LENGTH)),
        type: field?.type ?? null,
        unclear: field?.unclear ? [...field.unclear] : null,
        missing: table.rows.length - cells.length,
        formulas: cells.filter(isFormula).length,
      };
    }),
  };
}

const READINGS: Record<ColumnReading, Interpretation | null> = {
  auto: null,
  text: { type: "text" },
  number: { type: "number" },
  day_first: { type: "date", order: "day_first" },
  month_first: { type: "date", order: "month_first" },
};

/** Makes the dataset once. Afterwards the file is gone, so it cannot be confirmed again in another way. */
export function confirmImport(
  db: Database,
  tenantId: string,
  person: MeResponse,
  importId: string,
  request: ConfirmImportRequest,
  analysis: DatasetAnalysis | undefined,
): DatasetSummary {
  assertCanImport(person);
  const action = { ...request, importId };
  return performOnce(db, person.user.id, action, DatasetSummarySchema, () => {
    const row = db
      .prepare(
        `DELETE FROM dataset_imports WHERE id = ? AND tenant_id = ? AND user_id = ?
         RETURNING content, created_at AS createdAt`,
      )
      .get(importId, tenantId, person.user.id) as
      { content: string; createdAt: number } | undefined;
    if (!row) throw new HttpError("NOT_FOUND", "There is no such import");
    if (row.createdAt < Date.now() - KEEP_MS) {
      throw new HttpError("PREVIEW_EXPIRED", "This import is too old");
    }
    const table = JSON.parse(row.content) as CsvTable;
    const chosen = request.columns.map((column) => ({ ...column, name: cleanName(column.name) }));
    const isUnique = (values: unknown[]) => new Set(values).size === values.length;
    if (
      !chosen.every(({ index, name }) => index < table.columns.length && name !== "") ||
      !isUnique(chosen.map(({ index }) => index)) ||
      !isUnique(chosen.map(({ name }) => columnNameKey(name)))
    ) {
      throw new HttpError("BAD_REQUEST", "Each column needs a name of its own");
    }
    // Only somebody who can open a dataset may add to it. A missing one is reported in the same way.
    if (request.replaces) {
      openDataset(db, personFor(tenantId, person), request.replaces.datasetId);
    }

    const columns = chosen.map(({ name }) => name);
    const rows = table.rows.map((cells) => chosen.map(({ index }) => cells[index] ?? null));
    const interpretations = Object.fromEntries(
      chosen.flatMap(({ name, reading }) => {
        const meaning = READINGS[reading];
        return meaning ? [[name, meaning] as const] : [];
      }),
    );
    // What the analysis cannot use is refused now, and not when somebody asks about it.
    if (analysis && !describe(analysis, tenantId, person, { columns, rows, interpretations })) {
      throw new HttpError("BAD_REQUEST", "These columns cannot be used");
    }
    const shared = chosen.filter(({ fieldClass }) => fieldClass !== "personal");
    const read = (fields: typeof chosen) =>
      Object.fromEntries(fields.map(({ name }) => [name, "read" as const]));
    return addVersion(db, {
      tenantId,
      title: request.title,
      source: "import",
      columns,
      rows,
      interpretations,
      replaces: request.replaces,
      policy: {
        grants: [
          { to: { role: "owner" }, fields: read(chosen), rows: "all" },
          ...(request.shared && shared.length > 0
            ? [{ to: { role: "baker" }, fields: read(shared), rows: "all" as const }]
            : []),
        ],
        fieldClasses: Object.fromEntries(chosen.map(({ name, fieldClass }) => [name, fieldClass])),
      },
    });
  });
}

export function cancelImport(db: Database, tenantId: string, person: MeResponse, id: string): void {
  db.prepare("DELETE FROM dataset_imports WHERE id = ? AND tenant_id = ? AND user_id = ?").run(
    id,
    tenantId,
    person.user.id,
  );
}
