/** What somebody wants to follow, chosen before any data was there. Only for this tab, and only until the form for it is open. */
export type WishKind = "goal" | "flag" | "metrics";
const KEY = "myside-first-focus";
const KINDS: readonly WishKind[] = ["goal", "flag", "metrics"];

export function readWish(): WishKind | null {
  try {
    const known = sessionStorage.getItem(KEY);
    return KINDS.find((one) => one === known) ?? null;
  } catch {
    return null;
  }
}
export function keepWish(wish: WishKind | null): void {
  try {
    if (wish) sessionStorage.setItem(KEY, wish);
    else sessionStorage.removeItem(KEY);
  } catch {
    // Without storage the form is one press further away.
  }
}
