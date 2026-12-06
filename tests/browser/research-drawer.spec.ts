import { expect, test } from "./test";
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
    const practicePath = page.url();
    for (const path of [practicePath, "/workflow-lab"]) {
      await page.goto(path);
      const trigger = page.getByRole("button", { name: "Verify Claims (Live Web Check)", exact: true });
      await expect(trigger.locator('svg[aria-hidden="true"]')).toBeVisible();
      await trigger.press("Enter");
      const drawer = page.getByRole("dialog", { name: "Verify Claims (Live Web Check)" });
      const query = drawer.getByLabel("Web search terms");
      const search = drawer.getByRole("button", { name: "Search for verification sources", exact: true });
      const chips = drawer.getByRole("group", { name: "Insert a search operator" });
      const guide = drawer.getByText("How to use search operators");
      await expect(query).toBeFocused();
      await expect(chips.getByRole("button")).toHaveCount(5);
      await expect(chips).toHaveCSS("flex-wrap", "wrap");
      const firstChip = (await chips.getByRole("button").nth(0).boundingBox())!;
      const secondChip = (await chips.getByRole("button").nth(1).boundingBox())!;
      expect(secondChip.y).toBeCloseTo(firstChip.y);
      expect(secondChip.x).toBeGreaterThan(firstChip.x);
      await expect(drawer.getByText(/issuing agency/)).toBeHidden();
      await query.fill("CPI");
      await drawer.getByRole("button", { name: "site:.gov", exact: true }).click();
      await expect(query).toHaveValue("CPI site:.gov");
      await guide.click();
      await expect(drawer.getByText(/issuing agency/)).toBeVisible();
      await search.click();
      await expect(drawer.getByRole("heading", { name: "Consumer Price Index release" })).toBeVisible();
      await expect(drawer.getByText(/issuing agency/)).toBeHidden();
      await expect(drawer.getByText(".gov", { exact: true })).toBeVisible();
      await query.fill("test");
      const responsePromise = page.waitForResponse(response => response.url().endsWith("/api/research") && response.ok());
      await search.click();
      const response = await responsePromise;
      expect(await response.text()).not.toMatch(/answerBox|knowledgeGraph|peopleAlsoAsk|aiOverview|sentinel/);
      const firstResult = drawer.getByRole("heading", { name: "General web result" });
      await expect(firstResult).toBeInViewport();
      await expect(drawer.getByRole("link", { name: /Open General web result/ })).toHaveAttribute("href", "https://www.example.com/reference");
      await expect(drawer.getByRole("heading", { name: "Organization result" })).toBeVisible();
      await expect(drawer.getByText("Web", { exact: true })).toBeVisible();
      await expect(drawer.getByText(".org", { exact: true })).toBeVisible();
      await expect(drawer.getByText(/sentinel/)).toHaveCount(0);
      for (const theme of ["light", "dark"]) {
        await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
        expect((await new AxeBuilder({ page }).include(".research-drawer").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      }
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
    }
  } finally { await db.$disconnect(); }
});
