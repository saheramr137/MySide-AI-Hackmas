import type { AssessedView, WorkspaceId } from "@myside/contracts";
import { createContext, use, useState, type ReactNode } from "react";

/** The same content as a saved view from `GET /api/view`. */
export interface KeptView {
  view: AssessedView;
  clock: string;
}

type KeptViews = Readonly<Partial<Record<WorkspaceId, KeptView | undefined>>>;

const KeptViewsContext = createContext<{
  views: KeptViews;
  /** Pass undefined to return to the original view. */
  keep: (workspace: WorkspaceId, view: KeptView | undefined) => void;
} | null>(null);

/** TEMPORARY: remembers kept views until reload. MS-D01-04 replaces it with the saved view API. */
export function KeptViewsProvider({ children }: { children: ReactNode }) {
  const [views, setViews] = useState<KeptViews>({});
  const keep = (workspace: WorkspaceId, view: KeptView | undefined) =>
    setViews((current) => ({ ...current, [workspace]: view }));
  return <KeptViewsContext value={{ views, keep }}>{children}</KeptViewsContext>;
}

export function useKeptViews() {
  const context = use(KeptViewsContext);
  if (!context) throw new Error("useKeptViews needs a KeptViewsProvider");
  return context;
}
