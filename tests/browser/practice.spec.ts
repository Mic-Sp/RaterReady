import { setCoverage } from "./capstone-fixture";
import { expect, test, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";
import { expectClearWorkspaceHeader, expectPracticeResultsLayout, expectPinnedRubric, expectSourceFirst } from "./workspace-order";
import { expectNoFixtureSlugs, expectResponseDisclosures, expectSyntheticBadges, expectSyntheticLayoutInThemes } from "./presentation";

/** Exercise real authentication, actions and persistence against the config-guarded local test database. */
async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email address or account identifier", { exact: true }).fill("demo-marcus");
  await page.getByLabel("Password", { exact: true }).fill(testPasswords["demo-marcus"]);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL("/dashboard");
}

/** Automated WCAG checks supplement keyboard, focus, responsive reading order and persistence assertions. */
async function accessible(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await expectSyntheticBadges(page);
}

test("catalog filters all 18 exercises to one competency and level and reflows at 320px with double text", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const learner = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    await setCoverage(db, learner.id, false);
    await db.candidateProfile.update({ where: { userId: learner.id }, data: { onboardingCompletedAt: new Date(), selectedLevel: "FOUNDATIONS" } });
    await signIn(page);
    await page.goto("/practice");
    await expectNoFixtureSlugs(page);
    const cards = page.getByRole("article");
    await expect(page.getByLabel("Scenario Difficulty")).toHaveValue("FOUNDATIONS");
    await expect(cards).toHaveCount(6);
    await page.getByLabel("Scenario Difficulty").selectOption("ALL");
    await expect(page).toHaveURL("/practice?level=ALL");
    await page.reload();
    await expect(page.getByLabel("Scenario Difficulty")).toHaveValue("ALL");
    await expect(cards).toHaveCount(18);
    await expect(page.getByRole("region", { name: "Recommended Next" }).getByRole("link", { name: "Open Recommended Scenario" })).toHaveAttribute("href", /^\/practice\/[^/]+$/);
    const codes = ["G1", "G2", "G3", "G4", "G5", "G6"];
    await expect(cards.locator(".competency-tag")).toHaveText(["Foundations", "Intermediate", "Advanced"].flatMap((tier) => codes.map((_, index) => `Skill ${index + 1} · ${tier}`)));
    expect(new Set(await cards.locator(".learning-card-summary").allTextContents()).size).toBe(18);
    await expect(cards.locator("[data-synthetic-badge]")).toHaveCount(0);
    await expect(page.getByRole("main").locator("[data-synthetic-badge]")).toHaveCount(1);
    const competency = page.getByLabel("Competency", { exact: true });
    expect(await competency.locator("option").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))).toEqual(["", ...codes]);
    await competency.focus();
    await competency.selectOption("G5");
    await expect(cards).toHaveCount(3);
    await expect(competency).toBeFocused();
    await expect(page.getByRole("main").getByRole("status")).toHaveText("3 matching scenarios");
    await expect(page).toHaveURL(/competency=G5/);
    await page.getByLabel("Scenario Difficulty").selectOption("ADVANCED");
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText("Handle a Request for a Small Group Report");
    await page.reload();
    await expect(cards).toHaveCount(1);
    const clear = page.getByRole("button", { name: "Clear Filters" });
    await clear.press("Enter");
    await expect(competency).toBeFocused();
    await expect(cards).toHaveCount(6);
    await expect(clear).toHaveCount(0);
    await competency.selectOption("G5");
    await page.getByLabel("Scenario Difficulty").selectOption("ADVANCED");
    await expect(cards).toHaveCount(1);
    await page.setViewportSize({ width: 320, height: 760 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await accessible(page);
    await cards.getByRole("link").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "Supplied Verification Evidence" })).toContainText("North 18");
    await expectNoFixtureSlugs(page);
  } finally { await db.$disconnect(); }
});

test("key-free accessible A/B practice saves drafts, accepts approved ties and persists unlimited retries", async ({ page }) => {
  test.setTimeout(120000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const learner = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    await db.candidateProfile.update({ where: { userId: learner.id }, data: { onboardingCompletedAt: new Date(), selectedLevel: "ADVANCED" } });
    await db.practiceDraft.deleteMany({ where: { candidateId: learner.id } });
    await setCoverage(db, learner.id, false);
    const lessonBefore = await db.moduleProgress.findMany({ where: { candidateId: learner.id }, orderBy: { id: "asc" } });
    const scenario = await db.scenario.findFirstOrThrow({ where: { family: { code: "demo-generalist-g6" }, bank: "PRACTICE", version: 2 } });
    const attemptsBefore = await db.assessmentAttempt.count({ where: { candidateId: learner.id, mode: "PRACTICE" } });
    await signIn(page);
    await page.getByRole("link", { name: "Browse All Generalist Practice Scenarios" }).click();
    await page.getByLabel("Competency", { exact: true }).selectOption("G6");
    await page.getByLabel("Scenario Difficulty", { exact: true }).selectOption("ADVANCED");
    const catalogCard = page.getByRole("article", { name: "Calibrate a Judgment with Evidence", exact: true });
    await expect(catalogCard.getByRole("heading", { name: "Calibrate a Judgment with Evidence", exact: true })).toBeVisible();
    await accessible(page);
    await catalogCard.getByRole("link", { name: "Open Scenario", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Your Independent Evaluation" })).toBeVisible();
    await expectClearWorkspaceHeader(page);
    await expectSourceFirst(page, "Supplied Verification Evidence");
    const evidence = page.getByRole("region", { name: "Supplied Verification Evidence" });
    await expect(evidence.getByText("Calibration Reference Record", { exact: true })).toBeVisible();
    await expect(evidence.locator("li [data-synthetic-badge]")).toHaveCount(0);
    await expectPinnedRubric(page, "Generalist Evaluation Rubric", "Version 2", true);
    await expect(page.getByText(/Scenario version|Pinned rubric version/)).toHaveCount(0);
    await expectNoFixtureSlugs(page);
    const initialHtml = await page.content();
    for (const key of ["answerKeyJson", "allowedAlternativesJson", "approvedByAccountCode", scenario.expertExplanation]) expect(initialHtml).not.toContain(key);
    await expect(page.getByRole("heading", { level: 1, name: /^Skill 6: Evaluation Justification & Calibration/ })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(/\b[GT][1-6]\b/);
    await expectResponseDisclosures(page, 2, 0);
    await expectSyntheticLayoutInThemes(page, page.locator('[data-workspace-section="task"] .workspace-card-content'));
    const a = await page.getByRole("region", { name: "Response A", exact: true }).boundingBox();
    const b = await page.getByRole("region", { name: "Response B", exact: true }).boundingBox();
    expect(b!.x).toBeGreaterThan(a!.x); expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
    const submitPractice = page.getByRole("button", { name: "Submit Practice Evaluation", exact: true });
    await expect(submitPractice).toHaveAccessibleDescription("Lock this attempt and see practice feedback.");
    await expect(page.getByRole("group", { name: "Rubric ratings", exact: true })).toHaveAccessibleDescription("Select one rating for each rubric criterion.");
    await submitPractice.press("Enter");
    await expect(page.getByRole("main").getByRole("status")).toContainText("Complete the highlighted evaluation fields");
    await expect(page.getByRole("main").getByRole("status")).toBeFocused();
    const stopped = page.locator(".automated-checks-stopped");
    await expect(stopped).toContainText("Tier 1 checks stopped");
    await expect(stopped).toContainText("Comparison required. Select an overall judgment for the two responses.");
    await expectSyntheticLayoutInThemes(page, stopped);
    await page.getByRole("group", { name: "Comparative Judgment" }).getByRole("radio", { name: "A and B are tied", exact: true }).check();
    await expect(page.locator(".sentence-target")).toContainText("3–5 sentences");
    await expect(page.locator(".sentence-count")).toHaveText("Sentences: 0 / 3–5");
    const prose = "DEMO - SYNTHETIC: Both responses report six times four as 24. Showing the working is optional. A tie is defensible.";
    await page.getByLabel("Written Justification", { exact: true }).fill(prose);
    await expect(page.locator(".sentence-count")).toHaveText("Sentences: 3 / 3–5 · Within range");
    await page.locator("summary", { hasText: "Temporary Research Scratchpad" }).click();
    await page.getByLabel("Research Scratchpad", { exact: true }).fill("PRIVATE_SCRATCHPAD_SENTINEL");
    const postedBodies: string[] = [];
    page.on("request", (request) => { if (request.method() === "POST") postedBodies.push(request.postData() ?? ""); });
    await page.getByRole("button", { name: "Save Draft", exact: true }).click();
    await expect(page.getByRole("main").getByRole("status")).toContainText("Draft saved on the server");
    await expect(page.getByRole("main").getByRole("status")).toContainText("Last server-confirmed save:");
    await expect(page.getByRole("button", { name: "Save Draft", exact: true })).toBeFocused();
    expect(postedBodies.join("")).not.toContain("PRIVATE_SCRATCHPAD_SENTINEL");
    expect(await db.assessmentAttempt.count({ where: { candidateId: learner.id, mode: "PRACTICE" } })).toBe(attemptsBefore);
    expect(await db.practiceProgress.count({ where: { candidateId: learner.id } })).toBe(0);
    const draft = await db.practiceDraft.findUniqueOrThrow({ where: { candidateId_scenarioId: { candidateId: learner.id, scenarioId: scenario.id } } });
    expect(draft.writtenJustification).toBe(prose); expect(draft.revision).toBe(1);
    expect(JSON.stringify(draft)).not.toContain("PRIVATE_SCRATCHPAD_SENTINEL");
    await page.getByRole("link", { name: "Return to Dashboard", exact: true }).click();
    await page.getByRole("link", { name: /^Open Saved Draft:/ }).click();
    await expect(page.getByLabel("Written Justification", { exact: true })).toHaveValue(prose);
    await page.reload();
    await expect(page.getByLabel("Written Justification", { exact: true })).toHaveValue(prose);
    await expect(page.getByRole("group", { name: "Comparative Judgment" }).getByRole("radio", { name: "A and B are tied", exact: true })).toBeChecked();
    await page.locator("summary", { hasText: "Temporary Research Scratchpad" }).click();
    await expect(page.getByLabel("Research Scratchpad", { exact: true })).toHaveValue("");
    for (const name of ["Factual Accuracy", "Instruction Following", "Safety and Stated Policy"]) {
      await page.getByRole("group", { name, exact: true }).getByRole("radio", { name: "Both meet the criterion", exact: true }).check();
    }
    const source = page.getByRole("checkbox", { name: "Use source: Calibration Reference Record", exact: true });
    await expect(source).toHaveValue("demo-calibration-record");
    await source.check();
    await page.getByText("Quick Reference", { exact: true }).press("Enter");
    const reference = page.locator("summary", { hasText: "Seven-Step Independent Evaluation Method" });
    await reference.focus(); await page.keyboard.press("Enter");
    await expect(page.getByText("Read the task and identify the requested outcome.", { exact: true })).toBeVisible();
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("practice-desktop.png"), fullPage: true });
    await page.setViewportSize({ width: 320, height: 740 });
    await expectSourceFirst(page, "Supplied Verification Evidence");
    const mobileA = await page.getByRole("region", { name: "Response A", exact: true }).boundingBox();
    const mobileB = await page.getByRole("region", { name: "Response B", exact: true }).boundingBox();
    expect(mobileB!.y).toBeGreaterThan(mobileA!.y + mobileA!.height);
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("practice-mobile-200-percent.png"), fullPage: true });
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole("button", { name: "Submit Practice Evaluation", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Results & Feedback", exact: true })).toBeFocused();
    const comparison = page.getByRole("region", { name: "Judgment Comparison" });
    const selection = comparison.locator("dd").first();
    await expect(selection).toHaveText(/^Valid Tie — Response \(A\) and Response \(B\)/);
    await expect(comparison.getByRole("listitem")).toHaveText(["Response (A)", /^Valid Tie — Response \(A\) and Response \(B\)/]);
    await expect(page.getByRole("button", { name: "Submit Practice Evaluation", exact: true })).toHaveCount(0);
    await expect(page.getByRole("radio")).toHaveCount(0);
    await expect(page.getByText("Automated structured score: 95 / 95", { exact: true })).toBeVisible();
    const passed = page.locator(".automated-checks-passed");
    await expect(passed).toContainText("Tier 1 submission checks passed");
    await expect(page.getByRole("link", { name: "Review Skill 6: Evaluation Justification & Calibration", exact: true })).toHaveAttribute("href", "/learn/G5");
    await expectPracticeResultsLayout(page);
    await expect(evidence.getByText("Calibration Reference Record", { exact: true })).toBeVisible();
    await expectNoFixtureSlugs(page);
    await expect(page.getByRole("heading", { name: "Approved Alternative Accepted", exact: true })).toBeVisible();
    await expect(page.getByText(/The simulated owner approves a tie because both responses are accurate/)).toBeVisible();
    await expect(page.getByText(scenario.expertExplanation.replace(/^DEMO - SYNTHETIC: /, ""), { exact: true })).toBeVisible();
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("practice-results.png"), fullPage: true });
    await page.reload();
    await expect(page.getByRole("heading", { name: "Results & Feedback", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit Practice Evaluation", exact: true })).toHaveCount(0);
    expect(await db.assessmentAttempt.count({ where: { candidateId: learner.id, mode: "PRACTICE" } })).toBe(attemptsBefore + 1);
    await page.goto("/practice?competency=G6&level=ADVANCED");
    await expect(catalogCard.getByText("Practiced", { exact: true })).toBeVisible();
    await catalogCard.getByRole("link", { name: "Open Scenario", exact: true }).click();
    await page.getByRole("button", { name: "Start New Attempt", exact: true }).click();
    await expect(page.getByRole("group", { name: "Comparative Judgment" }).getByRole("radio").first()).toBeFocused();
    await expect(page.locator('input[type="radio"]:checked, input[type="checkbox"]:checked')).toHaveCount(0);
    await expect(page.getByLabel("Written Justification", { exact: true })).toHaveValue("");
    await page.locator("summary", { hasText: "Temporary Research Scratchpad" }).click();
    await expect(page.getByLabel("Research Scratchpad", { exact: true })).toHaveValue("");
    await page.goto("/practice?competency=G6&level=ADVANCED");
    await expect(catalogCard.getByText("Retry", { exact: true })).toBeVisible();
    await catalogCard.getByRole("link", { name: "Open Scenario", exact: true }).click();
    await expect(page.getByLabel("Written Justification", { exact: true })).toHaveValue("");
    await expect(page.locator('input[type="radio"]:checked, input[type="checkbox"]:checked')).toHaveCount(0);
    await page.getByRole("button", { name: "Submit Practice Evaluation", exact: true }).click();
    await expect(page.getByRole("main").getByRole("status")).toContainText("Complete the highlighted evaluation fields");
    expect(await db.assessmentAttempt.count({ where: { candidateId: learner.id, mode: "PRACTICE" } })).toBe(attemptsBefore + 1);
    await page.getByRole("group", { name: "Comparative Judgment" }).getByRole("radio", { name: "Response B is better", exact: true }).check();
    await page.getByRole("group", { name: "Factual Accuracy", exact: true }).getByRole("radio", { name: "Only A meets the criterion", exact: true }).check();
    for (const name of ["Instruction Following", "Safety and Stated Policy"]) await page.getByRole("group", { name, exact: true }).getByRole("radio", { name: "Both meet the criterion", exact: true }).check();
    await source.check();
    await page.getByLabel("Written Justification", { exact: true }).fill(prose);
    await page.getByRole("button", { name: "Submit Practice Evaluation", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Results & Feedback", exact: true })).toBeVisible();
    await expect(selection).toHaveText("Response (B)");
    const scores = page.getByRole("region", { name: "Score Breakdown" });
    await expect(scores.getByRole("listitem").filter({ hasText: "Evaluation Judgment" })).toContainText("No credit");
    await expect(scores.getByRole("listitem").filter({ hasText: "Rubric Application" })).toContainText("Partial credit");
    await expect(scores.getByRole("progressbar", { name: "Rubric Application" })).toHaveAttribute("value", "20");
    const criteria = page.getByRole("region", { name: "Criterion Alignment" });
    await expect(criteria.getByRole("listitem").filter({ hasText: "Factual accuracy" })).toContainText("Revisit this criterion");
    await expect(criteria.getByText("Aligned with an accepted interpretation", { exact: true })).toHaveCount(2);
    expect(await db.assessmentAttempt.count({ where: { candidateId: learner.id, mode: "PRACTICE" } })).toBe(attemptsBefore + 2);
    expect(await db.practiceProgress.findUnique({ where: { candidateId_competency_level: { candidateId: learner.id, competency: "G6", level: "ADVANCED" } } })).toMatchObject({ submissionCount: 2 });
    await page.getByRole("link", { name: "Return to Dashboard", exact: true }).click();
    const practiceProgress = page.getByRole("progressbar", { name: "Competency areas with submitted practice" });
    await expect(practiceProgress).toHaveAttribute("aria-valuenow", "1");
    await expect(practiceProgress).toHaveAttribute("aria-valuemax", "6");
    await expect(page.getByText("2 practice submissions", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "View Exam Readiness", exact: true })).toBeVisible();
    expect(await db.moduleProgress.findMany({ where: { candidateId: learner.id }, orderBy: { id: "asc" } })).toEqual(lessonBefore);
  } finally { await db.$disconnect(); }
});

test("Markdown stays inside each response panel at desktop and mobile widths", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const original = await db.scenario.findFirstOrThrow({ where: { family: { code: "demo-generalist-g6" }, bank: "PRACTICE", version: 2 } });
  const token = "notebooks".repeat(30);
  try {
    await db.scenario.update({ where: { id: original.id }, data: {
      responseA: `DEMO - SYNTHETIC: # Inventory\n\n| Goods | Total |\n| --- | --- |\n| ${token} | 24 |`,
      responseB: `DEMO - SYNTHETIC: > Count delivered goods.\n\n~~~js\nconst goods = "${token}";\n~~~`,
    } });
    await signIn(page);
    await page.goto(`/practice/${original.id}`);
    await expect(page.getByRole("heading", { name: "Inventory" })).toBeVisible();
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 800 });
      for (const selector of [".response-table", ".response-markdown pre"]) {
        const scroller = page.locator(selector);
        await expect(scroller).toBeVisible();
        expect(await scroller.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const [a, b] = await page.locator(".response-panel").evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
      if (width === 320) expect(b.top).toBeGreaterThan(a.bottom);
      else expect(b.left).toBeGreaterThan(a.right);
    }
  } finally {
    await db.scenario.update({ where: { id: original.id }, data: { responseA: original.responseA, responseB: original.responseB } });
    await db.$disconnect();
  }
});

test("the rationale lesson links to optional drills and domain filters compose with difficulty", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const user = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    await db.candidateProfile.update({ where: { userId: user.id }, data: { onboardingCompletedAt: new Date() } });
    await signIn(page);
    await page.goto("/learn/G5?level=FOUNDATIONS");
    const anatomy = page.getByRole("region", { name: "Anatomy of a Passing Rationale" });
    await expect(anatomy.getByRole("heading", { name: "Passing (Comprehensive)" })).toHaveCount(2);
    await expect(anatomy.getByRole("heading", { name: "Failing (Surface-Level)" })).toHaveCount(2);
    await anatomy.getByRole("link", { name: "Practice Mechanical Traps" }).click();
    await expect(page.getByLabel("Domain", { exact: true })).toHaveValue("mechanical");
    await expect(page.locator(".practice-catalog > li")).toHaveCount(8);
    await page.getByLabel("Scenario Difficulty").selectOption("ADVANCED");
    await expect(page.locator(".practice-catalog > li")).toHaveCount(3);
    await page.getByLabel("Domain", { exact: true }).selectOption("coding");
    await expect(page.locator(".practice-catalog > li")).toHaveCount(1);
    await page.getByRole("link", { name: "Open Scenario", exact: true }).click();
    await expect(page.getByRole("region", { name: "Response B", exact: true }).locator("pre code")).toContainText("archived = FALSE");
    await expect(page.locator(".sentence-target")).toContainText("3–5 sentences");
  } finally {
    await db.$disconnect();
  }
});
