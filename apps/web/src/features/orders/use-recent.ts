import type { Order } from "@myside/contracts";
import { useEffect, useState } from "react";

/** The records keep the result, so a message only needs to last long enough to be noticed. */
const SHOWN_FOR_MS = 20_000;

/** What changed since the orders were last read, by this person or anyone else. Stable functions only. */
export function useRecent<Change>(
  orders: readonly Order[] | undefined,
  changesBetween: (before: readonly Order[], after: readonly Order[]) => Change[],
): Change[] {
  const [last, setLast] = useState<{ orders: typeof orders; changes: Change[] }>({
    orders,
    changes: [],
  });
  if (orders !== last.orders) {
    const changes = last.orders && orders ? changesBetween(last.orders, orders) : [];
    setLast({ orders, changes });
  }

  const { changes } = last;
  useEffect(() => {
    if (changes.length === 0) return;
    const timer = setTimeout(
      () => setLast((current) => ({ ...current, changes: [] })),
      SHOWN_FOR_MS,
    );
    return () => clearTimeout(timer);
  }, [changes]);
  return changes;
}
