"use client";

import { useSyncExternalStore } from "react";
import { systemDarkQuery, themeOptions, themeStorageKey, type ThemePreference } from "./theme-preference";

function readPreference(): ThemePreference {
  const value = document.documentElement.dataset.themePreference;
  return value === "light" || value === "dark" ? value : "system";
}

function subscribe(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme-preference"] });
  return () => observer.disconnect();
}

function selectTheme(mode: ThemePreference) {
  const root = document.documentElement;
  root.dataset.themePreference = mode;
  root.dataset.theme = mode === "system" ? (window.matchMedia(systemDarkQuery).matches ? "dark" : "light") : mode;
  try { localStorage.setItem(themeStorageKey, mode); } catch { /* The current page still honors the choice. */ }
}

/** Read the bootstrapped choice after hydration and persist explicit changes across page loads. */
export function ThemeSwitcher() {
  const mode = useSyncExternalStore(subscribe, readPreference, () => "system" as const);
  return <div role="group" aria-label="Color theme" className="theme-switcher">
    {Object.entries(themeOptions).map(([value, label]) => <button key={value} type="button"
      aria-pressed={mode === value} onClick={() => selectTheme(value as ThemePreference)}>{label}</button>)}
  </div>;
}
