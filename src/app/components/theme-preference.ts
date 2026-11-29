export const themeStorageKey = "raterready-theme";
export type ThemePreference = "light" | "dark";

/** Bootstrap on document parsing so persisted choices settle before React or the first paint. */
export const themeBootstrap = `(() => {
  const root = document.documentElement;
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  let stored;
  try { stored = localStorage.getItem(${JSON.stringify(themeStorageKey)}); } catch {}
  const mode = stored === "light" || stored === "dark" ? stored : "system";
  root.dataset.themePreference = mode;
  root.dataset.theme = mode === "system" ? (media.matches ? "dark" : "light") : mode;
  media.addEventListener("change", ({ matches }) => {
    if (root.dataset.themePreference === "system") root.dataset.theme = matches ? "dark" : "light";
  });
})();`;
