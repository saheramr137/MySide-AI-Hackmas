import { createHash } from "node:crypto";
import { z } from "zod";
import { HttpError } from "../../middleware/errors.js";
import type { FileStore } from "../../modules/files/file-store.js";

export interface BoxOptions {
  /** A Sprites connector, which adds the credential on the way: everything in front of "/folders" and "/files". */
  baseUrl: string;
  ordersFolder: string;
  /** Where files are sent: everything in front of "/files/content". Without it, nothing can be sent. */
  uploadUrl?: string | undefined;
  reportsFolder?: string | undefined;
  timeoutMs?: number;
  /** Where Box may send us for the content of a file. Replaced in tests. */
  isDownloadAddress?: (url: URL) => boolean;
}

/** Box answers a download with an address there. No credential is ever sent to it. */
export const isBoxDownload = ({ protocol, hostname, port, username }: URL) =>
  protocol === "https:" && hostname.endsWith(".boxcloud.com") && port === "" && username === "";

const MAX_ANSWER_BYTES = 2_000_000;
/** The most that Box lists at once. */
const PAGE = 1000;

const id = z.string().regex(/^\d+$/);
const sha1 = z.string().regex(/^[0-9a-f]{40}$/);
const FolderSchema = z.object({
  total_count: z.number(),
  entries: z.array(
    z.object({
      type: z.string(),
      id: z.string(),
      name: z.string().min(1),
      size: z.number().optional(),
      modified_at: z.string().nullish(),
    }),
  ),
});
const FileSchema = z.object({
  id,
  name: z.string().min(1),
  size: z.number(),
  parent: z.object({ id }).nullable(),
  file_version: z.object({ id, sha1 }),
});
const same = z.object({ sha1 });
const NameTakenSchema = z.object({
  context_info: z.object({ conflicts: z.union([same, z.array(same)]) }),
});

/** Box's API for files. Tries once, because the person sees the result and can try again. */
export function box(options: BoxOptions): FileStore {
  const { ordersFolder, uploadUrl, reportsFolder } = options;
  const { timeoutMs = 20_000, isDownloadAddress = isBoxDownload } = options;
  const base = options.baseUrl.replace(/\/+$/, "");

  /** Every failure becomes a safe one. A person who has left is not a failure. */
  async function guard<T>(
    signal: AbortSignal,
    work: (deadline: AbortSignal) => Promise<T>,
  ): Promise<T> {
    try {
      return await work(AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]));
    } catch (error) {
      if (error instanceof HttpError) throw error;
      if (!signal.aborted) report(error);
      if (error instanceof StatusError) {
        if (error.status === 429) {
          throw new HttpError("RATE_LIMITED", "Box is busy", {
            retryAfterSeconds: error.retryAfter,
          });
        }
        if ([401, 403, 404].includes(error.status)) {
          throw new HttpError("PROVIDER_FORBIDDEN", "MySide has no access to the folder in Box");
        }
      }
      throw new HttpError("PROVIDER_UNAVAILABLE", "Box cannot be reached right now");
    }
  }

  async function ask<T>(url: string, schema: z.ZodType<T>, signal: AbortSignal): Promise<T> {
    const response = await fetch(url, { redirect: "error", signal });
    if (!response.ok) throw await failure(response);
    return schema.parse(JSON.parse(await textOf(response)));
  }

  /** The gateway may follow Box's redirect itself, or pass it on. */
  async function download(fileId: string, version: string, size: number, signal: AbortSignal) {
    const url = `${base}/files/${fileId}/content?version=${version}`;
    let response = await fetch(url, { redirect: "manual", signal });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location") ?? "";
      await response.body?.cancel();
      if (!URL.canParse(location) || !isDownloadAddress(new URL(location))) {
        throw new Error("Box named an address that is not its own");
      }
      // Only once, and without anything that proves who asks.
      response = await fetch(location, { redirect: "error", signal });
    }
    // 202 means that Box is still preparing the file.
    if (response.status !== 200) throw await failure(response);
    return readAll(response, size);
  }

  return {
    source: ["box", ordersFolder],

    list: (signal) =>
      guard(signal, async (deadline) => {
        const query = new URLSearchParams({
          ...{ fields: "id,type,name,size,modified_at", limit: String(PAGE) },
          ...{ sort: "date", direction: "DESC" },
        });
        const url = `${base}/folders/${ordersFolder}/items?${query.toString()}`;
        const { entries, total_count } = await ask(url, FolderSchema, deadline);
        const files = entries.flatMap(({ type, id: fileId, name, size, modified_at }) => {
          const modified = Date.parse(modified_at ?? "");
          const isUsable = type === "file" && /\.csv$/i.test(name) && id.safeParse(fileId).success;
          if (!isUsable || size === undefined || Number.isNaN(modified)) return [];
          return [{ id: fileId, name, size, modifiedAt: new Date(modified).toISOString() }];
        });
        files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
        return { files, isPartial: total_count > entries.length };
      }),

    read: (fileId, maxBytes, signal) =>
      guard(signal, async (deadline) => {
        if (!id.safeParse(fileId).success) throw notThere();
        const url = `${base}/files/${fileId}?fields=id,name,size,parent,file_version`;
        const file = await ask(url, FileSchema, deadline).catch((error: unknown) => {
          throw error instanceof StatusError && error.status === 404 ? notThere() : error;
        });
        // The account can open more than this folder, and an ID could name anything in it.
        if (file.id !== fileId || file.parent?.id !== ordersFolder) throw notThere();
        const { id: version, sha1: checksum } = file.file_version;
        const content = { id: fileId, name: file.name, version, checksum };
        if (file.size > maxBytes) return { ...content, bytes: null };
        const bytes = await download(fileId, version, file.size, deadline);
        if (sha1Of(bytes) !== checksum) throw new Error("The content is not what Box described");
        return { ...content, bytes };
      }),

    send:
      uploadUrl && reportsFolder
        ? (name, bytes, signal) =>
            guard(signal, async (deadline) => {
              const form = new FormData();
              // Box wants the description before the file.
              form.set("attributes", JSON.stringify({ name, parent: { id: reportsFolder } }));
              form.set("file", new Blob([new Uint8Array(bytes)], { type: "text/csv" }), name);
              const response = await fetch(`${uploadUrl.replace(/\/+$/, "")}/files/content`, {
                method: "POST",
                // Box refuses the file if it does not arrive as it was sent.
                headers: { "content-md5": sha1Of(bytes) },
                body: form,
                redirect: "error",
                signal: deadline,
              });
              if (response.status === 409 && (await isThere(response, sha1Of(bytes)))) return;
              if (!response.ok) throw await failure(response);
              await response.body?.cancel();
              // Anything else can be a page of the gateway. Saying that the report is there would then be wrong, and asking again is safe.
              if (response.status !== 201) throw new Error("Box has not confirmed the file");
            })
        : undefined,
  };
}

const notThere = () => new HttpError("NOT_FOUND", "There is no such file");
const sha1Of = (bytes: Uint8Array) => createHash("sha1").update(bytes).digest("hex");

/** Whether the name is taken by this very content, because an earlier answer was lost. */
async function isThere(response: Response, checksum: string): Promise<boolean> {
  const parsed = NameTakenSchema.safeParse(JSON.parse(await textOf(response)));
  if (!parsed.success) return false;
  return [parsed.data.context_info.conflicts].flat().some((one) => one.sha1 === checksum);
}

/** Stops as soon as there is more than expected, so that a wrong size cannot fill the memory. */
async function readAll(response: Response, maxBytes: number): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop also ends the download.
  for await (const part of response.body ?? []) {
    const bytes = part as Uint8Array;
    size += bytes.length;
    if (size > maxBytes) throw new Error("The answer is larger than expected");
    parts.push(bytes);
  }
  return Buffer.concat(parts);
}

const textOf = async (response: Response) =>
  new TextDecoder().decode(await readAll(response, MAX_ANSWER_BYTES));

class StatusError extends Error {
  constructor(
    readonly status: number,
    readonly retryAfter: number,
  ) {
    super();
  }
}

async function failure(response: Response): Promise<StatusError> {
  await response.body?.cancel();
  const seconds = Math.ceil(Number(response.headers.get("retry-after")));
  return new StatusError(response.status, seconds > 0 ? Math.min(seconds, 3600) : 30);
}

/** Only the kind of failure: names of files and customers, and addresses that open a file, stay out of the log. */
function report(error: unknown): void {
  const kind =
    error instanceof StatusError
      ? `status ${error.status}`
      : error instanceof Error
        ? error.name
        : typeof error;
  console.error(`Box failed: ${kind}`);
}
