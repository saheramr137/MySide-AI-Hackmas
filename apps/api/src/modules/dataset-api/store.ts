import { randomUUID } from "node:crypto";
import type { MeResponse } from "@myside/contracts";
import { transaction, type Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import type { DatasetAccess, DatasetPerson, DatasetPolicy, StoredDataset } from "./analysis.js";
import type { DatasetSummary } from "@myside/contracts";
import { forgetWithDataset } from "../focus/store.js";

/*
 * Datasets, their versions and who may use them. A version never changes, and every query names the tenant.
 */

/** Of the records of one organization together, as they are stored. A demonstration has 16 MB for everything. */
const MAX_STORED = 8_000_000;
const MAX_DATASETS = 30;

export const personFor = (tenantId: string, { user, role }: MeResponse): DatasetPerson => ({
  tenantId,
  userId: user.id,
  roles: [role],
});

interface DatasetRow {
  id: string;
  title: string;
  source: DatasetSummary["source"];
  version: number;
  policy: string;
  policyVersion: number;
  columns: string;
  interpretations: string;
}

const SELECT = `
  SELECT id, title, source, latest_version AS version, policy, policy_version AS policyVersion, columns,
    interpretations
  FROM datasets JOIN dataset_versions AS versions
    ON versions.tenant_id = datasets.tenant_id AND dataset_id = id AND versions.version = latest_version
  WHERE datasets.tenant_id = ?`;

/** An import belongs to the person that it is granted to by name, and never to everybody with a role. */
const isOwn = (
  { source, policy }: Pick<DatasetRow, "source" | "policy">,
  { userId }: DatasetPerson,
) =>
  source === "import" &&
  (JSON.parse(policy) as DatasetPolicy).grants.some(
    ({ to }) => "userId" in to && to.userId === userId,
  );

const toSummary = (
  row: Pick<DatasetRow, "id" | "title" | "version" | "source" | "policy">,
  person: DatasetPerson,
): DatasetSummary => ({
  id: row.id,
  title: row.title,
  version: row.version,
  source: row.source,
  mine: isOwn(row, person),
  shared: (JSON.parse(row.policy) as DatasetPolicy).grants.some(({ to }) => "role" in to),
});

/** The one grant for this person, if it gives them any field. With two, nobody has decided what holds. */
function grantOf(row: DatasetRow, { userId, roles }: DatasetPerson) {
  const { grants } = JSON.parse(row.policy) as DatasetPolicy;
  const own = grants.filter(({ to }) =>
    "userId" in to ? to.userId === userId : roles.includes(to.role),
  );
  const [grant] = own;
  const columns = JSON.parse(row.columns) as string[];
  if (!grant || own.length > 1) return null;
  return columns.some((name) => Object.hasOwn(grant.fields, name)) ? grant : null;
}

export function listDatasets(db: Database, person: DatasetPerson): DatasetSummary[] {
  const rows = db
    .prepare(`${SELECT} ORDER BY source DESC, title, id`)
    .all(person.tenantId) as unknown as DatasetRow[];
  return rows.filter((row) => grantOf(row, person) !== null).map((row) => toSummary(row, person));
}

const notFound = () => new HttpError("NOT_FOUND", "There is no such dataset");

/** The latest version without its records, if this person may use it. A missing one and a forbidden one are reported alike. */
export function findDataset(db: Database, person: DatasetPerson, datasetId: string) {
  const row = db.prepare(`${SELECT} AND id = ?`).get(person.tenantId, datasetId) as
    DatasetRow | undefined;
  const grant = row && grantOf(row, person);
  if (!row || !grant) throw notFound();
  return {
    row,
    person,
    grant,
    summary: toSummary(row, person),
    policyVersion: row.policyVersion,
    policy: JSON.parse(row.policy) as DatasetPolicy,
    columns: JSON.parse(row.columns) as string[],
  };
}
export type FoundDataset = ReturnType<typeof findDataset>;

/**
 * An earlier version, with the access of now: the same grant, and only the columns that it names. Null if it is not there. Whoever asks decides
 * whether this person has ever had that version.
 */
export function versionBefore(
  db: Database,
  found: FoundDataset,
  version: number,
): DatasetAccess | null {
  const { row, person } = found;
  const older = db
    .prepare(
      `SELECT columns, interpretations FROM dataset_versions
       WHERE tenant_id = ? AND dataset_id = ? AND version = ?`,
    )
    .get(person.tenantId, row.id, version) as
    Pick<DatasetRow, "columns" | "interpretations"> | undefined;
  if (!older || version >= row.version) return null;
  return accessTo(db, {
    ...found,
    row: { ...row, ...older, version },
    columns: JSON.parse(older.columns) as string[],
  });
}

/** Reads the records of the version that was found. */
export function accessTo(
  db: Database,
  { row, person, policy, columns }: FoundDataset,
): DatasetAccess {
  const { rows } = db
    .prepare(
      `SELECT rows FROM dataset_versions
       WHERE tenant_id = ? AND dataset_id = ? AND version = ?`,
    )
    .get(person.tenantId, row.id, row.version) as { rows: string };
  const dataset: StoredDataset = {
    id: row.id,
    tenantId: person.tenantId,
    version: row.version,
    columns,
    rows: JSON.parse(rows) as StoredDataset["rows"],
    interpretations: JSON.parse(row.interpretations) as NonNullable<
      StoredDataset["interpretations"]
    >,
  };
  return { dataset, policy, person };
}

/** The same with its records. */
export function openDataset(db: Database, person: DatasetPerson, datasetId: string) {
  const found = findDataset(db, person, datasetId);
  return { ...found, access: accessTo(db, found) };
}

/** One's own dataset, for changing it. Somebody else's is reported like one that is not there. */
export function openOwn(db: Database, person: DatasetPerson, datasetId: string) {
  const opened = openDataset(db, person, datasetId);
  if (!opened.summary.mine) throw notFound();
  return opened;
}

/**
 * Deletes everything that MySide holds about a dataset, for everybody who used it: all versions, kept views, conversations,
 * files that were not confirmed yet, and the answers to repeated requests, which hold its title and the names of its columns.
 */
export function deleteDataset(db: Database, person: DatasetPerson, datasetId: string): void {
  transaction(db, () => {
    openOwn(db, person, datasetId);
    const { tenantId, userId } = person;
    forgetWithDataset(db, tenantId, datasetId);
    // Versions and kept views go with it.
    db.prepare("DELETE FROM datasets WHERE tenant_id = ? AND id = ?").run(tenantId, datasetId);
    db.prepare("DELETE FROM dataset_conversations WHERE tenant_id = ? AND dataset_id = ?").run(
      tenantId,
      datasetId,
    );
    db.prepare("DELETE FROM dataset_imports WHERE tenant_id = ? AND user_id = ?").run(
      tenantId,
      userId,
    );
    db.prepare(
      "DELETE FROM actions WHERE ? IN (response ->> '$.id', response ->> '$.datasetId')",
    ).run(datasetId);
  });
}

export interface NewVersion {
  tenantId: string;
  title: string;
  source: DatasetSummary["source"];
  columns: readonly string[];
  rows: StoredDataset["rows"];
  interpretations: NonNullable<StoredDataset["interpretations"]>;
  policy: Pick<DatasetPolicy, "grants" | "fieldClasses" | "minGroupSize">;
  /** Set for a new version of an existing dataset, with the version that the writer has seen. */
  replaces?: { datasetId: string; version: number } | null;
  /** Only for examples, which have fixed IDs. */
  id?: string;
}

/** Stores a version that never changes. Call it in a transaction. */
export function addVersion(
  db: Database,
  input: NewVersion,
  person?: DatasetPerson,
): DatasetSummary {
  const { tenantId, title, source, replaces } = input;
  const id = replaces?.datasetId ?? input.id ?? randomUUID();
  const version = (replaces?.version ?? 0) + 1;
  const policy = JSON.stringify({ ...input.policy, tenantId, datasetId: id });
  const rows = JSON.stringify(input.rows);

  const { size } = db
    .prepare(
      "SELECT ifnull(sum(length(rows)), 0) AS size FROM dataset_versions WHERE tenant_id = ?",
    )
    .get(tenantId) as { size: number };
  if (size + rows.length > MAX_STORED) {
    throw new HttpError("BAD_REQUEST", "There is no room for more records");
  }
  if (replaces) {
    const { changes } = db
      .prepare(
        `UPDATE datasets SET title = ?, latest_version = ?, policy = ?, policy_version = policy_version + 1
         WHERE tenant_id = ? AND id = ? AND latest_version = ? AND source = 'import'`,
      )
      .run(title, version, policy, tenantId, id, replaces.version);
    if (changes === 0) throw new HttpError("STALE_VERSION", "The dataset has changed since");
  } else {
    const { count } = db
      .prepare("SELECT count(*) AS count FROM datasets WHERE tenant_id = ?")
      .get(tenantId) as { count: number };
    if (count >= MAX_DATASETS) throw new HttpError("BAD_REQUEST", "There are too many datasets");
    db.prepare("INSERT INTO datasets VALUES (?, ?, ?, ?, ?, ?, 1)").run(
      tenantId,
      id,
      title,
      source,
      version,
      policy,
    );
  }
  db.prepare("INSERT INTO dataset_versions VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    tenantId,
    id,
    version,
    JSON.stringify(input.columns),
    rows,
    JSON.stringify(input.interpretations),
    Date.now(),
  );
  const row = { id, title, version, source, policy };
  return toSummary(row, person ?? { tenantId, userId: "", roles: [] });
}
