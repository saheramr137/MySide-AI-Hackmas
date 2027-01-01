import { createHash } from "node:crypto";
import type { WorkspaceId } from "@myside/contracts";
import { z } from "zod";
import { readMemories, type Memory, type MemoryStore, type Owner } from "./memory.js";

/** How many preferences with a condition one request can bring up. */
export const TOP_K = 5;
const SEARCH_TIMEOUT_MS = 1_000;

export interface MemoryQuery {
  /** Made from the session by `namespaceOf`. The only place that may be searched. */
  namespace: string;
  /** Only memories marked with one of these. */
  scopes: readonly (WorkspaceId | "global")[];
  /** Words of the person's own conditions that their request has as well. The request itself never leaves the server. */
  text: string;
  topK: number;
  signal: AbortSignal;
}

/**
 * A search copy, such as Pinecone. It answers with the ID and version of each match, best first. The
 * answer is only a hint: it is checked here, and the content always comes from the authoritative records.
 */
export type MemoryIndex = (query: MemoryQuery) => Promise<unknown>;

/** One namespace for each person of each tenant. A hash, so that the index holds no account IDs. */
export const namespaceOf = ({ tenantId, userId }: Owner): string =>
  createHash("sha256")
    .update(JSON.stringify([tenantId, userId]))
    .digest("hex");

export interface Recalled {
  memories: Memory[];
  /** For logs. After "failed", the newest conditions are used instead of the best ones. */
  search: "not_needed" | "used" | "failed";
}

/**
 * The preferences that may matter for a request. Those that always apply are read directly. Search is
 * used only to choose between many conditions, so nothing leaves the server for a person who has few.
 */
export async function recall(
  store: MemoryStore,
  owner: Owner,
  { workspace, request }: { workspace: WorkspaceId; request: string },
  index?: MemoryIndex,
): Promise<Recalled> {
  const relevant = readMemories(store, owner).filter(
    (memory) => memory.workspace === workspace || memory.workspace === null,
  );
  const always = relevant.filter(({ when }) => when === null);
  const conditional = relevant
    .filter(({ when }) => when !== null)
    .sort((one, other) => other.confirmedAt.localeCompare(one.confirmedAt));
  const newest = [...always, ...conditional.slice(0, TOP_K)];
  if (!index || conditional.length <= TOP_K) return { memories: newest, search: "not_needed" };

  const text = sharedWords(request, conditional);
  // Nothing in the request stands in a condition, so there is nothing that could be searched for.
  if (text === "") return { memories: newest, search: "not_needed" };
  const hits = await search(index, {
    namespace: namespaceOf(owner),
    scopes: [workspace, "global"],
    text,
    topK: TOP_K,
  });
  if (!hits) return { memories: newest, search: "failed" };
  // An ID that is unknown here, or an older version, was forgotten or corrected since it was copied.
  const found = hits.flatMap(({ id, version }) =>
    conditional.filter((memory) => memory.id === id && memory.version === version),
  );
  return { memories: [...always, ...new Set(found)], search: "used" };
}

const wordsOf = (text: string) => text.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** "Deadlines" and "deadline". Never for short words, where one letter is another word. */
const isSameWord = (one: string, other: string) =>
  one === other ||
  (Math.min(one.length, other.length) >= 4 && (one.startsWith(other) || other.startsWith(one)));
const LITTLE = new Set(
  "the and for with when while from that this are was you your have has not but all any في من على عن مع لما وقت".split(
    " ",
  ),
);
/** What a request and the conditions have in common, in the words of the conditions, which the person has confirmed and allowed to be copied. */
function sharedWords(request: string, conditional: readonly Memory[]): string {
  const said = wordsOf(request);
  const shared = conditional
    .flatMap(({ when }) => wordsOf(when ?? ""))
    .filter(
      (word) =>
        word.length >= 2 && !LITTLE.has(word) && said.some((other) => isSameWord(word, other)),
    );
  return [...new Set(shared)].slice(0, 30).join(" ");
}

const HitsSchema = z.array(z.object({ id: z.string(), version: z.int() }));

/** Null when the index fails, is too slow or answers with something else. */
async function search(index: MemoryIndex, query: Omit<MemoryQuery, "signal">) {
  const limit = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      limit.abort();
      resolve(null);
    }, SEARCH_TIMEOUT_MS);
  });
  try {
    const answer = await Promise.race([index({ ...query, signal: limit.signal }), expired]);
    return HitsSchema.safeParse(answer).data?.slice(0, query.topK) ?? null;
  } catch {
    // Its error may repeat the query, so it is dropped.
    return null;
  } finally {
    clearTimeout(timer);
  }
}
