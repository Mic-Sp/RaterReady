import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
const root = css.match(/:root\s*\{([^}]+)\}/)![1];
const themeColors = [...root.matchAll(/--([\w-]+):\s*light-dark\((#[\da-f]{6}),\s*(#[\da-f]{6})\);/gi)];
const constantColors = [...root.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map(([, token, value]) => [token, value]);

/** WCAG relative luminance uses linear sRGB, including the low-channel branch; no rounded ratios are used for pass/fail. */
function luminance(hex: string) {
  const channels = hex.slice(1).match(/../g)!.map((channel) => parseInt(channel, 16) / 255).map((channel) => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
  return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
}
function contrast(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
}

describe.each([{ mode: "light", index: 2 }, { mode: "dark", index: 3 }])("$mode design tokens", ({ index }) => {
  const colors = Object.fromEntries([...constantColors, ...themeColors.map(match => [match[1], match[index]])]);

  it.each(["canvas", "surface-shell", "surface-card", "surface", "surface-muted", "surface-raised", "surface-indigo", "surface-emerald"])("preserves normal text and control contrast on %s", (surface) => {
    for (const text of ["ink", "muted", "accent", "accent-hover", "success"]) {
      expect(contrast(colors[text], colors[surface]), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(colors.border, colors[surface]), `control border on ${surface}`).toBeGreaterThanOrEqual(3);
  });

  it("steps up in luminance from canvas to shell to card", () => {
    expect(luminance(colors.canvas)).toBeLessThan(luminance(colors["surface-shell"]));
    expect(luminance(colors["surface-shell"])).toBeLessThan(luminance(colors["surface-card"]));
  });

  it.each([
    ["on-accent", "accent"], ["on-accent", "accent-hover"], ["on-disabled", "disabled-surface"], ["on-emphasis", "emphasis"],
    ["on-success-strong", "success-strong"], ["success-strong", "surface-emerald"], ["warning", "surface-warning"],
    ["warning", "surface-demo-badge"], ["error", "surface-error"],
  ])("keeps %s readable on %s", (text, surface) => {
    expect(contrast(colors[text], colors[surface])).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the synthetic badge boundary visible", () => {
    expect(contrast(colors["warning-border"], colors["surface-demo-badge"])).toBeGreaterThanOrEqual(3);
  });
});

it("uses the contrasting accent in a prominent offset focus ring", () => {
  expect(root).toMatch(/--focus:\s*var\(--accent\);/);
  expect(css).toMatch(/:focus-visible\s*\{\s*outline: 3px solid var\(--focus\); outline-offset: 4px;/);
});
