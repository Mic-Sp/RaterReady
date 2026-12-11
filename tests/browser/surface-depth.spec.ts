import { expect, test, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";
import { clearCapstones, setCoverage } from "./capstone-fixture";
import { expectSyntheticBadges } from "./presentation";

/** Real sign-in; browser config validates a disposable local database before fixture preparation. */
async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email address or account identifier", { exact: true }).fill("demo-elena");
  await page.getByLabel("Password", { exact: true }).fill(testPasswords["demo-elena"]);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL("/dashboard");
}

/** Inspect overflow as well as WCAG rules: clipped descendants can escape a document-only width assertion. */
async function accessible(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await page.locator(".learning-card, .readiness-summary-card").evaluateAll((cards) => cards.every((card) => card.scrollWidth <= card.clientWidth + 1))).toBe(true);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await expectSyntheticBadges(page);
}

test("slate canvas, elevated cards and readiness summaries fit desktop, intermediate widths and mobile", async ({ page }) => {
  test.setTimeout(150000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const user = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-elena" } });
    await clearCapstones(db, user.id); await setCoverage(db, user.id, false);
    await db.candidateProfile.update({ where: { userId: user.id }, data: { onboardingCompletedAt: new Date() } });
    await signIn(page);
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(238, 242, 246)");
    const dashboardGradient = await page.locator(".dashboard-header").evaluate((header) => getComputedStyle(header).backgroundImage);
    for (const path of ["/learn", "/practice", "/technical-preview", "/capstone", "/opportunities"]) {
      await page.goto(path);
      if (path !== "/technical-preview") {
        const shell = page.locator(".learner-page");
        await expect(shell).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
        await expect(shell).toHaveCSS("border-top-width", "0px");
        await expect(shell.locator(".learner-page-header")).toHaveCSS("background-image", dashboardGradient);
      }
      if (path === "/capstone" || path === "/opportunities") {
        const progress = page.getByRole("progressbar", { name: "Required Practice Completions" });
        await expect(progress).toHaveAttribute("aria-valuenow", "0");
        await expect(progress.locator(":scope > span")).toHaveCount(6);
      }
      for (const width of [1280, 1024, 900, 768, 640, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await accessible(page);
      }
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await accessible(page);
      await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    }
    await page.goto("/capstone");
    const examDetails = page.locator("details.exam-details");
    await expect(examDetails.getByText("Passing threshold: 85%", { exact: true })).toBeHidden();
    await examDetails.locator("summary").press("Enter");
    await expect(examDetails.getByRole("listitem")).toHaveCount(6);
    await expect(page.locator(".blueprint-grid dd")).toHaveText(["40 points", "30 points", "25 points", "5 points"]);
    await expect(examDetails.getByText("Passing threshold: 85%", { exact: true })).toBeVisible();
    const policy = page.locator("details.exam-policy");
    await policy.locator("summary").press("Enter");
    await expect(policy.getByRole("listitem")).toHaveCount(4);
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await accessible(page);
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({ path: test.info().outputPath("qualification-readiness-cards.png"), fullPage: true });
    await page.goto("/practice");
    const card = page.locator(".learning-card").first();
    await expect(card).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await card.hover();
    await expect(card).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, -2)");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(card).toHaveCSS("transform", "none");
    await expect(card).toHaveCSS("transition-duration", "0s");
  } finally { await db.$disconnect(); }
});

test("practice and preview sticky references remain keyboard operable without obscuring evaluation controls", async ({ page }) => {
  test.setTimeout(90000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const user = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-elena" } });
    await db.candidateProfile.update({ where: { userId: user.id }, data: { onboardingCompletedAt: new Date() } });
    await signIn(page);
    for (const [track, family, root] of [["GENERALIST", "demo-generalist-g1", "/practice"], ["TECHNICAL_PREVIEW", "demo-technical-comprehension", "/technical-preview"]] as const) {
      const scenario = await db.scenario.findFirstOrThrow({ where: { family: { code: family }, track, bank: "PRACTICE", status: "PUBLISHED" } });
      await db.practiceDraft.deleteMany({ where: { candidateId: user.id, scenarioId: scenario.id } });
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(`${root}/${scenario.id}`);
      const bar = page.getByRole("region", { name: "Evaluation workspace status", exact: true });
      await expect(bar).toHaveCSS("position", "sticky");
      const toggle = bar.getByText("Quick Reference", { exact: true });
      const learningReference = bar.locator("#workspace-learning-reference");
      const evidence = page.getByRole("region", { name: "Supplied Verification Evidence", exact: true });
      const evidenceHeight = (await evidence.boundingBox())!.height;
      await expect(evidence.locator("#workspace-learning-reference")).toHaveCount(0);
      await toggle.press("Enter");
      await expect(bar.locator(".workspace-quick-reference")).toHaveAttribute("open", "");
      await learningReference.locator("summary").press("Enter");
      await expect(learningReference).toHaveAttribute("open", "");
      expect((await evidence.boundingBox())!.height).toBe(evidenceHeight);
      const panel = bar.locator(".workspace-reference-content");
      expect((await panel.boundingBox())!.width).toBeGreaterThan((await bar.boundingBox())!.width - 4);
      if (track === "GENERALIST") {
        const cards = panel.locator(".rubric-criteria > div");
        await expect(cards).toHaveCount(3);
        for (const card of await cards.all()) expect((await card.boundingBox())!.width).toBeGreaterThan(220);
      }
      await page.keyboard.press("Escape");
      await expect(toggle).toBeFocused();
      await expect(bar.locator(".workspace-quick-reference")).not.toHaveAttribute("open", "");
      for (const width of [1280, 768, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await accessible(page);
        if (width === 320) await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
        const control = page.getByRole("group", { name: "Comparative Judgment", exact: true }).getByRole("radio").first();
        await control.focus();
        await expect(control).toBeFocused();
        expect((await control.boundingBox())!.y).toBeGreaterThanOrEqual((await bar.boundingBox())!.y + (await bar.boundingBox())!.height);
        expect((await bar.boundingBox())!.height).toBeLessThan(600);
        if (width === 320) await bar.screenshot({ path: test.info().outputPath(`${track.toLowerCase()}-sticky-mobile-zoom.png`) });
        await toggle.press("Enter");
        if (width === 320) {
          const panelBounds = (await panel.boundingBox())!;
          expect(panelBounds.x).toBeGreaterThanOrEqual(0);
          expect(panelBounds.x + panelBounds.width).toBeLessThanOrEqual(width);
          expect(await panel.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
          await accessible(page);
        }
        await page.keyboard.press("Escape");
        await expect(toggle).toBeFocused();
        await accessible(page);
        await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
      }
    }
  } finally { await db.$disconnect(); }
});
