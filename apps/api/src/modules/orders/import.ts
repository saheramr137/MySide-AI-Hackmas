import { createHash } from "node:crypto";
import {
  ClockTimeSchema,
  ORDER_IMPORT_LIMITS,
  type ImportedOrder,
  type Order,
  type OrderConflict,
  type OrderImportProblem,
} from "@myside/contracts";
import { readCsv } from "../../infrastructure/csv.js";

/*
 * What a file with orders says, and what it would do to the orders that are here. Without network and database, so that
 * every rule can be tried directly. The rules: docs/contracts.md#importing-orders
 */

/** Why a cell cannot be used. */
class Wrong {
  constructor(readonly reason: Reason) {}
}
type Column = NonNullable<OrderImportProblem["column"]>;
type Reason = OrderImportProblem["reason"];

const REQUIRED = ["order_id", "customer", "quantity", "pickup_time"] as const;
const COLUMNS: readonly string[] = [...REQUIRED, "pickup_date"];
/** Wide enough for an export with many columns that are left out. */
const CSV_LIMITS = { rows: ORDER_IMPORT_LIMITS.rows, columns: 50, cellLength: 1000 };

export interface OrderRow extends ImportedOrder {
  line: number;
}
interface Invalid {
  problems: OrderImportProblem[];
  problemCount: number;
}
export interface OrderFile {
  rows: OrderRow[];
  day: string | null;
  ignoredColumns: string[];
}

const invalid = (problems: OrderImportProblem[]): Invalid => ({
  problems: problems.slice(0, ORDER_IMPORT_LIMITS.problems),
  problemCount: problems.length,
});
/** Something that is wrong with the file as a whole. */
export const refuseFile = (
  reason: Reason,
  line: number | null = null,
  column: Column | null = null,
): Invalid => invalid([{ line, column, reason }]);

export function readOrderFile(bytes: Uint8Array): OrderFile | Invalid {
  const table = readCsv(bytes, CSV_LIMITS);
  if ("refused" in table) return refuseFile(table.refused, table.line);

  // "Order ID" and "order-id" are what people call "order_id".
  const names = table.header.map((name) =>
    visible(name)
      .toLowerCase()
      .replace(/[\s-]+/g, "_"),
  );
  const wrong = COLUMNS.flatMap((column): OrderImportProblem[] => {
    const count = names.filter((name) => name === column).length;
    const isMissing = count === 0 && column !== "pickup_date";
    if (!isMissing && count <= 1) return [];
    const reason = isMissing ? "missing_column" : "repeated_column";
    return [{ line: null, column: column as Column, reason }];
  });
  if (wrong.length > 0) return invalid(wrong);

  const problems: OrderImportProblem[] = [];
  let day: string | null = null;
  const rows = table.rows.flatMap(({ cells, line }): OrderRow[] => {
    const read = <T>(column: Column, reader: (text: string) => T | Wrong): T | undefined => {
      const value = reader(cells[names.indexOf(column)]?.trim() ?? "");
      if (!(value instanceof Wrong)) return value;
      problems.push({ line, column, reason: value.reason });
      return undefined;
    };
    const number = read("order_id", readText(ORDER_IMPORT_LIMITS.numberLength));
    const customer = read("customer", readText(ORDER_IMPORT_LIMITS.customerLength));
    const quantity = read("quantity", readQuantity);
    const pickupTime = read("pickup_time", readTime);
    const date = names.includes("pickup_date") ? read("pickup_date", readDate) : undefined;
    if (date !== undefined) {
      day ??= date;
      // MySide knows one day. Tomorrow's orders would look like today's.
      if (day !== date) problems.push({ line, column: "pickup_date", reason: "different_day" });
    }
    const isWhole =
      number !== undefined &&
      customer !== undefined &&
      quantity !== undefined &&
      pickupTime !== undefined;
    return isWhole ? [{ line, number, customer, quantity, pickupTime }] : [];
  });
  if (problems.length > 0) return invalid(problems);
  const ignoredColumns = table.header
    .filter((_, index) => !COLUMNS.includes(names[index] ?? ""))
    .map((name) => visible(name).slice(0, 80))
    .filter(Boolean);
  return { rows, day, ignoredColumns };
}

/**
 * Letters that nobody sees could make two names look the same, or turn a line of text around. The marks that Arabic and
 * Persian texts really use (U+200C to U+200F) are not among them.
 */
const INVISIBLE =
  // eslint-disable-next-line no-control-regex -- finding them is the point
  /[\u0000-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffd]/;
const visible = (text: string) => text.replace(new RegExp(INVISIBLE, "g"), " ").trim();

const readText = (length: number) => (text: string) => {
  if (text === "") return new Wrong("empty");
  if (INVISIBLE.test(text) || !/[\p{L}\p{N}]/u.test(text)) {
    return new Wrong("unreadable_text");
  }
  // The same word can be written with different characters, depending on the program.
  const same = text.normalize("NFC");
  return same.length > length ? new Wrong("too_long") : same;
};

function readQuantity(text: string) {
  if (text === "") return new Wrong("empty");
  if (!/^\d{1,9}$/.test(text)) return new Wrong("not_a_whole_number");
  const value = Number(text);
  const isInRange = value >= 1 && value <= ORDER_IMPORT_LIMITS.quantity;
  return isInRange ? value : new Wrong("out_of_range");
}

/** "9:05" and "09:05:00" are how spreadsheets write "09:05". */
function readTime(text: string) {
  if (text === "") return new Wrong("empty");
  const time = text.replace(/^(\d{1,2}:\d{2}):00$/, "$1").padStart(5, "0");
  return ClockTimeSchema.safeParse(time).success ? time : new Wrong("not_a_time");
}

function readDate(text: string) {
  if (text === "") return new Wrong("empty");
  const isDate =
    /^\d{4}-\d{2}-\d{2}$/.test(text) &&
    !Number.isNaN(Date.parse(text)) &&
    new Date(text).toISOString().startsWith(text);
  return isDate ? text : new Wrong("not_a_date");
}

/**
 * Gives an order the same ID each time it is imported, and another one if it comes from somewhere else. The organization and
 * the source are only a fingerprint. The number stays readable, so that a report can name the order as its source does.
 */
export function idsFor(tenantId: string, source: readonly string[]) {
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([tenantId, ...source]))
    .digest("hex")
    .slice(0, 16);
  return (number: string) => `${source[0] ?? "import"}-${fingerprint}-${number}`;
}
/** The number that the source gave, or the ID of an order that was not imported. */
export const numberOf = (id: string) => id.replace(/^[a-z]+-[0-9a-f]{16}-/, "");

export type Judgement =
  | { status: "ready"; added: Order[]; known: number; repeated: number }
  | { status: "conflict"; conflicts: OrderConflict[] }
  | ({ status: "invalid" } & Invalid);

const COMPARED = ["customer", "quantity", "pickupTime"] as const;

/** What the rows would do to the orders that are here. What is completed is never compared, because it is work done here. */
export function judge(
  rows: readonly OrderRow[],
  stored: readonly Order[],
  toId: (number: string) => string,
): Judgement {
  const here = new Map(stored.map((order) => [order.id, order]));
  const seen = new Map<string, OrderRow>();
  const added: Order[] = [];
  const conflicts: OrderConflict[] = [];
  let known = 0;
  let repeated = 0;

  for (const row of rows) {
    const id = toId(row.number);
    const earlier = seen.get(id);
    const other = earlier ?? here.get(id);
    if (!other) {
      const { customer, quantity, pickupTime } = row;
      added.push({ id, customer, quantity, completed: 0, pickupTime });
    } else {
      const against = earlier ? "file" : "orders";
      const { number, line } = row;
      const differences = COMPARED.filter((field) => other[field] !== row[field]).map((field) => ({
        ...({ number, line, against, field, current: other[field], incoming: row[field] } as const),
      }));
      conflicts.push(...differences);
      if (differences.length === 0 && earlier) repeated += 1;
      else if (differences.length === 0) known += 1;
    }
    if (!earlier) seen.set(id, row);
  }

  if (conflicts.length > 0) return { status: "conflict", conflicts };
  const total = [...stored, ...added].reduce((sum, { quantity }) => sum + quantity, 0);
  if (added.length > 0 && total > ORDER_IMPORT_LIMITS.totalQuantity) {
    return { status: "invalid", ...refuseFile("too_many_in_all", null, "quantity") };
  }
  return { status: "ready", added, known, repeated };
}
