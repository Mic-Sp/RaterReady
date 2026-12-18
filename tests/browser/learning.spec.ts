import { expect, test, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";
import { expectPageSyntheticDisclosure, expectSyntheticBadges, expectSyntheticLayoutInThemes } from "./presentation";
import { generalistPracticeCompetencies } from "../../src/lib/generalist-competencies";
import { clearCapstones, setCoverage } from "./capstone-fixture";
import { diagnosticTasks } from "../../src/lib/learning-content";

/** Config permits only disposable local databases; resets synthetic learning fixtures, never Neon. */
async function resetLearner(db: PrismaClient, accountCode: string) {
  const user = await db.user.findUniqueOrThrow({ where: { accountCode } });
  await db.diagnosticSession.deleteMany({ where: { candidateId: user.id } });
  await db.moduleProgress.deleteMany({ where: { candidateId: user.id } });
  await db.candidateProfile.update({ where: { userId: user.id }, data: { selectedLevel: "FOUNDATIONS", onboardingCompletedAt: null, diagnosticStatus: "NOT_STARTED" } });
  return user.id;
}

/** Use the public form to exercise the full server-authorized onboarding entry. */
async function signIn(page: Page, accountCode: keyof typeof testPasswords) {
  await page.goto("/login");
  await page.getByLabel("Email address or account identifier", { exact: true }).fill(accountCode);
  await page.getByLabel("Password", { exact: true }).fill(testPasswords[accountCode]);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL("/onboarding");
}

/** WCAG rules include contrast; native keyboard reference disclosure is checked independently. */
async function checkAccessibility(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await expectSyntheticBadges(page);
}

/** Check narrow layout and enlarged text in both actual app themes. */
async function checkDiagnosticReflow(page: Page) {
  await page.setViewportSize({ width: 320, height: 740 });
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    for (const fontSize of ["", "200%"]) {
      await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, fontSize);
      expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll(".diagnostic-form fieldset, .advisory-signal-card")]
        .every((element) => element.scrollWidth <= element.clientWidth))).toBe(true);
      await checkAccessibility(page);
    }
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
}

test("direct advanced entry, optional reference and progress-preserving level switches", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const candidateId = await resetLearner(db, "demo-marcus");
    await clearCapstones(db, candidateId);
    await setCoverage(db, candidateId, false);
    await signIn(page, "demo-marcus");
    await expect(page.getByRole("button", { name: "Start Optional Skills Check", exact: true })).toBeVisible();
    for (const level of ["Foundations", "Intermediate Practice", "Advanced Calibration"]) {
      await expect(page.getByRole("button", { name: `Choose ${level}`, exact: true })).toBeEnabled();
    }
    const reference = page.locator("summary", { hasText: "Seven-Step Independent Evaluation Method" });
    await reference.focus(); await page.keyboard.press("Enter");
    await expect(page.getByText("Read the task and identify the requested outcome.", { exact: true })).toBeVisible();
    await checkAccessibility(page);
    await page.getByRole("button", { name: "Choose Advanced Calibration", exact: true }).click();
    await expect(page.getByLabel("Learning Level", { exact: true })).toHaveValue("ADVANCED");
    const curriculum = page.getByRole("region", { name: "Learning Curriculum" });
    await curriculum.getByRole("link", { name: "Read Lesson 1", exact: true }).click();
    await page.getByRole("button", { name: "Complete & continue", exact: true }).click();
    await expect(page).toHaveURL("/learn/G2?level=ADVANCED");
    await page.getByRole("link", { name: "Return to Dashboard", exact: true }).click();
    await expect(page.getByText("Advanced Calibration · 1 of 6 lessons marked complete", { exact: false })).toBeVisible();
    await expect(page.getByRole("region", { name: "What’s Next" }).getByRole("link", { name: "Resume Lesson 2", exact: true })).toBeVisible();
    await page.getByLabel("Learning Level", { exact: true }).selectOption("FOUNDATIONS");
    await page.getByRole("button", { name: "Save Learning Level", exact: true }).click();
    await expect(page.getByText("Foundations · 0 of 6 lessons marked complete", { exact: false })).toBeVisible();
    await expect(curriculum.getByRole("article")).toHaveCount(1);
    await expect(curriculum.getByText("Up Next", { exact: true })).toBeVisible();
    await page.getByLabel("Learning Level", { exact: true }).selectOption("ADVANCED");
    await page.getByRole("button", { name: "Save Learning Level", exact: true }).click();
    // Wait for the Server Action's persisted result before deliberately reloading the page.
    await expect(page.getByText("Advanced Calibration · 1 of 6 lessons marked complete", { exact: false })).toBeVisible();
    await page.reload();
    await expect(page.getByText("Advanced Calibration · 1 of 6 lessons marked complete", { exact: false })).toBeVisible();
    expect(await db.moduleProgress.count({ where: { candidateId } })).toBe(1);
    await expect(page.getByRole("heading", { name: "Generalist Qualification Exam Readiness", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "View Exam Readiness", exact: true })).toBeVisible();
    await checkAccessibility(page);
    await page.screenshot({ path: test.info().outputPath("learning-dashboard.png"), fullPage: true });
    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await checkAccessibility(page);
  } finally { await db.$disconnect(); }
});

test("skip before answering, resume a partial diagnostic and override advisory placement", async ({ page }) => {
  test.setTimeout(90000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const candidateId = await resetLearner(db, "demo-elena");
    const attemptsBefore = await db.assessmentAttempt.count({ where: { candidateId } });
    const credentialsBefore = await db.credential.count({ where: { attempt: { candidateId } } });
    await signIn(page, "demo-elena");
    await page.getByRole("button", { name: "Skip the diagnostic", exact: true }).click();
    await expect(page.getByRole("main").getByRole("status")).toContainText("Skills check skipped");
    await page.getByRole("button", { name: "Choose Intermediate Practice", exact: true }).click();
    await page.getByRole("button", { name: "Start Optional Skills Check", exact: true }).click();
    await expect(page.getByText("Untimed and non-certifying.", { exact: false })).toBeVisible();
    await expectPageSyntheticDisclosure(page);
    const groups = page.locator(".diagnostic-form").getByRole("group");
    await expect(groups).toHaveCount(6);
    for (const { competency, prompt, options } of diagnosticTasks) {
      const group = groups.filter({ has: page.locator(`#${competency}-prompt`) });
      await expect(group.locator("[data-synthetic-badge]")).toHaveCount(0);
      await expect(group.locator(`#${competency}-prompt`)).toHaveText(prompt.replace(/^DEMO - SYNTHETIC: /, ""));
      await expect(group.getByRole("radio")).toHaveCount(4);
      for (const option of options) await expect(group.getByRole("radio", { name: option, exact: true })).toBeVisible();
    }
    await expect(page.getByRole("timer")).toHaveCount(0);
    await expectSyntheticLayoutInThemes(page, page.locator("#G1-prompt"));
    const taskScopeChoices = page.getByRole("group", { name: /^Question 1/ }).getByRole("radio");
    await taskScopeChoices.first().focus();
    await page.keyboard.press("ArrowUp");
    await expect(taskScopeChoices.nth(3)).toBeFocused();
    await expect(taskScopeChoices.nth(3)).toHaveCSS("outline-width", "3px");
    await expect(taskScopeChoices.nth(3)).toBeChecked();
    await page.getByRole("button", { name: "Save selections for later", exact: true }).click();
    await expect(page.getByRole("main").getByRole("status")).toContainText("Your selections are saved");
    await page.reload();
    await expect(taskScopeChoices.nth(3)).toBeChecked();
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Resume Optional Skills Check", exact: true }).click();
    await expect(taskScopeChoices.nth(3)).toBeChecked();
    await checkDiagnosticReflow(page);
    await page.getByRole("button", { name: "Skip the diagnostic", exact: true }).click();
    await expect(page.getByRole("main").getByRole("status")).toContainText("Skills check skipped");
    await page.getByRole("button", { name: "Start Optional Skills Check", exact: true }).click();
    // The diagnostic's G4 sample maps to G3 Factual Verification practice.
    await page.getByRole("group", { name: /^Question 4/ }).getByRole("radio").first().check();
    await page.getByRole("button", { name: "Get advisory feedback", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Your Advisory Learning Snapshot", exact: true })).toBeVisible();
    await expectPageSyntheticDisclosure(page);
    const summary = page.getByRole("region", { name: "Suggested Starting Level", exact: true });
    await expect(summary).toContainText("Foundations");
    await expect(summary).toContainText("switch anytime");
    await expect(summary).toContainText("Based on 2 of 6 optional responses");
    await expect(page.getByRole("button", { name: "Get advisory feedback", exact: true })).toHaveCount(0);
    for (const code of ["G1", "G2", "G3", "G4", "G5", "G6"] as const) {
      const card = page.getByRole("region", { name: `Skill ${code.slice(1)} ${generalistPracticeCompetencies[code]}`, exact: true });
      await expect(card.getByRole("heading", { name: generalistPracticeCompetencies[code], exact: true })).toBeVisible();
      await expect(card.getByRole("link", { name: `Practice Skill ${code.slice(1)}`, exact: true })).toHaveAttribute("href", `/practice?competency=${code}`);
      await expect(card.getByText(code === "G3" ? "Strong signal" : "Suggested focus area", { exact: true })).toBeVisible();
    }
    await expect(page.getByText("Not sampled · this optional item was left unanswered", { exact: true })).toHaveCount(4);
    const disclosures = page.getByRole("complementary", { name: "Non-certifying advisory feedback" });
    await expect(disclosures).toContainText("Optional, untimed and non-certifying");
    await expect(disclosures).toContainText("never grants a credential");
    await expect(disclosures).toContainText("never waives the 85% passing standard for a finalized Generalist Qualification Exam after owner review");
    // Inspect actual layout at desktop, tablet, mobile and enlarged text; DOM and keyboard order follow Skills 1–6.
    await page.setViewportSize({ width: 1440, height: 1000 });
    const cards = page.locator(".advisory-signal-card");
    const desktop = await cards.evaluateAll((elements) => elements.map((element) => ({ x: element.getBoundingClientRect().x, y: element.getBoundingClientRect().y })));
    expect(desktop[0].y).toBe(desktop[2].y);
    expect(desktop[1].x).toBeGreaterThan(desktop[0].x);
    expect(desktop[3].y).toBeGreaterThan(desktop[0].y);
    expect(await cards.evaluateAll((elements) => elements.every((element) => element.querySelector("h3")!.getBoundingClientRect().y > element.querySelector(".advisory-competency-code")!.getBoundingClientRect().bottom))).toBe(true);
    await checkAccessibility(page);
    await page.screenshot({ path: test.info().outputPath("advisory-scorecard-desktop.png"), fullPage: true });
    await page.setViewportSize({ width: 900, height: 1000 });
    const tablet = await cards.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().y));
    expect(tablet[0]).toBe(tablet[1]);
    expect(tablet[2]).toBeGreaterThan(tablet[0]);
    await page.setViewportSize({ width: 320, height: 740 });
    const mobile = await cards.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().y));
    expect(mobile.every((y, index) => index === 0 || y > mobile[index - 1])).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await checkAccessibility(page);
    await page.screenshot({ path: test.info().outputPath("advisory-scorecard-mobile.png"), fullPage: true });
    await checkDiagnosticReflow(page);
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await checkAccessibility(page);
    await page.getByRole("link", { name: "Practice Skill 3", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/practice?competency=G3");
    await expect(page.getByRole("heading", { name: "Generalist Practice Scenarios", exact: true })).toBeVisible();
    await expect(page.getByLabel("Competency", { exact: true })).toHaveValue("G3");
    await page.goto("/diagnostic");
    await expect(page.getByRole("region", { name: "Suggested Starting Level", exact: true })).toContainText("Foundations");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole("link", { name: "Choose your starting level", exact: true }).press("Enter");
    await expect(page).toHaveURL("/onboarding#direct-path-heading");
    await page.getByRole("button", { name: "Choose Advanced Calibration", exact: true }).click();
    await expect(page.getByLabel("Learning Level", { exact: true })).toHaveValue("ADVANCED");
    const profile = await db.candidateProfile.findUniqueOrThrow({ where: { userId: candidateId }, include: { diagnostic: true } });
    expect(profile.diagnosticStatus).toBe("COMPLETED");
    expect(profile.selectedLevel).toBe("ADVANCED");
    expect(profile.diagnostic?.suggestedLevel).toBe("FOUNDATIONS");
    expect(await db.assessmentAttempt.count({ where: { candidateId } })).toBe(attemptsBefore);
    expect(await db.credential.count({ where: { attempt: { candidateId } } })).toBe(credentialsBefore);
  } finally { await db.$disconnect(); }
});

for (const [correctCount, expectedLevel] of [
  [3, "Foundations"], [4, "Intermediate Practice"], [5, "Intermediate Practice"], [6, "Intermediate Practice"],
] as const) {
  test(`recommends ${expectedLevel} at ${correctCount} of 6 without assigning a level`, async ({ page }) => {
    const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
    try {
      const candidateId = await resetLearner(db, "demo-elena");
      await signIn(page, "demo-elena");
      await page.getByRole("button", { name: "Start Optional Skills Check", exact: true }).click();
      for (const [index, correctChoice] of [2, 1, 3, 0, 2, 1].entries()) {
        const choice = index < correctCount ? correctChoice : (correctChoice + 1) % 4;
        await page.getByRole("group", { name: new RegExp(`^Question ${index + 1} ·`) }).getByRole("radio").nth(choice).check();
      }
      const submission = page.waitForRequest(request => request.method() === "POST" && new URL(request.url()).pathname === "/diagnostic"
        && Boolean(request.headers()["next-action"]));
      await page.getByRole("button", { name: "Get advisory feedback", exact: true }).click();
      const summary = page.getByRole("region", { name: "Suggested Starting Level", exact: true });
      await expect(summary.getByText(expectedLevel, { exact: true })).toBeVisible();
      await expect(page.getByText("Strong signal", { exact: true })).toHaveCount(correctCount);
      await expect(page.getByRole("link", { name: "Return to Dashboard" })).toHaveAttribute("href", "/dashboard");
      await expect(page.locator("main form")).toHaveCount(0);
      const profile = await db.candidateProfile.findUniqueOrThrow({ where: { userId: candidateId }, include: { diagnostic: true } });
      expect(profile.selectedLevel).toBe("FOUNDATIONS");
      expect(profile.onboardingCompletedAt).toBeNull();
      expect(profile.diagnostic?.suggestedLevel).toBe(correctCount < 4 ? "FOUNDATIONS" : "INTERMEDIATE");

      if (correctCount === 3 || correctCount === 4) {
        const request = await submission;
        const headers = { ...request.headers() };
        delete headers["content-length"];
        delete headers.cookie;
        const replay = await page.request.post(request.url(), { headers, data: request.postDataBuffer()! });
        expect(await replay.text()).toContain("already-completed");
        expect(await db.diagnosticSession.findUnique({ where: { candidateId } })).toEqual(profile.diagnostic);

        await page.goto("/diagnostic?notice=updated");
        await expect(page.getByRole("heading", { name: "Optional Skills Check Complete" })).toBeVisible();
        await expect(page.locator("main form")).toHaveCount(0);
        await page.getByRole("link", { name: "Choose your starting level", exact: true }).click();
        const options = page.getByRole("region", { name: "Optional Skills Check" });
        await expect(options).toContainText("Completed");
        await expect(options.getByRole("button")).toHaveCount(0);
        await page.getByRole("button", { name: `Choose ${expectedLevel}`, exact: true }).click();
        const placement = page.getByRole("region", { name: "Change Your Learning Level" });
        await expect(placement).toContainText(`Diagnostic Suggestion · ${expectedLevel}`);
        await expect(placement.getByRole("link")).toHaveCount(0);
        await expect(page.getByRole("region", { name: "Optional Skills Check" })).toHaveCount(0);
        await expect(page.getByRole("region", { name: "What’s Next" }).getByRole("link")).toHaveAttribute("href", /\/learn/);
        await page.goto("/welcome");
        await expect(page).toHaveURL("/dashboard");
      }

      if (correctCount === 6) {
        await summary.getByRole("link", { name: "browse advanced scenarios in Practice" }).click();
        await expect(page).toHaveURL("/practice?level=ADVANCED");
        await expect(page.getByLabel("Scenario Difficulty")).toHaveValue("ADVANCED");
        await page.goto("/diagnostic");
        await page.getByRole("link", { name: "Choose your starting level", exact: true }).click();
        await page.getByRole("button", { name: "Choose Advanced Calibration", exact: true }).click();
        await expect(page.getByLabel("Learning Level", { exact: true })).toHaveValue("ADVANCED");
      }
    } finally { await db.$disconnect(); }
  });
}

test("restarts an older question bank draft and preserves completed historical feedback", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const candidateId = await resetLearner(db, "demo-elena");
    const answersJson = { G1: "0", G2: "1", G3: "2", G4: "1", G5: "2" };
    await db.diagnosticSession.create({ data: { candidateId, version: 1, answersJson } });
    await db.candidateProfile.update({ where: { userId: candidateId }, data: { diagnosticStatus: "IN_PROGRESS" } });
    await signIn(page, "demo-elena");
    await page.goto("/diagnostic");
    await expect(page.getByText("Start the updated check to answer the new questions.", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Start Optional Skills Check", exact: true }).click();
    await expect(page.getByRole("main").getByRole("status")).toContainText("a fresh set of selections");
    await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);

    // The current cap applies to older suggestions while the saved item feedback still describes the original attempt.
    const message = "You connected the notebook total to the supplied record and calculation.";
    const feedbackJson = { answeredCount: 5, suggestedLevel: "ADVANCED", items: diagnosticTasks.map(({ competency }) => ({
      competency, outcome: competency === "G6" ? "Not observed" : "Shown in this task", message: competency === "G4" ? message : "Historical synthetic sample.",
    })) };
    await db.diagnosticSession.update({ where: { candidateId }, data: {
      version: 1, answersJson, status: "COMPLETED", completedAt: new Date(), suggestedLevel: "ADVANCED", feedbackJson,
    } });
    await db.candidateProfile.update({ where: { userId: candidateId }, data: { diagnosticStatus: "COMPLETED" } });
    await page.goto("/diagnostic");
    await expect(page.getByRole("region", { name: "Suggested Starting Level" }).getByText("Intermediate Practice", { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Skill 3 Factual Verification" })).toContainText(message);
    await expect(page.getByRole("radio")).toHaveCount(0);
  } finally { await db.$disconnect(); }
});
