"use client";

import { useSyncExternalStore } from "react";
import { themeStorageKey, type ThemePreference } from "./theme-preference";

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
  const dark = mode === "dark";
  const next = dark ? "Light" : "Dark";
  const label = `Switch to ${next} Mode`;
  return <button type="button" className="theme-switcher" aria-label={label} title={label}
    aria-pressed={dark} onClick={() => selectTheme(readTheme() === "dark" ? "light" : "dark")}>
    <svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 18h6m-5 4h4m-5-8c0-1-.5-1.5-1.2-2.2A6 6 0 1 1 16.2 12c-.7.7-1.2 1.2-1.2 2v1H9z" />
      {dark && <path d="m5 3-2 2m16-2 2 2" />}
    </svg>
    <span aria-hidden="true" className="text-[0.625rem] leading-none font-semibold">{next}</span>
  </button>;
}
