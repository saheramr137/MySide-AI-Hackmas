import { ORDER_IMPORT_LIMITS } from "@myside/contracts";
import { writeCsv } from "../../infrastructure/csv.js";
import { HttpError } from "../../middleware/errors.js";
import type { FileStore } from "./file-store.js";

const { signal } = new AbortController();

/**
 * Tries each thing that the app does with the service, and says which of them work. It names no file and stores nothing here.
 * If reports can be sent, one small made-up file is added to their folder. Repeating the check does not add another one.
 */
export async function checkFiles(files: FileStore, say: (line: string) => void): Promise<boolean> {
  let isWorking = true;
  const attempt = async (what: string, work: () => Promise<string>) => {
    try {
      say(`Works: ${what}. ${await work()}`);
    } catch (error) {
      isWorking = false;
      say(`FAILS: ${what}. ${error instanceof HttpError ? error.code : "Unexpected error"}`);
    }
  };

  let newest: string | undefined;
  await attempt("listing the folder for orders", async () => {
    const list = await files.list(signal);
    newest = list.files[0]?.id;
    return `CSV files: ${list.files.length}`;
  });
  const { bytes: limit } = ORDER_IMPORT_LIMITS;
  if (newest !== undefined) {
    const id = newest;
    await attempt("downloading the newest file, with the right checksum", async () => {
      const { bytes } = await files.read(id, limit, signal);
      return bytes
        ? `Bytes: ${bytes.length}`
        : "It is too large to import, so it was not downloaded";
    });
  } else {
    say("Not tried: downloading. There is no CSV file to try it with.");
    isWorking = false;
  }
  const { send } = files;
  if (send) {
    const file = writeCsv([["order_id"], ["made-up"], ["تجربة"]]);
    await attempt("sending a report, twice, as after a lost answer", async () => {
      await send("myside-connection-check.csv", file, signal);
      await send("myside-connection-check.csv", file, signal);
      return "One file is in the folder for reports";
    });
  } else {
    say("Not tried: sending a report. It is not configured, so reports can only be downloaded.");
  }
  return isWorking;
}
