export const themeStorageKey = "raterready-theme";
export const systemDarkQuery = "(prefers-color-scheme: dark)";
export const themeOptions = { system: "System", light: "Light", dark: "Dark" } as const;
export type ThemePreference = keyof typeof themeOptions;

/** Bootstrap on document parsing so persisted choices settle before React or the first paint. */
export const themeBootstrap = `(() => {
  const root = document.documentElement;
  const media = window.matchMedia(${JSON.stringify(systemDarkQuery)});
  let stored;
  try { stored = localStorage.getItem(${JSON.stringify(themeStorageKey)}); } catch {}
  const mode = stored === "light" || stored === "dark" ? stored : "system";
  root.dataset.themePreference = mode;
  root.dataset.theme = mode === "system" ? (media.matches ? "dark" : "light") : mode;
  media.addEventListener("change", ({ matches }) => {
    if (root.dataset.themePreference === "system") root.dataset.theme = matches ? "dark" : "light";
  });
})();`;
