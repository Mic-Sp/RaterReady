import { expect, test, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";
import { expectPracticeResultsLayout, expectPinnedRubric, expectSourceFirst } from "./workspace-order";
import { expectNoFixtureSlugs, expectPageSyntheticDisclosure, expectResponseDisclosures, expectSyntheticBadges } from "./presentation";
import { technicalPreviewCompetencies } from "../../src/lib/technical-preview-content";

/** Authenticate normally; config and setup restrict every database operation to a disposable local fixture database. */
async function signIn(page: Page, accountCode: "demo-marcus" | "demo-elena", destination = "/dashboard") {
  await page.goto("/login");
  await page.getByLabel("Email address or account identifier", { exact: true }).fill(accountCode);
  await page.getByLabel("Password", { exact: true }).fill(testPasswords[accountCode]);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(destination);
}

/** Real browser semantics and contrast complement native keyboard and mobile reflow checks. */
async function accessible(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await expectSyntheticBadges(page);
}

/** Check the rendered shell and descendants, including collapsed content, for cross-track references. */
async function expectTechnicalBoundary(page: Page) {
  const main = page.getByRole("main");
  const notice = main.getByRole("complementary", { name: "Technical Preview · Non-Credentialing" });
  await expect(notice).toContainText("They do not grant a Technical credential or Generalist exam credit.");
  await expect(notice).toContainText("optional and untimed");
  await expect(notice).toContainText("Written feedback carries no points");
  expect(await main.textContent()).not.toMatch(/\bG[1-6]\b/);
  await expect(main.locator('a[href^="/learn/"], a[href*="competency=G"]')).toHaveCount(0);
}

/** Check contrast and page/card reflow in each theme at both requested sizes. */
async function checkTechnicalLayouts(page: Page, checkLayout: (mobile: boolean) => Promise<void>) {
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    for (const mobile of [false, true]) {
      await page.setViewportSize(mobile ? { width: 320, height: 740 } : { width: 1440, height: 1000 });
      await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, mobile ? "200%" : "");
      expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll(".learning-card, .preview-notice, .workspace-status-bar")]
        .every((element) => element.scrollWidth <= element.clientWidth + 1))).toBe(true);
      await checkLayout(mobile);
      // Viewport changes can leave a control clipped halfway under the sticky header.
      // Audit the default reading position. Workspace focus tests cover reveal on keyboard navigation.
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await accessible(page);
    }
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ colorScheme: "light" });
}

test("optional workflow walkthrough supports recommendations, keyboard setup, persistence, reset and reflow", async ({ page }) => {
  test.setTimeout(180000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const user = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    await db.candidateProfile.update({ where: { userId: user.id }, data: {
      onboardingCompletedAt: null, workflowLabRecommended: false, workflowLabProgress: "NOT_STARTED",
    } });
    const progress = await db.practiceProgress.findMany({ where: { candidateId: user.id } });
    const attempts = await db.assessmentAttempt.count({ where: { candidateId: user.id } });
    await signIn(page, "demo-marcus", "/onboarding");
    await page.getByRole("link", { name: "Try the welcome check-in" }).click();
    await page.getByRole("group", { name: /^3\. Everyday computer tasks/ }).getByRole("radio").first().check();
    await page.getByRole("button", { name: "Show my starting suggestion" }).click();
    await page.getByRole("button", { name: "Start with Foundations" }).click();
    await expect(page).toHaveURL("/dashboard?notice=level-saved");

    const dashboard = await page.context().newPage();
    const learn = await page.context().newPage();
    await Promise.all([dashboard.goto("/dashboard"), learn.goto("/learn")]);
    const dashboardStrip = dashboard.getByRole("complementary", { name: "Recommended from your check-in" });
    const learnStrip = learn.getByRole("complementary", { name: "Before you begin" });
    const labEntry = dashboard.getByRole("region", { name: "Optional Explorations" }).getByRole("listitem").filter({ hasText: "Workflow Skills Lab" });
    await expect(dashboardStrip).toBeVisible();
    expect(await dashboardStrip.evaluate((strip) => strip.previousElementSibling?.querySelector("h2")?.textContent)).toBe("What’s Next");
    await expect(dashboardStrip.getByText("Set up your evaluation workspace in the Workflow Skills Lab →", { exact: true })).toBeVisible();
    await expect(dashboardStrip.getByRole("link", { name: "Workflow Skills Lab" })).toHaveCSS("display", "inline");
    await expect(learnStrip).toBeVisible();
    await expect(learnStrip.getByRole("link", { name: "Workflow Skills Lab" })).toHaveAttribute("href", "/workflow-lab");
    await expect(labEntry.getByText("Recommended", { exact: true })).toBeVisible();

    await learnStrip.getByRole("button", { name: "Dismiss Workflow Skills Lab recommendation" }).click();
    await expect(dashboardStrip).toHaveCount(0);
    await learn.reload();
    await expect(learnStrip).toHaveCount(0);
    await expect(labEntry.getByText("Recommended", { exact: true })).toBeVisible();
    // Restore eligibility so completion can be tested while the two notices are visible.
    await page.evaluate((id) => localStorage.removeItem(`raterready:dismissed-workflow-lab:${id}`), user.id);
    await expect(learnStrip).toBeVisible();
    await expect(dashboardStrip).toBeVisible();
    await page.reload();
    await page.getByRole("complementary", { name: "Recommended from your check-in" }).getByRole("link", { name: "Workflow Skills Lab" }).click();
    await expect(page.getByRole("heading", { name: "Workflow Skills Lab", exact: true })).toBeVisible();
    await expect(page.getByText(/Optional five-minute setup guide.*never graded/)).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Follow the Assessment’s Own Rules" })).toContainText("third-party assessment or employer");
    const examNote = page.getByRole("complementary", { name: "Production Setup and the Timed Exam" });
    for (const label of ["Verify Claims (Live Web Check)", "Preview source", "Research scratchpad", "clear on reload"]) {
      await expect(examNote).toContainText(label);
    }
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await accessible(page);
    await page.emulateMedia({ colorScheme: "light" });
    const steps = page.getByRole("navigation", { name: "Setup steps" });
    const step = (number: number) => steps.getByRole("button", { name: new RegExp(`^Step ${number}:`) });
    const next = (number: number) => page.getByRole("button", { name: `Complete & continue to Step ${number}` });
    const updates = page.getByRole("status", { name: "Walkthrough updates" });
    const feedback = page.getByRole("status", { name: "Setup check feedback" });
    const setup = page.getByRole("region", { name: "Set Up Your Workspace" });
    const os = setup.getByRole("group", { name: "Operating system" });
    await expect(steps.getByRole("button")).toHaveCount(5);
    await expect(step(1)).toHaveAttribute("aria-current", "step");
    await expect(next(2)).toBeDisabled();
    const windows = os.getByRole("radio", { name: "Windows" });
    await windows.check();
    await windows.press("ArrowRight");
    await expect(os.getByRole("radio", { name: "macOS" })).toBeChecked();
    await expect(setup.getByRole("table", { name: "macOS window shortcuts" }).locator("kbd > kbd").first()).toHaveText("Fn");
    await accessible(page);

    const cutOff = page.getByRole("radio", { name: "A response is cut off" });
    await cutOff.press("Space");
    await expect(cutOff).toBeChecked();
    await expect(feedback).toContainText("Try widening the windows");
    await expect(labEntry.getByText("In Progress", { exact: true })).toBeVisible();
    await expect(next(2)).toBeEnabled();
    await expect(next(2)).toHaveClass(/primary-button/);
    await expect(step(1)).toHaveAccessibleName(/complete/);
    await next(2).press("Enter");
    await expect(page.getByRole("heading", { name: "Set Up Tabs and Zoom" })).toBeFocused();
    await expect(updates).toHaveAttribute("aria-live", "polite");
    await expect(updates).toHaveText("Step 2 of 5");
    await expect(setup.getByRole("table", { name: "macOS browser shortcuts" })).toBeVisible();
    await expect(page.getByText("1 of 5 complete")).toBeVisible();

    await page.reload();
    await expect(step(2)).toHaveAttribute("aria-current", "step");
    await expect(step(1)).toHaveAccessibleName(/complete/);
    await expect(page.getByText("1 of 5 complete")).toBeVisible();
    await page.getByRole("button", { name: "Previous step" }).press("Enter");
    await expect(page.getByRole("heading", { name: "Arrange Your Comparison Windows" })).toBeFocused();
    await step(5).click();
    await expect(page.getByRole("button", { name: "Finish walkthrough" })).toBeDisabled();
    await step(2).click();

    await page.getByRole("radio", { name: "Task and rubric first, source next, both readable" }).check();
    await next(3).click();
    await page.getByRole("button", { name: "Compare with model" }).click();
    await expect(feedback).toContainText("Try adding a short note under Claim");
    await expect(next(4)).toBeEnabled();
    for (const label of ["Claim", "Source", "Uncertainty", "Judgment"]) {
      await page.getByRole("textbox", { name: label }).fill("Temporary synthetic practice note");
    }
    await page.getByRole("button", { name: "Compare with model" }).click();
    await expect(page.getByText("Worked model")).toBeVisible();
    await expect(page.getByText("3 of 5 complete")).toBeVisible();
    await page.reload();
    await expect(step(3)).toHaveAttribute("aria-current", "step");
    await expect(page.getByRole("textbox", { name: "Claim" })).toHaveValue("");
    await expect(page.getByText("3 of 5 complete")).toBeVisible();
    await next(4).click();
    await page.getByRole("radio", { name: /3 minutes Understand/ }).check();
    await next(5).click();
    await os.getByRole("radio", { name: "macOS" }).check();
    const lookup = setup.getByRole("region", { name: "Setup Check" }).getByText(/Try it now/).locator("..");
    await expect(lookup.locator("kbd > kbd")).toHaveText(["Cmd", "F"]);
    await page.getByRole("radio", { name: "June 3", exact: true }).check();
    await expect(feedback).toContainText("notice was drafted");
    await expect(page.getByText("5 of 5 complete")).toBeVisible();
    await expect(step(5)).toHaveAccessibleName(/complete/);
    const complete = page.getByRole("heading", { name: "Walkthrough Complete" });
    const finish = page.getByRole("button", { name: "Finish walkthrough" });
    const practice = setup.getByRole("link", { name: "Try these habits in Generalist practice" });
    const summary = setup.getByRole("region", { name: "Walkthrough Complete" });
    const reopen = summary.getByRole("button", { name: "Reopen walkthrough steps", expanded: false });
    const hide = summary.getByRole("button", { name: "Hide walkthrough steps", expanded: true });
    await expect(complete).toHaveCount(0);
    await expect(practice).toHaveClass("inline-link");
    await expect(setup.getByRole("link", { name: "Return to Dashboard" })).toBeVisible();

    await page.reload();
    await expect(finish).toBeEnabled();
    await expect(complete).toHaveCount(0);
    await finish.click();
    await expect(complete).toBeVisible();
    await expect(dashboardStrip).toHaveCount(0);
    await expect(learnStrip).toHaveCount(0);
    await expect(labEntry.getByText("Completed", { exact: true })).toBeVisible();
    await expect(complete).toBeFocused();
    await expect(complete).toBeInViewport({ ratio: 1 });
    await expect(updates).toHaveText("Walkthrough complete. All 5 setup steps are complete.");
    await expect(practice).toHaveAttribute("href", "/practice");
    await expect(practice).toHaveClass(/primary-button/);
    await expect(practice).toBeInViewport();
    await expect(steps).toBeHidden();
    await expect(os).toBeHidden();
    await expect(finish).toBeHidden();
    await expect(reopen).toHaveAttribute("aria-controls", "workflow-steps");
    await accessible(page);

    await page.reload();
    await expect(reopen).toBeVisible();
    await expect(steps).toBeHidden();
    await reopen.press("Enter");
    await expect(hide).toBeFocused();
    await expect(step(5)).toHaveAttribute("aria-current", "step");
    await page.keyboard.press("Tab");
    await expect(step(1)).toBeFocused();
    await page.reload();
    await expect(hide).toBeVisible();
    await expect(os).toBeVisible();
    await hide.click();
    await expect(reopen).toBeFocused();
    await expect(steps).toBeHidden();
    await reopen.click();
    await finish.press("Enter");
    await expect(complete).toBeFocused();
    await expect(complete).toBeInViewport({ ratio: 1 });
    await expect(updates).toHaveText("Walkthrough complete. All 5 setup steps are complete.");
    await expect(steps).toBeHidden();
    await page.getByRole("button", { name: "Reset walkthrough" }).click();
    await expect(page.getByText("0 of 5 complete")).toBeVisible();
    await expect(complete).toHaveCount(0);
    await expect(step(1)).toHaveAttribute("aria-current", "step");
    await expect(page.getByRole("heading", { name: "Arrange Your Comparison Windows" })).toBeFocused();
    await expect(practice).toHaveClass("inline-link");
    await expect(updates).toHaveText("Walkthrough reset. Step 1 of 5.");
    await page.reload();
    await expect(step(1)).toHaveAttribute("aria-current", "step");
    await expect(page.getByText("0 of 5 complete")).toBeVisible();

    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    for (const number of [1, 2, 3, 4, 5]) {
      await step(number).click();
      await expect(step(number)).toHaveAttribute("aria-current", "step");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      await accessible(page);
    }
    await page.getByRole("link", { name: "Return to Dashboard", exact: true }).click();
    await expect(page).toHaveURL("/dashboard");
    await expect(page.getByRole("complementary", { name: "Recommended from your check-in" })).toHaveCount(0);
    expect(await db.candidateProfile.findUniqueOrThrow({ where: { userId: user.id } })).toMatchObject({
      workflowLabRecommended: true, workflowLabProgress: "COMPLETED",
    });
    expect(await db.practiceProgress.findMany({ where: { candidateId: user.id } })).toEqual(progress);
    expect(await db.assessmentAttempt.count({ where: { candidateId: user.id } })).toBe(attempts);
  } finally { await db.$disconnect(); }
});

test("Technical Preview reuses accessible practice scoring with approved ties and no Generalist or credential changes", async ({ page }) => {
  test.setTimeout(120000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const user = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-elena" } });
    await db.candidateProfile.update({ where: { userId: user.id }, data: { onboardingCompletedAt: new Date() } });
    const scenario = await db.scenario.findFirstOrThrow({ where: { family: { code: "demo-technical-solution-ranking" }, bank: "PRACTICE", version: 1 } });
    await db.practiceDraft.deleteMany({ where: { candidateId: user.id, scenarioId: scenario.id } });
    // Navigation heartbeats update lastActiveAt independently of practice and progress.
    const profileQuery = { where: { userId: user.id }, include: { moduleProgress: true, practiceProgress: true, diagnostic: true },
      omit: { lastActiveAt: true } } as const;
    const profile = await db.candidateProfile.findUniqueOrThrow(profileQuery);
    const credentials = await db.credential.count({ where: { attempt: { candidateId: user.id } } });
    const capstones = await db.assessmentAttempt.count({ where: { candidateId: user.id, mode: "CAPSTONE" } });
    const exposures = await db.scenarioExposure.findMany({ where: { candidateId: user.id }, orderBy: { familyId: "asc" } });
    const attempts = await db.assessmentAttempt.count({ where: { candidateId: user.id, track: "TECHNICAL_PREVIEW" } });
    await signIn(page, "demo-elena");
    await page.getByRole("main").getByRole("link", { name: "Technical Preview", exact: true }).click();
    await expect(page.getByRole("main").locator("h1 + .track-subtitle")).toContainText("Build technical evaluation skills across six competencies");
    await expectNoFixtureSlugs(page);
    await expectPageSyntheticDisclosure(page);
    const cards = page.locator(".practice-catalog .learning-card");
    await expect(cards.getByRole("heading")).toHaveText([
      "Code Comprehension: Trace a Positive Sum",
      "Bug Detection: Distinguish a Strict Boundary",
      "Behavior Verification: Check the Empty Case",
      "Instruction Compliance: Preserve the Input Array",
      "Rank Technical Solutions: Accept an Equivalent Tie",
      "Justify a Technical Verdict with Test Evidence",
    ]);
    await expect(cards.locator(".competency-tag")).toHaveText([
      "Technical Skill 1 · Foundations", "Technical Skill 2 · Foundations", "Technical Skill 3 · Intermediate Practice", "Technical Skill 4 · Intermediate Practice", "Technical Skill 5 · Advanced Calibration", "Technical Skill 6 · Advanced Calibration",
    ]);
    await expect(cards.locator(".learning-card-summary")).toHaveText(technicalPreviewCompetencies.map(({ summary }) => summary));
    const competencyFilter = page.getByLabel("Technical Competency");
    await competencyFilter.focus();
    await competencyFilter.selectOption("T6");
    await expect(competencyFilter).toBeFocused();
    await expect(page).toHaveURL("/technical-preview?competency=T6");
    await page.reload();
    await expect(cards.locator(".competency-tag")).toHaveText(["Technical Skill 6 · Advanced Calibration"]);
    await competencyFilter.selectOption("");
    await expect(cards).toHaveCount(6);
    await expectTechnicalBoundary(page);
    const catalogReference = page.locator("summary").filter({ hasText: "Technical Preview Reference" });
    await catalogReference.press("Enter");
    await expect(catalogReference).toBeFocused();
    await expect(catalogReference.locator("..").getByRole("listitem")).toHaveCount(6);
    await expect(catalogReference.locator("..").getByText("Technical Skill 5 · Comparative Technical Judgment", { exact: true })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(/\b[GT][1-6]\b/);
    await checkTechnicalLayouts(page, async (mobile) => {
      if (mobile) {
        const positions = await cards.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().top));
        expect(positions.every((top, index) => index === 0 || top > positions[index - 1])).toBe(true);
      }
    });
    const actions = cards.getByRole("link", { name: "Open Scenario", exact: true });
    await actions.first().focus();
    for (let index = 0; index < 5; index++) {
      await expect(actions.nth(index)).toBeFocused();
      await page.keyboard.press(index === 4 ? "Enter" : "Tab");
    }
    await expect(page.locator("pre code")).toHaveCount(2);
    await expectResponseDisclosures(page, 2, 0);
    await expect(page.locator('[data-workspace-section="task"] .workspace-card-content')).toBeVisible();
    await expect(page.getByRole("region", { name: "Evaluation workspace status" }).locator(".competency-tag")).toHaveText("Technical Skill 5 · Untimed");
    await expectSourceFirst(page, "Supplied Verification Evidence");
    const evidence = page.getByRole("region", { name: "Supplied Verification Evidence" });
    await expect(evidence.getByText("Execution Trace Record", { exact: true })).toBeVisible();
    await expect(evidence.locator("li [data-synthetic-badge]")).toHaveCount(0);
    await expectPinnedRubric(page, "Technical Evaluation Rubric", "Version 1", true);
    await expectNoFixtureSlugs(page);
    await expectTechnicalBoundary(page);
    for (const field of ["answerKeyJson", "allowedAlternativesJson", "approvedByAccountCode", scenario.expertExplanation]) expect(await page.content()).not.toContain(field);
    const judgment = page.getByRole("group", { name: "Comparative Judgment" }).getByRole("radio", { name: "A and B are tied", exact: true });
    await judgment.focus(); await page.keyboard.press("Space");
    for (const label of ["Behavior or Reported Result Matches the Contract", "Instruction Compliance", "Explanation Matches the Code and Evidence"]) {
      await page.getByRole("group", { name: label, exact: true }).getByRole("radio", { name: "Both meet the criterion", exact: true }).check();
    }
    const source = page.getByRole("checkbox", { name: "Use source: Execution Trace Record", exact: true });
    await expect(source).toHaveValue("demo-positive-count-trace");
    await source.check();
    const prose = "DEMO - SYNTHETIC: Both count only positive finite integers, preserve input, and return 2 for the supplied example; a tie meets the primary requirements.";
    await page.getByLabel("Written Justification", { exact: true }).fill(prose);
    await page.getByRole("button", { name: "Save Draft", exact: true }).click();
    await expect(page.getByRole("main").getByRole("status")).toContainText("Draft saved on the server");
    await page.reload();
    await expect(page.getByLabel("Written Justification", { exact: true })).toHaveValue(prose);
    await checkTechnicalLayouts(page, async (mobile) => {
      await expectSourceFirst(page, "Supplied Verification Evidence");
      const a = (await page.getByRole("region", { name: "Response A", exact: true }).boundingBox())!;
      const b = (await page.getByRole("region", { name: "Response B", exact: true }).boundingBox())!;
      if (mobile) {
        expect(b.y).toBeGreaterThan(a.y + a.height);
      } else {
        expect(b.x).toBeGreaterThan(a.x);
        expect(Math.abs(a.y - b.y)).toBeLessThan(2);
      }
    });
    await page.screenshot({ path: test.info().outputPath("technical-preview-desktop.png"), fullPage: true });
    await page.getByRole("button", { name: "Submit Practice Evaluation", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Results & Feedback", exact: true })).toBeFocused();
    const comparison = page.getByRole("region", { name: "Judgment Comparison" });
    const selection = comparison.locator("dd").first();
    await expect(selection).toHaveText(/^Valid Tie — Response \(A\) and Response \(B\)/);
    await expect(comparison.getByRole("listitem")).toHaveText(["Response (A)", /^Valid Tie — Response \(A\) and Response \(B\)/]);
    await expect(page.getByRole("radio")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Submit Practice Evaluation", exact: true })).toHaveCount(0);
    await expect(page.getByText("Structured picks score: 95 / 95", { exact: true })).toBeVisible();
    await expect(page.locator(".automated-checks-passed")).toContainText("Tier 1 submission checks passed");
    await expect(page.getByText("Skill check complete", { exact: true })).toBeVisible();
    await expectPracticeResultsLayout(page);
    await expect(evidence.getByText("Execution Trace Record", { exact: true })).toBeVisible();
    await expectNoFixtureSlugs(page);
    await expect(page.getByRole("heading", { name: "Approved Alternative Accepted", exact: true })).toBeVisible();
    await expect(page.getByText(/The simulated owner approves a tie because both solutions satisfy/)).toBeVisible();
    await expect(page.getByText(scenario.expertExplanation.replace(/^DEMO - SYNTHETIC: /, ""), { exact: true })).toBeVisible();
    await expectTechnicalBoundary(page);
    const review = page.getByRole("button", { name: "Review Technical Skill 5 · Comparative Technical Judgment", exact: true });
    await review.press("Enter");
    const workspaceReference = page.locator("#workspace-learning-reference");
    await expect(workspaceReference.locator("summary")).toBeFocused();
    await expect(workspaceReference.getByText("Technical Skill 5 · Comparative Technical Judgment", { exact: true })).toBeVisible();
    await accessible(page);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Results & Feedback", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Start New Attempt", exact: true }).click();
    await expect(page.locator('input[type="radio"]:checked, input[type="checkbox"]:checked')).toHaveCount(0);
    await expect(page.getByLabel("Written Justification", { exact: true })).toHaveValue("");
    await expectSourceFirst(page, "Supplied Verification Evidence");
    await page.getByRole("group", { name: "Comparative Judgment" }).getByRole("radio", { name: "Response A is better", exact: true }).check();
    for (const label of ["Behavior or Reported Result Matches the Contract", "Instruction Compliance", "Explanation Matches the Code and Evidence"]) await page.getByRole("group", { name: label, exact: true }).getByRole("radio", { name: "Both meet the criterion", exact: true }).check();
    await source.check();
    await page.getByLabel("Written Justification", { exact: true }).fill(prose);
    await page.getByRole("button", { name: "Submit Practice Evaluation", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Results & Feedback", exact: true })).toBeVisible();
    await expect(selection).toHaveText("Response (A)");
    await page.getByRole("link", { name: "Browse Technical Preview Exercises", exact: true }).click();
    await expect(page.locator(".practice-catalog > li")).toHaveCount(6);
    await page.getByRole("link", { name: "Return to Dashboard", exact: true }).click();
    await expect(page.getByRole("link", { name: "View Exam Readiness", exact: true })).toBeVisible();
    expect(await db.candidateProfile.findUniqueOrThrow(profileQuery)).toEqual(profile);
    expect(await db.scenarioExposure.findMany({ where: { candidateId: user.id }, orderBy: { familyId: "asc" } })).toEqual(exposures);
    expect(await db.credential.count({ where: { attempt: { candidateId: user.id } } })).toBe(credentials);
    expect(await db.assessmentAttempt.count({ where: { candidateId: user.id, mode: "CAPSTONE" } })).toBe(capstones);
    expect(await db.assessmentAttempt.count({ where: { candidateId: user.id, track: "TECHNICAL_PREVIEW" } })).toBe(attempts + 2);
    expect((await page.goto(`/practice/${scenario.id}`))?.status()).toBe(404);
  } finally { await db.$disconnect(); }
});
