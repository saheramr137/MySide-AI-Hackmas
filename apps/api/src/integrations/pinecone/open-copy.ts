import type { MemoryCopyAddress } from "../../config/env.js";
import { errorKind } from "../../infrastructure/error-kind.js";
import type { MemoryCopy } from "../../modules/memory/search-copy.js";
import { findIndex, type FoundIndex, type IndexSettings } from "./find-index.js";
import { pineconeMemory } from "./memory-index.js";

const LIMITS = { timeoutMs: 10_000, firstWaitMs: 30_000, longestWaitMs: 30 * 60_000 } as const;

/**
 * Opens the copy in the background, so that nothing waits for Pinecone. Until it is found, and if it never is, there is none. What only needs time is
 * tried again, and what is wrong is said once.
 */
export function openMemoryCopy(
  { url, name, apiKey, isStandIn }: MemoryCopyAddress,
  onOpen: (copy: MemoryCopy) => void,
  find: (settings: IndexSettings, signal: AbortSignal) => Promise<FoundIndex> = findIndex,
): { stop: () => void } {
  let timer: NodeJS.Timeout | undefined;
  let isStopped = false;
  // A connector holds the key itself, and a stand-in for tests is on this machine. Nobody else has to name either of them.
  if (url !== undefined && (isStandIn || apiKey === undefined)) {
    onOpen(pineconeMemory({ baseUrl: url, apiKey }));
    return { stop: () => undefined };
  }
  const attempt = async (tries: number): Promise<void> => {
    try {
      const found = await find(
        { apiKey: apiKey ?? "", name, url },
        AbortSignal.timeout(LIMITS.timeoutMs),
      );
      if (isStopped) return;
      if ("problem" in found) {
        console.warn(`The search copy of memory is off: ${found.problem}`);
        return;
      }
      onOpen(pineconeMemory({ baseUrl: found.url, apiKey }));
    } catch (error) {
      if (isStopped) return;
      if (tries === 0)
        console.warn(`The search copy of memory has to wait (${errorKind(error)}). Trying again`);
      const wait = Math.min(LIMITS.firstWaitMs * 2 ** tries, LIMITS.longestWaitMs);
      timer = setTimeout(() => void attempt(tries + 1), wait);
      timer.unref();
    }
  };
  void attempt(0);
  return {
    stop() {
      isStopped = true;
      clearTimeout(timer);
    },
  };
}
