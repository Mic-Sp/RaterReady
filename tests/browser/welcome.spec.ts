import { expect, test, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";
import { expectSyntheticBadges } from "./presentation";

/** The config permits only disposable local databases; authenticate through the real credentials form. */
async function signIn(page: Page, accountCode: keyof typeof testPasswords) {
  await page.goto("/login");
  await page.getByLabel("Email address or account identifier", { exact: true }).fill(accountCode);
  await page.getByLabel("Password", { exact: true }).fill(testPasswords[accountCode]);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(/\/(onboarding|dashboard|admin)$/);
}

/** Native arrow-key radio selection and Enter activation exercise the full optional check-in without a mouse. */
async function suggest(page: Page, indices: readonly number[]) {
  for (let index = 0; index < 3; index++) {
    const radios = page.getByRole("group", { name: new RegExp(`^${index + 1}\\.`) }).getByRole("radio");
    await radios.first().focus();
    await page.keyboard.press("Space");
    for (let step = 0; step < indices[index]; step++) await page.keyboard.press("ArrowRight");
    await expect(radios.nth(indices[index])).toBeChecked();
  }
  await page.getByRole("button", { name: "Show my starting suggestion", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "A Starting Point for You", exact: true })).toBeFocused();
}

/** Automated WCAG contrast/semantics complement explicit keyboard, focus and reflow checks. */
async function accessible(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await expectSyntheticBadges(page);
}

test("new member can skip anytime, try optional workflow help and accept a gentle welcome suggestion", async ({ page }) => {
  test.setTimeout(90000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const user = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    await db.candidateProfile.update({ where: { userId: user.id }, data: {
      onboardingCompletedAt: null, selectedLevel: "FOUNDATIONS", workflowLabRecommended: false, workflowLabProgress: "NOT_STARTED",
    } });
    const before = await db.candidateProfile.findUniqueOrThrow({ where: { userId: user.id }, include: { moduleProgress: true, practiceProgress: true, diagnostic: true } });
    const attempts = await db.assessmentAttempt.count({ where: { candidateId: user.id } });
    const credentials = await db.credential.count({ where: { attempt: { candidateId: user.id } } });
    await signIn(page, "demo-marcus");
    await expect(page).toHaveURL("/onboarding");
    await page.getByRole("link", { name: "Try the welcome check-in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Welcome to RaterReady!", exact: true })).toBeVisible();
    await expect(page.getByText("There are no wrong answers here.", { exact: false })).toBeVisible();
    await expect(page.getByRole("radio")).toHaveCount(9);
    await expect(page.getByRole("button", { name: "Start Optional Skills Check", exact: true })).toBeEnabled();
    await accessible(page);
    await page.getByRole("link", { name: "Skip the check-in and choose any level", exact: true }).click();
    await expect(page).toHaveURL("/onboarding#direct-path-heading");
    await page.getByRole("link", { name: "Try the welcome check-in", exact: true }).click();
    await page.getByRole("group", { name: /^1\./ }).getByRole("radio").first().check();
    await page.getByRole("link", { name: "Skip the check-in and choose any level", exact: true }).click();
    await expect(page).toHaveURL("/onboarding#direct-path-heading");
    const afterSkipping = await db.candidateProfile.findUniqueOrThrow({ where: { userId: user.id }, include: { moduleProgress: true, practiceProgress: true, diagnostic: true } });
    // Visiting a page can update last-active telemetry while leaving the learner’s choices and progress intact.
    expect(afterSkipping).toEqual({ ...before, lastActiveAt: afterSkipping.lastActiveAt });
    await page.goto("/welcome");
    // Practice access does not require the welcome check-in or a starting-level choice.
    await page.getByRole("navigation", { name: "Main navigation", exact: true }).getByRole("link", { name: "Practice", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Generalist Practice Scenarios", exact: true })).toBeVisible();
    await page.goto("/welcome");
    await suggest(page, [0, 0, 0]);
    const result = page.getByRole("region", { name: "A Starting Point for You", exact: true });
    await expect(result.getByRole("heading", { name: "Foundations", exact: true })).toBeVisible();
    await expect(result).toContainText("Switch anytime; completed lessons stay saved");
    await expect(result.getByRole("complementary", { name: "Workflow Skills Lab", exact: true })).toContainText("using shortcuts at your own pace");
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("welcome-foundations-desktop.png"), fullPage: true });
    await result.getByRole("link", { name: "Workflow Skills Lab", exact: true }).press("Enter");
    await expect(page.getByRole("heading", { name: "Workflow Skills Lab", exact: true })).toBeVisible();
    await page.goto("/welcome");
    await expect(page.getByRole("radio").first()).not.toBeChecked();
    await suggest(page, [0, 0, 0]);
    await page.getByRole("link", { name: "Skip this suggestion and choose any level", exact: true }).click();
    await expect(page).toHaveURL("/onboarding#direct-path-heading");
    expect((await db.candidateProfile.findUniqueOrThrow({ where: { userId: user.id } })).onboardingCompletedAt).toBeNull();
    await page.goto("/welcome");
    await suggest(page, [0, 0, 0]);
    const stale = await page.context().newPage();
    await stale.goto("/welcome");
    await page.getByRole("button", { name: "Start with Foundations", exact: true }).click();
    await expect(page).toHaveURL("/dashboard?notice=level-saved");
    await expect(page.getByLabel("Learning Level", { exact: true })).toHaveValue("FOUNDATIONS");
    await page.reload();
    const after = await db.candidateProfile.findUniqueOrThrow({ where: { userId: user.id }, include: { moduleProgress: true, practiceProgress: true, diagnostic: true } });
    expect(after.onboardingCompletedAt).not.toBeNull();
    expect(after.moduleProgress).toEqual(before.moduleProgress);
    expect(after.practiceProgress).toEqual(before.practiceProgress);
    expect(after.diagnostic).toEqual(before.diagnostic);
    expect(await db.assessmentAttempt.count({ where: { candidateId: user.id } })).toBe(attempts);
    expect(await db.credential.count({ where: { attempt: { candidateId: user.id } } })).toBe(credentials);
    await stale.getByRole("button", { name: "Choose Advanced Calibration", exact: true }).click();
    await expect(stale).toHaveURL("/dashboard");
    await expect(stale.getByLabel("Learning Level", { exact: true })).toHaveValue("FOUNDATIONS");
    expect((await db.candidateProfile.findUniqueOrThrow({ where: { userId: user.id } })).onboardingCompletedAt).toEqual(after.onboardingCompletedAt);
    await stale.close();
    await page.goto("/welcome");
    await expect(page).toHaveURL("/dashboard");
  } finally { await db.$disconnect(); }
});

test("welcome recommendations allow overrides, mobile keyboard reflow and a separate skills-check handoff", async ({ page }) => {
  test.setTimeout(90000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    await page.goto("/welcome");
    await expect(page).toHaveURL("/login");
    const user = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-elena" } });
    await db.diagnosticSession.deleteMany({ where: { candidateId: user.id } });
    await db.candidateProfile.update({ where: { userId: user.id }, data: {
      onboardingCompletedAt: null, selectedLevel: "FOUNDATIONS", diagnosticStatus: "NOT_STARTED", workflowLabRecommended: false, workflowLabProgress: "NOT_STARTED",
    } });
    await db.moduleProgress.upsert({ where: { candidateId_competency_level: { candidateId: user.id, competency: "G1", level: "ADVANCED" } }, create: { candidateId: user.id, competency: "G1", level: "ADVANCED" }, update: {} });
    const progress = await db.moduleProgress.findMany({ where: { candidateId: user.id } });
    await signIn(page, "demo-elena");
    await page.getByRole("link", { name: "Try the welcome check-in", exact: true }).click();
    await page.getByRole("link", { name: "Choose a level directly", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Choose Any Learning Level", exact: true })).toBeFocused();
    await suggest(page, [2, 2, 2]);
    const result = page.getByRole("region", { name: "A Starting Point for You", exact: true });
    await expect(result.getByRole("heading", { name: "Advanced Calibration", exact: true })).toBeVisible();
    await expect(result.getByRole("complementary", { name: "Workflow Skills Lab", exact: true })).toHaveCount(0);
    expect((await db.candidateProfile.findUniqueOrThrow({ where: { userId: user.id } })).selectedLevel).toBe("FOUNDATIONS");
    await suggest(page, [1, 1, 0]);
    await expect(result.getByRole("heading", { name: "Intermediate Practice", exact: true })).toBeVisible();
    await expect(result.getByRole("link", { name: "Workflow Skills Lab", exact: true })).toBeVisible();
    const disclosures = page.getByRole("complementary", { name: "Non-certifying welcome check-in", exact: true });
    await expect(disclosures).toContainText("never grants a credential");
    await expect(disclosures).toContainText("85% passing standard for a finalized Generalist Qualification Exam after owner review");
    await page.setViewportSize({ width: 320, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("welcome-mobile.png"), fullPage: true });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await accessible(page);
    // Starting the separate diagnostic is optional; it must not turn check-in answers into diagnostic selections or assessment scores.
    const attempts = await db.assessmentAttempt.count({ where: { candidateId: user.id } });
    await page.getByRole("button", { name: "Start Optional Skills Check", exact: true }).click();
    await expect(page).toHaveURL("/diagnostic");
    const diagnostic = await db.diagnosticSession.findUniqueOrThrow({ where: { candidateId: user.id } });
    expect(diagnostic.status).toBe("IN_PROGRESS");
    expect(diagnostic.answersJson).toEqual({});
    expect((await db.candidateProfile.findUniqueOrThrow({ where: { userId: user.id } })).onboardingCompletedAt).toBeNull();
    expect(await db.assessmentAttempt.count({ where: { candidateId: user.id } })).toBe(attempts);
    await page.getByRole("group", { name: /^Question 1/ }).getByRole("radio").nth(2).check();
    await page.getByRole("button", { name: "Get advisory feedback", exact: true }).click();
    await expect(page.getByRole("region", { name: "Suggested Starting Level" })).toContainText("Foundations");
    await page.goto("/welcome");
    await expect(page.getByRole("region", { name: "Optional Skills Check" })).toContainText("Completed");
    await page.getByRole("button", { name: "Choose Intermediate Practice", exact: true }).click();
    await expect(page).toHaveURL("/dashboard?notice=level-saved");
    const placement = page.getByRole("region", { name: "Change Your Learning Level" });
    await expect(placement.getByLabel("Learning Level", { exact: true })).toHaveValue("INTERMEDIATE");
    await expect(placement).toContainText("Diagnostic Suggestion · Foundations");
    await expect(placement.getByRole("link")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Optional Skills Check" })).toHaveCount(0);
    expect(await db.moduleProgress.findMany({ where: { candidateId: user.id } })).toEqual(progress);

    const explorations = page.getByRole("region", { name: "Optional Explorations" });
    const grid = page.locator(".dashboard-grid");
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 900 });
      expect((await explorations.boundingBox())!.width).toBeCloseTo((await grid.boundingBox())!.width, 0);
      const items = explorations.getByRole("listitem");
      const first = (await items.nth(0).boundingBox())!;
      const second = (await items.nth(1).boundingBox())!;
      const third = (await items.nth(2).boundingBox())!;
      if (width === 1280) {
        expect(second.x).toBeGreaterThan(first.x);
        expect(third.x).toBeGreaterThan(second.x);
        expect(third.y).toBe(first.y);
      }
      else expect(second.y).toBeGreaterThan(first.y);
    }

    await page.goto("/welcome");
    await expect(page).toHaveURL("/dashboard");
    await placement.getByLabel("Learning Level", { exact: true }).selectOption("ADVANCED");
    await placement.getByRole("button", { name: "Save Learning Level" }).click();
    await expect(page).toHaveURL("/dashboard?notice=level-saved");
    await expect(placement).toContainText("Diagnostic Suggestion · Foundations");
    await page.getByRole("button", { name: "Sign Out", exact: true }).click();
    await expect(page).toHaveURL("/login");
    await signIn(page, "admin-michael");
    expect((await page.goto("/welcome"))?.status()).toBe(403);
  } finally { await db.$disconnect(); }
});
