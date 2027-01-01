import { createContext, use, useState, type ReactNode } from "react";

/** What is typed in the search, or null while it is closed. */
type Search = readonly [text: string | null, setText: (text: string | null) => void];

const SearchContext = createContext<Search | null>(null);

/** It outlives the page: somebody can begin to type while the page is still loading, and nothing of it is lost. */
export function SearchProvider({ children }: { children: ReactNode }) {
  return <SearchContext value={useState<string | null>(null)}>{children}</SearchContext>;
}

export function useSearch(): Search {
  const search = use(SearchContext);
  if (!search) throw new Error("useSearch needs a SearchProvider");
  return search;
}
