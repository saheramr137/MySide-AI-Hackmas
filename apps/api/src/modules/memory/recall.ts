import { createHash } from "node:crypto";
import type { WorkspaceId } from "@myside/contracts";
import { z } from "zod";
import { readMemories, type Memory, type MemoryStore, type Owner } from "./memory.js";
import { plainWords, publicWordsIn } from "./public-words.js";

/** How many preferences with a condition one request can bring up. */
export const TOP_K = 5;
/** Long enough for a service on another continent. Whoever waits gets their answer without it after that. */
const SEARCH_TIMEOUT_MS = 2_000;

export interface MemoryQuery {
  /** Made from the session by `namespaceOf`. The only place that may be searched. */
  namespace: string;
  /** Only memories marked with one of these. "data" is what somebody has said about their own data. */
  scopes: readonly (WorkspaceId | "global" | "data")[];
  /** See `searchText`. The request itself never leaves the server. */
  text: string;
  topK: number;
  signal: AbortSignal;
}

/**
 * A search copy, such as Pinecone. It answers with the ID, the version and the score of each match, best first. The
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

  const text = searchText(
    request,
    conditional.flatMap(({ when }) => when ?? []),
  );
  // Nothing in the request may leave the server, so there is nothing that could be searched for.
  if (text === "") return { memories: newest, search: "not_needed" };
  const hits = await searchCopy(index, {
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

/** "Deadlines" and "deadline", "plan" and "planning". Never "week" and "weekly", which are two things. */
export const isSameWord = (one: string, other: string) =>
  one === other || (one.length >= 4 && other.length >= 4 && stemOf(one) === stemOf(other));
const stemOf = (word: string): string => {
  const stem = word.replace(/(?:ings?|ed|es|s|e)$/, "").replace(/([b-df-hj-np-tv-z])\1$/, "$1");
  return stem.length >= 3 ? stem : word;
};
const LITTLE = new Set(
  `the and or for with when whenever while during before after from that this these those are was were is am be been being you your i we me my
  us our it its they them he she have has had not but all any a an in on at to of by as if so do does did go goes going get gets some something
  someone somebody anything anybody there here then than more only just very again will would can could should must one two about into over up out
  off new في من على عن مع لما لو وقت قبل بعد اثناء خلال عند انا احنا اكون نكون عندي عندنا فيه ده دي او و يا اي كل`
    .split(/\s+/)
    .filter(Boolean),
);
/** With nothing beside them they fit a question about any period, so they are no hint. */
const TIMES = new Set(
  "year month week quarter day next last end start beginning today tomorrow now سنه السنه شهر الشهر اسبوع الاسبوع اخر اول نهايه بكره النهارده".split(
    " ",
  ),
);

/** The words of a condition that say something. */
export const tellingWords = (condition: string): string[] => [
  ...new Set(plainWords(condition).filter((word) => word.length >= 2 && !LITTLE.has(word))),
];
/**
 * All that a search says about a request: the words that it shares with the conditions, as the person has confirmed them and allowed them to be
 * copied, and everyday words of a public list. No name, no amount and no order of words, so that the request cannot be read from it.
 */
export function searchText(request: string, conditions: readonly string[]): string {
  const said = plainWords(request);
  const shared = [...new Set(conditions.flatMap(tellingWords))].filter(
    (word) => !TIMES.has(word) && said.some((other) => isSameWord(word, other)),
  );
  const known = publicWordsIn(request)
    .filter(({ said: own }) => !own.every((word) => shared.some((one) => isSameWord(one, word))))
    .map(({ text }) => text);
  return [...shared.slice(0, 30), ...known.slice(0, 5)].join(", ");
}

const HitsSchema = z.array(
  z.object({ id: z.string(), version: z.int(), score: z.number().nullish() }),
);
export type Hit = z.infer<typeof HitsSchema>[number];

/** Null when the index fails, is too slow or answers with something else. */
export async function searchCopy(
  index: MemoryIndex,
  query: Omit<MemoryQuery, "signal">,
): Promise<Hit[] | null> {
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
