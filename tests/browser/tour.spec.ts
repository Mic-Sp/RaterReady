import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./test";
import { enterTour, finishTour, tourStep } from "./tour-fixture";
import { clearCapstones } from "./capstone-fixture";

test.setTimeout(120000);
test.use({ actionTimeout: 15000 });

test("fresh Marcus can launch from onboarding and complete every route without reloading or choosing a level", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const { id } = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    await clearCapstones(db, id);
    await db.candidateProfile.update({ where: { userId: id }, data: { onboardingCompletedAt: null } });
    await enterTour(page, "demo-marcus", false);
    await expect(page).toHaveURL("/onboarding");
    await page.evaluate(() => { document.documentElement.dataset.sameDocument = "yes"; });
    await page.getByRole("button", { name: "Tour", exact: true }).click();
    await tourStep(page, 0);
    await expect(page.locator("main")).toContainText("Synthetic practice material");
    await page.getByRole("button", { name: "Pause" }).click();
    await finishTour(page);
    await expect(page.locator("html")).toHaveAttribute("data-same-document", "yes");
    await expect(page.locator("main form")).toHaveCount(0);
    expect((await db.candidateProfile.findUniqueOrThrow({ where: { userId: id } })).onboardingCompletedAt).toBeNull();
  } finally { await db.$disconnect(); }
});

test("shared link starts autopilot, preserves elapsed time across pause and restores the lab on Escape", async ({ page }) => {
  await enterTour(page, "demo-marcus");
  const card = await tourStep(page, 0);
  await expect(card).toBeFocused();
  await page.waitForTimeout(5000);
  await page.keyboard.press("Space");
  await expect(card.getByText("Resume")).toBeVisible();
  await page.waitForTimeout(6500);
  await expect(card).toContainText("Step 1 of 7");
  await card.getByText("Resume").click();
  await expect(card).toContainText("Step 2 of 7", { timeout: 9000 });
  await tourStep(page, 1);
  await expect(page.locator('[data-tour="prompt-upgrades"] :checked')).toHaveCount(1);
  await page.keyboard.press("ArrowRight");
  await tourStep(page, 2);
  await expect(page.locator('[data-tour="prompt-preview"] strong')).toHaveCount(1);
  await page.keyboard.press("ArrowLeft");
  await tourStep(page, 1);
  await page.keyboard.press("Escape");
  await expect(page.locator(".tour-trigger")).toBeFocused();
  await expect(page.locator('[data-tour="prompt-upgrades"] :checked')).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`${theme} reduced-motion playback clears headers, passes axe and restores the method`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    if (theme === "dark") await page.setViewportSize({ width: 320, height: 740 });
    await page.addInitScript(() => {
      const scroll = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function(options) {
        if (this.hasAttribute("data-tour") && typeof options === "object") this.setAttribute("data-scroll", String(options.behavior));
        scroll.call(this, options);
      };
    });
    await enterTour(page, "demo-marcus");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.locator(".tour-card")).toBeVisible({ timeout: 15000 });
    if (theme === "dark") await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    for (let i = 0; i <= 6; i++) {
      const card = await tourStep(page, i);
      await expect(card.getByText("Resume")).toBeVisible();
      await expect(page.locator('main [data-scroll="instant"]').first()).toBeAttached();
      if (theme === "dark" && i === 0) {
        const instructions = card.getByRole("region", { name: "Tour instructions" });
        await page.keyboard.press("Tab");
        await expect(instructions).toBeFocused();
        await page.keyboard.press("End");
        await expect.poll(() => instructions.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
        await expect(card.getByText("Exit Tour")).toBeInViewport();
      }
      if (i === 0 || i === 3 || i === 6) {
        const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        expect(result.violations).toEqual([]);
      }
      if (i === 5) await expect(page.locator('[data-tour="practice-method"]')).toHaveJSProperty("open", true);
      await card.getByRole("button", { name: i === 6 ? "Back" : "Next" }).click();
    }
    await tourStep(page, 5);
    await page.getByRole("button", { name: "Exit Tour" }).click();
    await expect(page.locator('[data-tour="practice-method"]')).toHaveJSProperty("open", false);
    await expect(page.locator(".tour-trigger")).toBeFocused();
  });
}

test("a reviewer signing in via the shared URL goes to the reviewer console", async ({ page }) => {
  await enterTour(page, "admin-michael");
  await expect(page).toHaveURL("/admin");
  await expect(page.locator(".tour-trigger, .tour-card")).toHaveCount(0);
});

test("Google returns a verified candidate to the shared tour using the synthetic OIDC transport", async ({ page }) => {
  test.skip(process.env.BROWSER_TEST_GOOGLE !== "true", "Requires the local Google OAuth fixture");
  await page.route("https://accounts.google.com/**", route => route.fulfill({ body: "Synthetic provider" }));
  await page.goto("/dashboard?tour=1");
  await page.getByRole("checkbox", { name: /I accept the Open Beta terms/ }).check();
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(/^https:\/\/accounts\.google\.com\//);
  const params = new URL(page.url()).searchParams;
  const callback = new URL(params.get("redirect_uri")!);
  callback.searchParams.set("state", params.get("state")!);
  callback.searchParams.set("code", `tour-${randomUUID()}.${params.get("nonce")}`);
  const response = await page.request.get(callback.href, { maxRedirects: 0 });
  expect(response.status()).toBe(302);
  await page.goto(response.headers().location);
  await tourStep(page, 0);
});
