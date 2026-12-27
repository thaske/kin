import { useSyncExternalStore } from "react";

type Theme = "light" | "dark";

/** Also read by the inline script in index.html, which runs before first paint. */
const STORAGE_KEY = "kin-theme";
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();

function systemTheme(): Theme {
  return systemDark.matches ? "dark" : "light";
}

function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  for (const listener of listeners) listener();
}

function applySaved() {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked; the system setting still applies.
  }
  apply(saved === "light" || saved === "dark" ? saved : systemTheme());
}

/** Follows the system setting and changes made in other tabs. */
export function startTheme() {
  systemDark.addEventListener("change", applySaved);
  window.addEventListener("storage", (e) => {
    // A null key means all storage was cleared.
    if (e.key === STORAGE_KEY || e.key === null) applySaved();
  });
}

/** Switching back to the system's own theme resumes following it. */
export function toggleTheme() {
  const next: Theme = currentTheme() === "dark" ? "light" : "dark";
  try {
    if (next === systemTheme()) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Storage can be blocked; the choice then lasts until reload.
  }
  apply(next);
}

export function useTheme(): Theme {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, currentTheme);
}
