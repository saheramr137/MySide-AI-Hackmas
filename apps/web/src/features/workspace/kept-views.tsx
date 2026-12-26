import { createContext, use, useState, type ReactNode } from "react";

type KeptViews = Readonly<Record<string, unknown>>;

const KeptViewsContext = createContext<{
  views: KeptViews;
  keep: (datasetId: string, view: unknown) => void;
} | null>(null);

/** TEMPORARY: remembers kept views until reload. MS-D01-04 replaces it with the saved view API. */
export function KeptViewsProvider({ children }: { children: ReactNode }) {
  const [views, setViews] = useState<KeptViews>({});
  const keep = (datasetId: string, view: unknown) =>
    setViews((current) => ({ ...current, [datasetId]: view }));
  return <KeptViewsContext value={{ views, keep }}>{children}</KeptViewsContext>;
}

export function useKeptViews() {
  const context = use(KeptViewsContext);
  if (!context) throw new Error("useKeptViews needs a KeptViewsProvider");
  return context;
}
