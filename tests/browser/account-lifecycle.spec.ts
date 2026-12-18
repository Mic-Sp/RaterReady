import { randomUUID } from "node:crypto";
import { expect, test } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";

test("a provisioned live candidate has Open Beta account labels and separate synthetic practice fixtures", async ({ page }) => {
  // Test configuration enforces a disposable local database. This fixture is never a real alpha user.
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const demo = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
  const live = await db.user.create({ data: { accountCode: `alpha-${randomUUID()}`, name: "Local lifecycle test candidate",
    role: "CANDIDATE", email: `alpha-${randomUUID()}@example.invalid`, emailVerifiedAt: new Date(), passwordHash: demo.passwordHash,
    closedAlphaConsentAcceptedAt: new Date(), closedAlphaConsentVersion: "closed-alpha-test-v1",
    candidateProfile: { create: { onboardingCompletedAt: new Date() } } } });
  try {
    await page.goto("/login");
    await expect(page.getByRole("link", { name: "New Here? Create a Free Learner Account", exact: true })).toHaveAttribute("href", "/register");
    await page.getByLabel("Email address or account identifier", { exact: true }).fill(live.accountCode);
    await page.getByLabel("Password", { exact: true }).fill(testPasswords["demo-marcus"]);
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await expect(page).toHaveURL("/dashboard");
    await expect(page.locator(".account-controls")).toContainText("Open Beta");
    const account = page.getByRole("link", { name: "Your Account" });
    const signOut = page.getByRole("button", { name: "Sign Out" });
    await expect(account).toHaveAttribute("href", "/account");
    await expect(account).toHaveCSS("text-decoration-line", "none");
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.mouse.move(0, 0);
      for (const property of ["height", "border-radius", "border-top-color", "padding-inline-start"]) {
        await expect(account).toHaveCSS(property, await signOut.evaluate((node, key) => getComputedStyle(node).getPropertyValue(key), property));
      }
      await account.hover();
      const hoverFill = await account.evaluate(node => getComputedStyle(node).backgroundColor);
      await signOut.hover();
      await expect(signOut).toHaveCSS("background-color", hoverFill);
      await signOut.focus();
      await page.keyboard.press("Shift+Tab");
      await expect(account).toBeFocused();
      await expect(account).toHaveCSS("outline-width", "3px");
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
    }
    await expect(page.locator(".account-controls [data-synthetic-badge]")).toHaveCount(0);
    await expect(page.getByLabel("Open Beta account access")).toHaveCount(0);
    await expect(page.getByLabel("Synthetic demonstration access")).toHaveCount(0);
    await expect(page.getByRole("banner").locator("[data-synthetic-badge]")).toHaveCount(0);
    await page.getByRole("link", { name: "Exam", exact: true }).click();
    await expect(page).toHaveURL("/capstone");
    await expect(page.locator("main [data-synthetic-disclosure]").first()).toBeVisible();
    await page.getByRole("link", { name: "Practice", exact: true }).click();
    await expect(page.locator("main [data-synthetic-disclosure]").first()).toBeVisible();
    await expect(page.locator("main")).toContainText("Synthetic practice material");
    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(accessibility.violations).toEqual([]);
    expect((await page.goto("/admin"))?.status()).toBe(403);
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Sign Out", exact: true }).click();
    await expect(page).toHaveURL("/login");
  } finally {
    await db.candidateProfile.delete({ where: { userId: live.id } });
    await db.user.delete({ where: { id: live.id } });
    await db.$disconnect();
  }
});
