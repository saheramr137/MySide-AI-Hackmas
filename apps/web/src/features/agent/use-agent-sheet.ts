import { useState } from "react";
import { DESKTOP, useMedia } from "@/hooks/use-media";

/** The last thing that the agent has said. The page shows some of it by itself, such as a preview or an answer. */
interface Said {
  id: number;
  isOnPage: boolean;
}

/**
 * Whether the agent is wanted on the screen. A request can also come from the page itself, while the agent is out of
 * sight. What the page then shows by itself is in front, and for anything else the agent comes, so that nobody waits in
 * vain.
 */
export function useAgentSheet(said: Said | null) {
  const isDesktop = useMedia(DESKTOP);
  const [isWanted, setIsWanted] = useState(false);
  const key = said && `${said.id}-${said.isOnPage}`;
  const [seen, setSeen] = useState(key);
  if (key !== seen) {
    setSeen(key);
    if (said) setIsWanted(!said.isOnPage);
  }
  return { isWanted, setIsWanted, isSheetOpen: isWanted && !isDesktop };
}

export type AgentPlace = ReturnType<typeof useAgentSheet>;
