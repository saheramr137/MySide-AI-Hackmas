import { z } from "zod";
import type { MemoryCopy } from "../../modules/memory/search-copy.js";

/*
 * The search copy of conditions in Pinecone, which turns the texts into vectors itself. It gets a hash in place of a person, the conditions that they
 * have allowed to be copied, and for a search nothing but words of those and of a public list. What it answers is a hint: see `recall.ts`.
 */

export interface PineconeOptions {
  /** Of the index itself, or of a connector that holds the key. */
  baseUrl: string;
  apiKey?: string | undefined;
}

/** See "Search copy of memory" in docs/contracts.md. */
export const API_VERSION = "2026-10";
/** The field that the index makes its vectors from. */
export const TEXT_FIELD = "chunk_text";

const AnswerSchema = z.object({
  matches: z.array(
    z.object({ _id: z.string(), _score: z.number().nullable(), version: z.number() }),
  ),
});

export class StatusError extends Error {
  constructor(readonly status: number) {
    super(`status ${status}`);
    this.name = "StatusError";
  }
}

export function pineconeMemory({ baseUrl, apiKey }: PineconeOptions): MemoryCopy {
  const base = baseUrl.replace(/\/+$/, "");
  /** The only requests that an index with a text field of its own takes. */
  const send = async (
    namespace: string,
    what: "upsert" | "search" | "delete",
    body: object,
    signal: AbortSignal,
  ) => {
    const path = `/namespaces/${encodeURIComponent(namespace)}/documents/${what}`;
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Pinecone-Api-Version": API_VERSION,
        ...(apiKey && { "Api-Key": apiKey }),
      },
      body: JSON.stringify(body),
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
  return {
    async search({ namespace, scopes, text, topK, signal }) {
      const response = await send(
        namespace,
        "search",
        {
          top_k: topK,
          score_by: [{ type: "embed", fields: [TEXT_FIELD], query: text }],
          filter: { scope: { $in: scopes } },
          include_fields: ["version"],
        },
        signal,
      );
      const { matches } = AnswerSchema.parse(await response.json());
      return matches.map(({ _id: id, _score: score, version }) => ({ id, version, score }));
    },
    async put({ namespace, id, version, scope, text }, signal) {
      const document = { _id: id, [TEXT_FIELD]: text, version, scope };
      const response = await send(namespace, "upsert", { documents: [document] }, signal);
      await response.body?.cancel();
    },
    async remove({ namespace, id }, signal) {
      try {
        const response = await send(namespace, "delete", { ids: [id] }, signal);
        await response.body?.cancel();
      } catch (error) {
        // Nothing of this person was ever copied, which is what was wanted.
        if (!(error instanceof StatusError && error.status === 404)) throw error;
      }
    },
  };
}
