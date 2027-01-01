import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

// index.html applies the saved or system theme before first paint, using the same key.
const STORAGE_KEY = "myside-theme";

/** The page itself holds the theme, so every control that shows it always agrees with the others. */
const currentTheme = (): Theme =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => observer.disconnect();
}

function toggle() {
  const next: Theme = currentTheme() === "dark" ? "light" : "dark";
  document.documentElement.classList.toggle("dark", next === "dark");
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Storage can be unavailable; the choice then lasts until reload.
  }
}

export function useTheme() {
  return { theme: useSyncExternalStore(subscribe, currentTheme), toggle };
}
