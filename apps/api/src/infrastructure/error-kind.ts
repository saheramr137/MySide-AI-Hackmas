/** Of JavaScript, of a request that took too long, and of data that does not fit its contract. */
const NAMES = [
  "TypeError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "AbortError",
  "TimeoutError",
  "ZodError",
];
/** Of Node.js: files, the disk, and a database that is closed already. */
const CODES = [
  "EACCES",
  "EBUSY",
  "EIO",
  "EMFILE",
  "ENOENT",
  "ENOSPC",
  "EPERM",
  "EROFS",
  "ERR_INVALID_STATE",
];
/** By the low byte of its number (https://sqlite.org/rescode.html). The rest is detail. */
const SQLITE = new Map([
  [5, "busy"],
  [6, "locked"],
  [8, "read-only"],
  [10, "disk error"],
  [11, "damaged"],
  [13, "full"],
  [14, "cannot open"],
  [19, "constraint"],
  [26, "not a database"],
]);

/**
 * All that the log may say about an unexpected error. Its message, stack and cause, and whatever is attached to it, can hold
 * records, names or tokens: a parser quotes what it was reading. So every word comes from here, and none from the error.
 * Never throws, because the second error would be logged whole. Nothing is converted, only compared.
 */
export function errorKind(error: unknown): string {
  try {
    if (!(error instanceof Error)) return "not an error";
    const { code } = error as { code?: unknown };
    if (code === "ERR_SQLITE_ERROR") {
      const { errcode } = error as { errcode?: unknown };
      return `SQLite ${sqliteKind(errcode)}`;
    }
    const { name } = error;
    return CODES.find((one) => one === code) ?? NAMES.find((one) => one === name) ?? "Error";
  } catch {
    return "Error";
  }
}

function sqliteKind(errcode: unknown): string {
  // SQLite's own are positive and fit into 32 bits.
  const isCode = typeof errcode === "number" && errcode > 0 && (errcode | 0) === errcode;
  return (isCode && SQLITE.get(errcode & 0xff)) || "error";
}
