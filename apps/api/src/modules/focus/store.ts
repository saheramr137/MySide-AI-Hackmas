import { randomUUID } from "node:crypto";
import { FocusContentSchema, type FocusContent } from "@myside/contracts";
import { transaction, type Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import type { DatasetPerson } from "../dataset-api/analysis.js";
import type { Remembered, StoredWatch } from "./desk.js";
import { noteChange, type Conditional } from "../memory/search-copy.js";
import { aboutOf, isForAll } from "./measures.js";

/* What a person has confirmed about themselves. Every query names the workspace and the person, so nobody can reach what belongs to somebody else. */

/** With what stays on the server: the plan of a pinned answer, how a rule was understood, and which version was looked at last. */
export type StoredContent = Omit<Remembered, "id">;
type Owner = Pick<DatasetPerson, "tenantId" | "userId">;
export interface StoredFocus extends Remembered {
  version: number;
  datasetId: string | null;
  said: string | null;
  confirmedAt: number;
}

const MOST_PER_DATASET = 20;

interface Row {
  id: string;
  version: number;
  datasetId: string | null;
  content: string;
  said: string | null;
  confirmedAt: number;
}
const SELECT = `SELECT id, version, dataset_id AS datasetId, content, said, confirmed_at AS confirmedAt FROM focus_items
  WHERE tenant_id = ? AND user_id = ?`;

/** What cannot be read any more is left out, and never guessed. */
function readRow({ content, ...row }: Row): StoredFocus[] {
  try {
    const { content: own, ...more } = JSON.parse(content) as StoredContent;
    const parsed = FocusContentSchema.safeParse(own);
    return parsed.success ? [{ ...row, ...more, content: parsed.data }] : [];
  } catch {
    return [];
  }
}

/** For one dataset, with what holds for all of them. Without one, everything. */
export function listFocus(
  db: Database,
  { tenantId, userId }: Owner,
  datasetId?: string,
): StoredFocus[] {
  const rows = (datasetId === undefined
    ? db.prepare(`${SELECT} ORDER BY confirmed_at, id`).all(tenantId, userId)
    : db
        .prepare(`${SELECT} AND (dataset_id = ? OR dataset_id IS NULL) ORDER BY confirmed_at, id`)
        .all(tenantId, userId, datasetId)) as unknown as Row[];
  return rows.flatMap(readRow);
}

/** What a new one takes the place of. */
export const replacedBy = <One extends Remembered>(
  content: FocusContent,
  known: readonly One[],
): One | undefined =>
  known.find((one) => aboutOf(one.content) === aboutOf(content)) ??
  // Somebody has one usual target for a thing. Another length is another way to say it. One for a named period stays beside it.
  (content.kind === "goal" && isUsual(content)
    ? known.find(
        ({ content: one }) =>
          one.kind === "goal" &&
          isUsual(one) &&
          one.measure.field === content.measure.field &&
          one.measure.op === content.measure.op,
      )
    : undefined);
const isUsual = ({ period }: Extract<FocusContent, { kind: "goal" }>) =>
  period === undefined || period.kind === "latest";

const toStored = ({
  content,
  plan,
  basis,
  watch,
  counted,
  openIn,
  isLocal,
}: StoredContent): string =>
  JSON.stringify({ content, plan, basis, watch, counted, openIn, isLocal });

/** What the search copy can hold of it: the words of a situation, if they may leave the server at all. */
const copiedOf = ({ id, version, content, isLocal }: Remembered & { version: number }) =>
  ({
    ...{ id, version },
    when: content.kind === "situation" && !isLocal ? content.when : null,
  }) satisfies Conditional;
/** With the change itself, or not at all. */
const atOnce = <Result>(db: Database, change: () => Result): Result =>
  db.isTransaction ? change() : transaction(db, change);

/** Call it in a transaction, and only with what the person has confirmed. */
export function keepFocus(
  db: Database,
  person: DatasetPerson,
  datasetId: string,
  own: StoredContent,
  said: string | null,
): void {
  const { content } = own;
  const { tenantId, userId } = person;
  const known = listFocus(db, person, datasetId);
  const before = replacedBy(content, known);
  const stored = toStored(own);
  if (before) {
    db.prepare(
      `UPDATE focus_items SET about = ?, content = ?, said = ?, version = version + 1, confirmed_at = ?
       WHERE tenant_id = ? AND user_id = ? AND id = ?`,
    ).run(aboutOf(content), stored, said, Date.now(), tenantId, userId, before.id);
    const next = { ...own, id: before.id, version: before.version + 1 };
    noteChange(db, person, copiedOf(before), copiedOf(next));
    return;
  }
  if (known.length >= MOST_PER_DATASET)
    throw new HttpError("BAD_REQUEST", "There is too much to remember");
  const id = randomUUID();
  db.prepare("INSERT INTO focus_items VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)").run(
    id,
    tenantId,
    userId,
    isForAll(content) ? null : datasetId,
    aboutOf(content),
    stored,
    said,
    Date.now(),
  );
  noteChange(db, person, null, copiedOf({ ...own, id, version: 1 }));
}

const notFound = () => new HttpError("NOT_FOUND", "Nothing like that is remembered");

/** Changes it if it is still as the person has seen it. */
export function changeFocus(
  db: Database,
  person: DatasetPerson,
  id: string,
  version: number,
  own: StoredContent,
): void {
  const { tenantId, userId } = person;
  const { content } = own;
  const stored = toStored(own);
  const known = listFocus(db, person);
  const before = known.find((one) => one.id === id);
  if (!before) throw notFound();
  if (before.content.kind !== content.kind)
    throw new HttpError("BAD_REQUEST", "This is something else");
  const isTaken = known.some(
    (one) =>
      one.id !== id &&
      one.datasetId === before.datasetId &&
      aboutOf(one.content) === aboutOf(content),
  );
  if (isTaken) throw new HttpError("BAD_REQUEST", "There is one like that already");
  atOnce(db, () => {
    const { changes } = db
      .prepare(
        `UPDATE focus_items SET about = ?, content = ?, version = version + 1, confirmed_at = ?
         WHERE tenant_id = ? AND user_id = ? AND id = ? AND version = ?`,
      )
      .run(aboutOf(content), stored, Date.now(), tenantId, userId, id, version);
    if (changes === 0) throw new HttpError("STALE_VERSION", "It has been changed since");
    noteChange(db, person, copiedOf(before), copiedOf({ ...own, id, version: version + 1 }));
  });
}

/** Notes which version was looked at, which is no change of the rule itself. Someone who edits it meanwhile keeps their version. */
export function keepWatch(
  db: Database,
  { tenantId, userId }: DatasetPerson,
  item: StoredFocus,
  watch: StoredWatch | undefined,
): void {
  db.prepare(
    `UPDATE focus_items SET content = ? WHERE tenant_id = ? AND user_id = ? AND id = ? AND version = ?`,
  ).run(toStored({ ...item, watch }), tenantId, userId, item.id, item.version);
}

/** Everything, or everything about one dataset. Returns how many there were. */
export function clearFocus(db: Database, person: Owner, datasetId: string | null): number {
  const { tenantId, userId } = person;
  return atOnce(db, () => {
    for (const one of listFocus(db, person))
      if (datasetId === null || one.datasetId === datasetId)
        noteChange(db, person, copiedOf(one), null);
    const { changes } =
      datasetId === null
        ? db
            .prepare("DELETE FROM focus_items WHERE tenant_id = ? AND user_id = ?")
            .run(tenantId, userId)
        : db
            .prepare(
              "DELETE FROM focus_items WHERE tenant_id = ? AND user_id = ? AND dataset_id = ?",
            )
            .run(tenantId, userId, datasetId);
    return Number(changes);
  });
}

/** What everybody has told about a dataset goes with it, also from the search copy. Call it before the dataset is deleted, in the same transaction. */
export function forgetWithDataset(db: Database, tenantId: string, datasetId: string): void {
  const people = db
    .prepare(
      "SELECT DISTINCT user_id AS userId FROM focus_items WHERE tenant_id = ? AND dataset_id = ?",
    )
    .all(tenantId, datasetId) as unknown as { userId: string }[];
  for (const { userId } of people) clearFocus(db, { tenantId, userId }, datasetId);
}

export function forgetFocus(db: Database, person: DatasetPerson, id: string): boolean {
  const { tenantId, userId } = person;
  return atOnce(db, () => {
    const before = listFocus(db, person).find((one) => one.id === id);
    if (before) noteChange(db, person, copiedOf(before), null);
    const { changes } = db
      .prepare("DELETE FROM focus_items WHERE tenant_id = ? AND user_id = ? AND id = ?")
      .run(tenantId, userId, id);
    return changes > 0;
  });
}
