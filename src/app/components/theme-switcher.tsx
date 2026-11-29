"use client";

import { useSyncExternalStore } from "react";
import { themeStorageKey, type ThemePreference } from "./theme-preference";

const themeOptions = [{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }] as const;

function readTheme(): ThemePreference | null {
  const value = document.documentElement.dataset.theme;
  return value === "light" || value === "dark" ? value : null;
}

function subscribe(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

function selectTheme(mode: ThemePreference) {
  const root = document.documentElement;
  root.dataset.themePreference = mode;
  root.dataset.theme = mode;
  try { localStorage.setItem(themeStorageKey, mode); } catch { /* The current page still honors the choice. */ }
}

/** Reflect the resolved theme, including live OS changes, and persist an explicit choice. */
export function ThemeSwitcher() {
  const mode = useSyncExternalStore(subscribe, readTheme, () => null);
  return <div role="group" aria-label="Color theme" className="theme-switcher">
    {themeOptions.map(({ value, label }) => <button key={value} type="button"
      aria-pressed={mode === value} onClick={() => selectTheme(value)}>{label}</button>)}
  </div>;
}
