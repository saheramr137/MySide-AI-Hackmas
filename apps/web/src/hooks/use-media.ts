import { useCallback, useSyncExternalStore } from "react";

/** Whether the window is as described, also after it changes. For what differs in more than its looks. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia?.(query);
      media?.addEventListener("change", onChange);
      return () => media?.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia?.(query)?.matches ?? false);
}

/** The width from which the parts of the workspace stand beside each other. The same as `lg:`. */
export const DESKTOP = "(min-width: 64rem)";
