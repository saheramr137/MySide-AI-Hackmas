import type { ExternalFile } from "@myside/contracts";

export interface FileContent {
  id: string;
  name: string;
  /** Names this content for as long as the service keeps it. A changed file gets another one. */
  version: string;
  /** SHA-1 of the content, as 40 hexadecimal digits, and checked. */
  checksum: string;
  /** Null if the file is larger than was allowed. It has then not been downloaded. */
  bytes: Uint8Array | null;
}

/**
 * A service outside of MySide that keeps files. It is limited to the folders that the server was set up with: a file anywhere
 * else is NOT_FOUND. Failures are safe `HttpError`s: PROVIDER_FORBIDDEN, RATE_LIMITED or PROVIDER_UNAVAILABLE.
 */
export interface FileStore {
  /** Which service and folder the files come from. Part of the identity of what is imported, so it must never change. */
  source: readonly string[];
  /** CSV files, newest first. */
  list(signal: AbortSignal): Promise<{ files: ExternalFile[]; isPartial: boolean }>;
  read(id: string, maxBytes: number, signal: AbortSignal): Promise<FileContent>;
  /** Adds a file to the folder for reports. Sending the same name and content again changes nothing. */
  send?: ((name: string, bytes: Uint8Array, signal: AbortSignal) => Promise<void>) | undefined;
}
