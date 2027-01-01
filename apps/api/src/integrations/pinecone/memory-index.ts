import { z } from "zod";
import type { MemoryCopy } from "../../modules/memory/search-copy.js";

/*
 * The search copy of conditions in Pinecone, which turns the texts into vectors itself. It gets a hash in place of a person, the conditions that they
 * have allowed to be copied, and for a search only words of those. What it answers is a hint: see `recall.ts`.
 */

export interface PineconeOptions {
  /** Of the index itself, or of a connector that holds the key. */
  baseUrl: string;
  apiKey?: string | undefined;
}

/** See "Search copy of memory" in docs/contracts.md. */
const API_VERSION = "2026-10";
const TEXT_FIELD = "chunk_text";

const AnswerSchema = z.object({
  result: z.object({
    hits: z.array(
      z.object({
        _id: z.string(),
        fields: z.object({ version: z.number() }).catchall(z.unknown()),
      }),
    ),
  }),
});

class StatusError extends Error {
  constructor(readonly status: number) {
    super(`status ${status}`);
    this.name = "StatusError";
  }
}

export function pineconeMemory({ baseUrl, apiKey }: PineconeOptions): MemoryCopy {
  const base = baseUrl.replace(/\/+$/, "");
  const send = async (path: string, type: string, body: string, signal: AbortSignal) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": type,
        "X-Pinecone-Api-Version": API_VERSION,
        ...(apiKey && { "Api-Key": apiKey }),
      },
      body,
      // A redirect could take the texts and the key somewhere else.
      redirect: "error",
      signal,
    });
    if (!response.ok) {
      // Its text can repeat what was sent.
      await response.body?.cancel();
      throw new StatusError(response.status);
    }
    return response;
  };
  const records = (namespace: string, what: "search" | "upsert") =>
    `/records/namespaces/${encodeURIComponent(namespace)}/${what}`;
  return {
    async search({ namespace, scopes, text, topK, signal }) {
      const response = await send(
        records(namespace, "search"),
        "application/json",
        JSON.stringify({
          query: { inputs: { text }, top_k: topK, filter: { scope: { $in: scopes } } },
          fields: ["version", "scope"],
        }),
        signal,
      );
      const { result } = AnswerSchema.parse(await response.json());
      return result.hits.map(({ _id: id, fields }) => ({ id, version: fields.version }));
    },
    async put({ namespace, id, version, scope, text }, signal) {
      const record = { _id: id, [TEXT_FIELD]: text, version, scope };
      const response = await send(
        records(namespace, "upsert"),
        "application/x-ndjson",
        `${JSON.stringify(record)}\n`,
        signal,
      );
      await response.body?.cancel();
    },
    async remove({ namespace, id }, signal) {
      try {
        const response = await send(
          "/vectors/delete",
          "application/json",
          JSON.stringify({ ids: [id], namespace }),
          signal,
        );
        await response.body?.cancel();
      } catch (error) {
        // Nothing of this person was ever copied, which is what was wanted.
        if (!(error instanceof StatusError && error.status === 404)) throw error;
      }
    },
  };
}
