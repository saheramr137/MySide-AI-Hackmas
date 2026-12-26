import { createContext, use, useState, type ReactNode } from "react";
import type { RecordView } from "./record-view";

type KeptViews = Readonly<Partial<Record<string, RecordView>>>;

const KeptViewsContext = createContext<{
  views: KeptViews;
  /** Pass undefined to return to the original view. */
  keep: (datasetId: string, view: RecordView | undefined) => void;
} | null>(null);

/** TEMPORARY: remembers kept views until reload. MS-D01-04 replaces it with the saved view API. */
export function KeptViewsProvider({ children }: { children: ReactNode }) {
  const [views, setViews] = useState<KeptViews>({});
  const keep = (datasetId: string, view: RecordView | undefined) =>
    setViews((current) => ({ ...current, [datasetId]: view }));
  return <KeptViewsContext value={{ views, keep }}>{children}</KeptViewsContext>;
}

export function useKeptViews() {
  const context = use(KeptViewsContext);
  if (!context) throw new Error("useKeptViews needs a KeptViewsProvider");
  return context;
}
