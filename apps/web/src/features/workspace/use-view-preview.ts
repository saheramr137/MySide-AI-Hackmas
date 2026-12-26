import { useState } from "react";
import { withViewTransition } from "@/lib/view-transition";
import { originalView, type LocalView } from "./local-view";

/** Holds the kept view and, separately, a proposed one, so cancelling never needs to undo anything. */
export function useViewPreview() {
  const [kept, setKept] = useState<LocalView>(originalView);
  const [proposed, setProposed] = useState<LocalView | null>(null);

  return {
    kept,
    view: proposed ?? kept,
    isPreviewing: proposed !== null,
    preview: (next: LocalView) => withViewTransition(() => setProposed(next)),
    cancel: () => withViewTransition(() => setProposed(null)),
    keep: () => {
      if (!proposed) return;
      setKept(proposed);
      setProposed(null);
    },
  };
}
