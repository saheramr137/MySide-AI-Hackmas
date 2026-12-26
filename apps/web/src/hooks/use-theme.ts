import { useState } from "react";

export type Theme = "light" | "dark";

// index.html applies the saved or system theme before first paint, using the same key.
const STORAGE_KEY = "myside-theme";

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.classList.contains("dark") ? "dark" : "light",
  );

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage can be unavailable; the choice then lasts until reload.
    }
    setTheme(next);
  }

  return { theme, toggle };
}
