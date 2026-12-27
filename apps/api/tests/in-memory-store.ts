import { isDeepStrictEqual } from "node:util";
import {
  samePlace,
  type Memory,
  type MemoryStore,
  type Owner,
} from "../src/modules/memory/memory.js";

/** Follows the rules of `MemoryStore` for tests. It keeps nothing beyond the process. */
export function inMemoryStore(...records: Memory[]): MemoryStore & { all: () => Memory[] } {
  let all = records;
  const isOf = (owner: Owner) => (memory: Memory) =>
    memory.tenantId === owner.tenantId && memory.userId === owner.userId;
  return {
    all: () => all,
    list: (owner) => all.filter(isOf(owner)),
    replace(owner, previous, next) {
      const own = all.filter(isOf(owner));
      if (previous && !own.some((memory) => isDeepStrictEqual(memory, previous))) return false;
      const rest = own.filter((memory) => memory.id !== previous?.id);
      if (next && rest.some((memory) => samePlace(memory, next))) return false;
      all = [...all.filter((memory) => !isOf(owner)(memory)), ...rest, ...(next ? [next] : [])];
      return true;
    },
  };
}
