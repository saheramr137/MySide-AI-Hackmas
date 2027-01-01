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
 * Stands in for an index that makes the vectors itself. It finds by shared words, so it proves what is sent, in which order and what becomes of an
 * answer, and nothing about how well the real service finds a meaning.
 */
export async function startFakePinecone() {
  const namespaces = new Map<string, Map<string, Entry>>();
  const sent: Sent[] = [];
  const state = {
    /** Answers this way instead. */
    answer: null as { status: number; body: string } | null,
    /** Waits before it answers a search. */
    beforeSearch: null as (() => Promise<void>) | null,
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
      const [, namespace = "", what] = /^\/records\/namespaces\/([^/]+)\/(\w+)$/.exec(path) ?? [];
      if (what === "upsert") {
        const own = namespaces.get(namespace) ?? new Map<string, Entry>();
        namespaces.set(namespace, own);
        for (const line of body.split("\n").filter(Boolean)) {
          const entry = JSON.parse(line) as Entry;
          own.set(entry._id, entry);
        }
        return reply(201, "");
      }
      if (what === "search") {
        await state.beforeSearch?.();
        const { query } = JSON.parse(body) as {
          query: { inputs: { text: string }; top_k: number; filter: { scope: { $in: string[] } } };
        };
        const wanted = wordsOf(query.inputs.text);
        const hits = [...(namespaces.get(namespace)?.values() ?? [])]
          .filter(({ scope }) => query.filter.scope.$in.includes(scope))
          .map((entry) => ({
            _id: entry._id,
            _score: wordsOf(entry.chunk_text).filter((word) => wanted.includes(word)).length,
            fields: { version: entry.version, scope: entry.scope },
          }))
          .toSorted((one, other) => other._score - one._score)
          .slice(0, query.top_k);
        return reply(200, { result: { hits }, usage: {} });
      }
      if (path === "/vectors/delete") {
        const { ids, namespace: own } = JSON.parse(body) as { ids: string[]; namespace: string };
        if (!namespaces.has(own)) return reply(404, "{}");
        for (const id of ids) namespaces.get(own)?.delete(id);
        return reply(200, {});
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
