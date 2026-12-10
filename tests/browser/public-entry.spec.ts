import { expect, test, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { expectSyntheticBadges } from "./presentation";

/** Check the public surface at narrow width with enlarged text and the project WCAG rules. */
async function checkPublicReflow(page: Page) {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  if (await page.locator('[data-synthetic-badge="true"]').count()) await expectSyntheticBadges(page);
}

test("public landing explains the mission and gives keyboard access to registration and sign-in", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  expect((await page.goto("/"))?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Learn to Evaluate AI Responses" })).toBeInViewport({ ratio: 1 });
  const register = page.getByRole("region", { name: "Learn to Evaluate AI Responses" })
    .getByRole("link", { name: "Create a Free Learner Account", exact: true });
  await expect(register).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("banner").getByText("Closed Alpha", { exact: true })).toBeVisible();
  await expect(page.locator(".site-header > aside")).toHaveCount(0);
  await expect(page.getByRole("main")).toContainText("Built for justice-impacted and nontraditional talent.");
  await expect(page.getByRole("main").getByText("DEMO - SYNTHETIC", { exact: true })).toHaveCount(2);
  const header = page.getByRole("banner");
  await expect(header).toHaveAttribute("data-sticky", "true");
  expect((await header.boundingBox())!.x).toBe(0);
  expect((await header.boundingBox())!.width).toBe(await page.evaluate(() => document.documentElement.getBoundingClientRect().width));
  await page.evaluate(() => window.scrollTo(0, 400));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect.poll(async () => (await header.boundingBox())?.y).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await checkPublicReflow(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(register).toBeFocused();
  await expect(register).toHaveCSS("outline-width", "3px");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/register");
  await page.goto("/");
  const headerSignIn = header.getByRole("link", { name: "Sign In", exact: true });
  await expect(headerSignIn).toHaveAttribute("href", "/login");
  await headerSignIn.click();
  await expect(page).toHaveURL("/login");
  await expect(headerSignIn).toHaveCount(0);
  await expect(header.getByRole("link", { name: "Create Account", exact: true })).toHaveCSS("white-space", "nowrap");
  const mark = page.getByRole("link", { name: "RaterReady RLHF Training Simulator", exact: true }).locator("svg");
  await expect(mark).toHaveCSS("color", "rgb(43, 42, 140)");
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(mark).toHaveCSS("color", "oklch(0.673 0.182 276.935)");

  const icon = (await page.locator('link[rel="icon"]').getAttribute("href"))!;
  const favicon = await page.request.get(icon);
  expect(favicon.ok()).toBe(true);
  expect(favicon.headers()["content-type"]).toContain("image/svg+xml");
  const markup = await favicon.text();
  for (const path of await mark.locator("path").evaluateAll((paths) => paths.map((item) => item.getAttribute("d")))) {
    expect(markup).toContain(`d="${path}"`);
  }
});

test("public broken links get the branded 404 while credential lookups keep the generic uncached state", async ({ page }) => {
  expect((await page.goto("/missing-private-sentinel"))?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page Not Found" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("missing-private-sentinel");
  await checkPublicReflow(page);
  await page.getByRole("link", { name: "Return to RaterReady" }).click();
  await expect(page).toHaveURL("/");
  // A public subtree can also fall through to the App Router's custom not-found page.
  expect((await page.goto("/verify/broken/path"))?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page Not Found" })).toBeVisible();
  const verification = await page.goto("/verify/00000000-0000-4000-8000-000000000000");
  expect(verification?.status()).toBe(404);
  expect(verification?.headers()["cache-control"]).toContain("no-store");
  await expect(page.getByRole("heading", { name: "Credential Unavailable" })).toBeVisible();
  const learning = page.getByRole("region", { name: "Learn with RaterReady" });
  await expect(learning).toContainText("Closed Alpha");
  await expect(learning.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  await expect(learning.getByRole("link", { name: "Create a free learner account" })).toHaveAttribute("href", "/register");
  await checkPublicReflow(page);
});
