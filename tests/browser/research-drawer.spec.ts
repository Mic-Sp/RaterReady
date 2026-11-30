import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { signInCapstone } from "./capstone-fixture";

test("practice and Workflow Skills Lab teach operators and display accessible in-tab records", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    await signInCapstone(page, "demo-marcus");
    const user = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    await db.candidateProfile.update({ where: { userId: user.id }, data: { onboardingCompletedAt: new Date() } });
    await page.goto("/practice");
    await page.getByRole("link", { name: "Open recommended scenario" }).click();
    await expect(page).toHaveURL(/\/practice\/[^/]+$/);
    for (const path of [page.url(), "/workflow-lab"]) {
      await page.goto(path);
      await page.getByRole("button", { name: "Fact-Check & Research" }).click();
      const drawer = page.getByRole("dialog", { name: "Fact-Check & Research" });
      const query = drawer.getByLabel("Search publisher records");
      await expect(query).toBeFocused();
      await query.fill("CPI");
      await drawer.getByRole("button", { name: "site:.gov", exact: true }).click();
      await expect(query).toHaveValue("CPI site:.gov");
      await drawer.getByText("How to use search operators").click();
      await expect(drawer.getByText(/issuing agency/)).toBeVisible();
      await query.press("Enter");
      await expect(drawer.getByRole("heading", { name: "Consumer Price Index release" })).toBeVisible();
      await expect(drawer.getByText(/Offline search examples/)).toBeVisible();
      for (const theme of ["light", "dark"]) {
        await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
        expect((await new AxeBuilder({ page }).include(".research-drawer").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      }
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "Fact-Check & Research" })).toBeFocused();
    }
  } finally { await db.$disconnect(); }
});
