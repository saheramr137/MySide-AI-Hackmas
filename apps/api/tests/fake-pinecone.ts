import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";

interface Entry {
  _id: string;
  chunk_text: string;
  version: number;
  scope: string;
}
export interface Sent {
  path: string;
  body: string;
  headers: Record<string, string | string[] | undefined>;
}

/**
 * Stands in for an index of documents that makes the vectors itself, and answers as the real one did on 2027-01-01. It finds by shared words, or with
 * the scores that `scoreOf` gives it. So it proves what is sent, in which order and what becomes of an answer, and nothing about how well the real
 * service finds a meaning.
 */
export async function startFakePinecone() {
  const namespaces = new Map<string, Map<string, Entry>>();
  const sent: Sent[] = [];
  const state = {
    /** Answers this way instead. */
    answer: null as { status: number; body: string } | null,
    /** Waits before it answers a search. */
    beforeSearch: null as (() => Promise<void>) | null,
    /** What the real index has said about these two texts. */
    scoreOf: null as ((query: string, text: string) => number) | null,
  };
  const wordsOf = (words: string): string[] => words.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const server = createServer((request, response) => {
    void (async () => {
      const body = await text(request);
      const path = request.url ?? "";
      sent.push({ path, body, headers: request.headers });
      const reply = (status: number, value: unknown) => {
        response.writeHead(status, { "content-type": "application/json" });
        response.end(typeof value === "string" ? value : JSON.stringify(value));
      };
      if (state.answer) return reply(state.answer.status, state.answer.body);
      const [, namespace = "", what] = /^\/namespaces\/([^/]+)\/documents\/(\w+)$/.exec(path) ?? [];
      if (what === "upsert") {
        const own = namespaces.get(namespace) ?? new Map<string, Entry>();
        namespaces.set(namespace, own);
        const { documents } = JSON.parse(body) as { documents: Entry[] };
        for (const entry of documents) own.set(entry._id, entry);
        return reply(202, { upserted_count: documents.length });
      }
      if (what === "search") {
        await state.beforeSearch?.();
        const query = JSON.parse(body) as {
          top_k: number;
          score_by: [{ type: string; fields: string[]; query: string }];
          filter: { scope: { $in: string[] } };
          include_fields: string[];
        };
        // The index does not keep the texts, so nobody can have them back.
        if (query.include_fields.includes("chunk_text")) return reply(400, "{}");
        const [by] = query.score_by;
        const wanted = wordsOf(by.query);
        const scoreOf = (entry: Entry) =>
          state.scoreOf?.(by.query, entry.chunk_text) ??
          wordsOf(entry.chunk_text).filter((word) => wanted.includes(word)).length;
        const matches = [...(namespaces.get(namespace)?.values() ?? [])]
          .filter(({ scope }) => query.filter.scope.$in.includes(scope))
          .map((entry) => ({ _id: entry._id, _score: scoreOf(entry), version: entry.version }))
          .toSorted((one, other) => other._score - one._score)
          .slice(0, query.top_k);
        return reply(200, { matches, namespace, usage: {} });
      }
      if (what === "delete") {
        const { ids } = JSON.parse(body) as { ids: string[] };
        if (!namespaces.has(namespace)) return reply(404, { error: { code: "NOT_FOUND" } });
        for (const id of ids) namespaces.get(namespace)?.delete(id);
        return reply(202, {});
      }
      return reply(404, "{}");
    })();
  }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    sent,
    state,
    entries: () => [...namespaces.values()].flatMap((own) => [...own.values()]),
    namespaces: () => [...namespaces.keys()],
    stop: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
export type FakePinecone = Awaited<ReturnType<typeof startFakePinecone>>;
