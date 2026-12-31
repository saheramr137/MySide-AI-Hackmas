import { randomUUID } from "node:crypto";
import type { MeResponse } from "@myside/contracts";
import { performOnce } from "../../infrastructure/actions.js";
import { transaction, type Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import { assertPermission } from "../../middleware/session.js";
import type { DatasetAnalysis, DatasetPerson, Interpretation, StoredDataset } from "./analysis.js";
import {
  columnNameKey,
  DatasetSummarySchema,
  type ConfirmImportRequest,
  type ConfirmReadingsRequest,
  type DatasetSummary,
  type ImportPreview,
  type ColumnReading,
} from "@myside/contracts";
import { cleanName, isFormula, readCsv, type CsvTable } from "./csv.js";
import { addVersion, findDataset, openOwn, personFor, type NewVersion } from "./store.js";

/*
 * Importing takes two steps. The file is read and described, and only what the person then confirms becomes a dataset.
 */

const KEEP_MS = 30 * 60 * 1000;
const SAMPLES = 3;
const SAMPLE_LENGTH = 80;

/** There is no route that writes a dataset in any other way. Whose dataset it is, is asked separately. */
export const canImport = ({ permissions }: MeResponse) => permissions.includes("datasets.import");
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
        toConfirm: [...(field?.open ?? [])],
        missing: table.rows.length - cells.length,
        formulas: cells.filter(isFormula).length,
      };
    }),
  };
}

interface ConfirmedReading {
  reading: ColumnReading;
  currency?: string | undefined;
  decimal?: "point" | "comma" | undefined;
}

/** What the person said, in the words of the engine. Null leaves it to the values. */
function meaningOf({ reading, currency, decimal }: ConfirmedReading): Interpretation | null {
  switch (reading) {
    case "auto":
      return null;
    case "text":
      return { type: "text" };
    case "day_first":
    case "month_first":
      return { type: "date", order: reading };
    case "money":
      return { type: "money", ...(currency && { currency }), ...(decimal && { decimal }) };
    case "percent":
      return { type: "percent", ...(decimal && { decimal }) };
    default:
      // Always said, so that a later answer takes back an earlier one.
      return {
        ...{ type: "number", adds: reading === "quantity" || undefined },
        ...(decimal && { decimal }),
      };
  }
}

/**
 * The answers of #48 did not say whose a dataset is and whether others can use it. A repeated request then gets what the list says
 * now, so whoever cannot open the dataset any more is told that it does not exist.
 */
const firstAnswer = (db: Database, person: DatasetPerson) =>
  DatasetSummarySchema.or(
    DatasetSummarySchema.omit({ mine: true, shared: true }).transform((earlier) => {
      const { mine, shared } = findDataset(db, person, earlier.id).summary;
      return { ...earlier, mine, shared };
    }),
  );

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
  if (request.shared) assertPermission(person, "datasets.share");
  const action = { ...request, importId };
  const importer = personFor(tenantId, person);
  return performOnce(db, person.user.id, action, firstAnswer(db, importer), () => {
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
    // Only the person who imported a dataset may add to it. A missing one is reported in the same way.
    if (request.replaces) openOwn(db, importer, request.replaces.datasetId);

    const columns = chosen.map(({ name }) => name);
    const rows = table.rows.map((cells) => chosen.map(({ index }) => cells[index] ?? null));
    const interpretations = Object.fromEntries(
      chosen.flatMap((column) => {
        const meaning = meaningOf(column);
        return meaning ? [[column.name, meaning] as const] : [];
      }),
    );
    // What the analysis cannot use is refused now, and not when somebody asks about it.
    if (analysis && !describe(analysis, tenantId, person, { columns, rows, interpretations })) {
      throw new HttpError("BAD_REQUEST", "These columns cannot be used");
    }
    const shared = chosen.filter(({ fieldClass }) => fieldClass !== "personal");
    const read = (fields: typeof chosen) =>
      Object.fromEntries(fields.map(({ name }) => [name, "read" as const]));
    const version: NewVersion = {
      tenantId,
      title: request.title,
      source: "import",
      columns,
      rows,
      interpretations,
      replaces: request.replaces,
      policy: {
        grants: [
          // For this person, and not for everybody with the same role. One person must never have two grants.
          { to: { userId: importer.userId }, fields: read(chosen), rows: "all" },
          ...(request.shared && shared.length > 0
            ? [{ to: { role: "baker" }, fields: read(shared), rows: "all" as const }]
            : []),
        ],
        fieldClasses: Object.fromEntries(chosen.map(({ name, fieldClass }) => [name, fieldClass])),
      },
    };
    return addVersion(db, version, importer);
  });
}

/**
 * Settles how columns of one's own dataset are read, such as which currency "$" means. The records stay as they are, but their
 * meaning does not, so this is a new version. A kept view that used such a column says that it has changed.
 */
export function confirmReadings(
  db: Database,
  tenantId: string,
  person: MeResponse,
  datasetId: string,
  request: ConfirmReadingsRequest,
  analysis: DatasetAnalysis | undefined,
): DatasetSummary {
  assertCanImport(person);
  const action = { ...request, datasetId };
  return performOnce(db, person.user.id, action, DatasetSummarySchema, () => {
    const owner = personFor(tenantId, person);
    const { summary, access } = openOwn(db, owner, datasetId);
    const { columns, rows, interpretations: earlier = {} } = access.dataset;
    if (request.columns.some(({ name }) => !columns.includes(name))) {
      throw new HttpError("BAD_REQUEST", "There is no such column");
    }
    const said = new Map(request.columns.map((column) => [column.name, meaningOf(column)]));
    const interpretations = Object.fromEntries(
      columns.flatMap((name) => {
        const before = Object.hasOwn(earlier, name) ? earlier[name] : undefined;
        const now = said.get(name);
        // Saying which mark comes before the decimals does not take back which currency it is.
        const meaning = !said.has(name)
          ? before
          : now && before?.type === now.type
            ? { ...before, ...now }
            : now;
        return meaning ? [[name, meaning] as const] : [];
      }),
    );
    const { grants, fieldClasses, minGroupSize } = access.policy;
    const version: NewVersion = {
      tenantId,
      title: summary.title,
      source: "import",
      columns,
      rows,
      interpretations,
      policy: {
        grants,
        ...(fieldClasses && { fieldClasses }),
        ...(minGroupSize !== undefined && { minGroupSize }),
      },
      replaces: { datasetId, version: request.version },
    };
    if (analysis && !describe(analysis, tenantId, person, { columns, rows, interpretations })) {
      throw new HttpError("BAD_REQUEST", "These columns cannot be used");
    }
    return addVersion(db, version, owner);
  });
}

export function cancelImport(db: Database, tenantId: string, person: MeResponse, id: string): void {
  db.prepare("DELETE FROM dataset_imports WHERE id = ? AND tenant_id = ? AND user_id = ?").run(
    id,
    tenantId,
    person.user.id,
  );
}
