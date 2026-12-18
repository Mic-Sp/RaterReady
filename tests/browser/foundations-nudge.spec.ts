import { randomUUID } from "node:crypto";
import { PrismaClient, type Track } from "@prisma/client";
import type { Locator } from "@playwright/test";
import { testPasswords } from "../../prisma/test-helpers";
import { CLOSED_ALPHA_TERMS_VERSION } from "../../src/lib/registration";
import { signInCapstone } from "./capstone-fixture";
import { expect, test as base, type Page } from "./test";

const test = base.extend<{ learner: { id: string; db: PrismaClient } }>({
  learner: async ({ page }, runTest) => {
    const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
    const accountCode = `foundations-nudge-${randomUUID()}`;
    const demo = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    const learner = await db.user.create({ data: {
      accountCode, name: "Local practice learner", role: "CANDIDATE", email: `${accountCode}@example.invalid`,
      passwordHash: demo.passwordHash, emailVerifiedAt: new Date(), closedAlphaConsentVersion: CLOSED_ALPHA_TERMS_VERSION,
      closedAlphaConsentAcceptedAt: new Date(), candidateProfile: { create: {} },
    } });
    try {
      await page.goto("/login");
      await page.getByLabel("Email address or account identifier").fill(accountCode);
      await page.getByLabel("Password", { exact: true }).fill(testPasswords["demo-marcus"]);
      await page.getByRole("button", { name: "Sign In", exact: true }).click();
      await expect(page).toHaveURL("/onboarding");
      await runTest({ id: learner.id, db });
    } finally {
      const where = { candidateId: learner.id };
      await db.submissionResponse.deleteMany({ where: { attempt: where } });
      await db.assessmentAttempt.deleteMany({ where });
      await db.practiceDraft.deleteMany({ where });
      await db.practiceProgress.deleteMany({ where });
      await db.scenarioExposure.deleteMany({ where });
      await db.diagnosticSession.deleteMany({ where });
      await db.candidateProfile.delete({ where: { userId: learner.id } });
      await db.user.delete({ where: { id: learner.id } });
      await db.$disconnect();
    }
  },
});

/** Use the published Intermediate scenario for each distinct family. */
async function intermediatePaths(db: PrismaClient, track: Track) {
  const scenarios = await db.scenario.findMany({
    where: { track, difficulty: "INTERMEDIATE", bank: "PRACTICE", status: "PUBLISHED" },
    distinct: ["familyId"], orderBy: { version: "desc" }, select: { id: true },
  });
  const root = track === "GENERALIST" ? "/practice" : "/technical-preview";
  return scenarios.map(({ id }) => `${root}/${id}`);
}

/** Submit complete practice controls, using either grounded reasoning or a rationale needing revision. */
async function submitPractice(page: Page, revise: boolean) {
  const form = page.locator(".practice-evaluation-form");
  const groups = form.locator("fieldset:has(input[type=radio])");
  await expect(groups.first()).toBeVisible();
  for (const group of await groups.all()) await group.locator("input[type=radio]").first().check();
  const evidence = await page.getByRole("region", { name: "Supplied Verification Evidence" }).locator("li p").first().innerText();
  await page.getByLabel("Written Justification", { exact: true }).fill(revise
    ? "I think this response is better. I prefer it to the other response."
    : `I prefer A because it matches this record: ${evidence.replace(/[.!?]+/g, " ")}. B gives a different account of that detail.`);
  await page.getByRole("button", { name: "Submit Practice Evaluation", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Results & Feedback" })).toBeVisible();
  if (revise) await expect(page.getByText("Needs revision", { exact: true })).toBeVisible();
  else await expect(page.getByRole("button", { name: "Revise Justification" })).toHaveCount(0);
}

/** Verify viewport anchoring and clear click targets in the header and feedback corner. */
async function expectPopupPosition(nudge: Locator) {
  await expect(nudge).toHaveCSS("position", "fixed");
  await expect.poll(() => nudge.evaluate(panel => {
    const root = document.documentElement;
    const { top, left, width, bottom } = panel.getBoundingClientRect();
    const header = document.querySelector(".site-header")!.getBoundingClientRect();
    const feedback = document.querySelector(".feedback-corner button")!.getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(root).fontSize);
    // Chromium includes the reserved scrollbar gutter in clientWidth on this page.
    const layout = root.getBoundingClientRect();
    return {
      belowHeader: Math.abs(top - Math.max(0, header.bottom) - rem) <= 2,
      centered: Math.abs(left + width / 2 - (layout.left + layout.width / 2)) <= 1,
      feedbackClear: top >= root.clientHeight || bottom < feedback.top,
    };
  })).toEqual({ belowHeader: true, centered: true, feedbackClear: true });
}

test("the seeded demo sees the nudge immediately after a second failed submission with partial placement metadata", async ({ page }) => {
  test.setTimeout(90000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const candidate = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
  const where = { userId: candidate.id };
  const profile = await db.candidateProfile.findUniqueOrThrow({ where, select: {
    selectedLevel: true, onboardingCompletedAt: true, startedIntermediateFromDiagnostic: true,
  } });
  const [path] = await intermediatePaths(db, "GENERALIST");
  const scenarioId = path.split("/").at(-1)!;
  const history = { candidateId: candidate.id, mode: "PRACTICE" as const, level: "INTERMEDIATE" as const,
    responses: { some: { scenarioId } } };
  const newReceipts = { ...history, startedAt: { gte: new Date() } };
  try {
    await db.candidateProfile.update({ where, data: {
      selectedLevel: "FOUNDATIONS", onboardingCompletedAt: new Date(), startedIntermediateFromDiagnostic: null,
    } });
    await db.practiceDraft.deleteMany({ where: { candidateId: candidate.id, scenarioId } });
    await signInCapstone(page, "demo-marcus");
    await expect(page.getByRole("banner")).toContainText("DEMO - SYNTHETIC");
    await page.goto(path);
    for (let revision = 1; revision <= 2; revision++) {
      await page.getByRole("button", { name: "Save Draft", exact: true }).click();
      await expect(page.locator(".practice-status")).toContainText(`revision ${revision}`);
    }
    const nudge = page.getByRole("complementary", { name: "Foundations recommendation" });
    await submitPractice(page, true);
    await expect(nudge).toHaveCount(0);
    await page.getByRole("button", { name: "Revise Justification" }).click();
    await submitPractice(page, true);
    await expect(nudge).toBeVisible();
    await expect(nudge).toContainText("Stepping back to review the Foundations track");
    await expect(nudge).toHaveCSS("animation-name", "foundations-nudge-enter");
    await expectPopupPosition(nudge);
    const results = page.getByRole("heading", { name: "Results & Feedback" });
    await expect(results).toBeFocused();
    const scroll = await page.evaluate(() => window.scrollY);
    await page.keyboard.press("Tab");
    await expect(nudge.getByRole("link", { name: "Review Foundations" })).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expectPopupPosition(nudge);

    await page.getByRole("button", { name: "Feedback", exact: true }).click();
    const feedbackDialog = page.getByRole("dialog", { name: "Send Feedback" });
    await expect(feedbackDialog).toBeVisible();
    await feedbackDialog.getByRole("button", { name: "Close" }).click();
    await page.clock.install();
    await page.clock.fastForward(12000);
    await expect(nudge).toBeVisible();

    await page.setViewportSize({ width: 390, height: 840 });
    await expectPopupPosition(nudge);
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    for (const label of ["Dashboard", "Learn", "Practice", "Exam", "Opportunities"]) {
      await nav.getByRole("link", { name: label, exact: true }).click({ trial: true });
    }
    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
    await expect(nudge).toHaveCSS("animation-name", "none");
    await expectPopupPosition(nudge);
    await page.evaluate(() => {
      const header = document.querySelector(".site-header")!;
      window.scrollBy(0, Math.max(0, header.getBoundingClientRect().bottom - 150));
    });
    await expectPopupPosition(nudge);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    const receipts = await db.assessmentAttempt.findMany({ where: newReceipts, select: { practiceFailureCount: true } });
    expect(receipts).toEqual([{ practiceFailureCount: 1 }, { practiceFailureCount: 1 }]);

    await page.getByRole("button", { name: "Start New Attempt" }).click();
    await expect(page.getByRole("region", { name: "Your Independent Evaluation" })).toBeVisible();
    await expectPopupPosition(nudge);
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Learn", exact: true }).click();
    await expect(page).toHaveURL("/learn");
    await expect(nudge).toBeVisible();
    await expect(nudge).toHaveCSS("position", "static");
    await page.goto(path);
    await submitPractice(page, true);
    await expectPopupPosition(nudge);
    await nudge.getByRole("button", { name: "Dismiss" }).press("Enter");
    await expect(nudge).toHaveCount(0);
    await expect(results).toBeFocused();
    await page.reload();
    await expect(nudge).toHaveCount(0);
    await page.goto("/learn");
    await expect(nudge).toHaveCount(0);
  } finally {
    await db.practiceDraft.deleteMany({ where: { candidateId: candidate.id, scenarioId } });
    const attempts = await db.assessmentAttempt.findMany({ where: newReceipts, select: { id: true } });
    const ids = attempts.map(({ id }) => id);
    await db.submissionResponse.deleteMany({ where: { attemptId: { in: ids } } });
    await db.assessmentAttempt.deleteMany({ where: { id: { in: ids } } });
    await db.candidateProfile.update({ where, data: profile });
    await db.$disconnect();
  }
});

test("recommends Foundations after two revisions on one Intermediate exercise and remembers dismissal", async ({ page, learner }) => {
  test.setTimeout(90000);
  await page.getByRole("button", { name: "Start Optional Skills Check" }).click();
  for (const [index, option] of [2, 1, 3, 0].entries()) {
    await page.getByRole("group", { name: new RegExp(`^Question ${index + 1} ·`) }).getByRole("radio").nth(option).check();
  }
  await page.getByRole("button", { name: "Get advisory feedback" }).click();
  await page.getByRole("link", { name: "Choose your starting level" }).click();
  await page.getByRole("button", { name: "Choose Intermediate Practice", exact: true }).click();
  await expect(page).toHaveURL("/dashboard?notice=level-saved");
  await expect(page.getByRole("combobox", { name: "Learning Level", exact: true })).toHaveValue("INTERMEDIATE");
  expect(await learner.db.candidateProfile.findUnique({ where: { userId: learner.id } }))
    .toMatchObject({ startedIntermediateFromDiagnostic: true });

  const [path] = await intermediatePaths(learner.db, "GENERALIST");
  const nudge = page.getByRole("complementary", { name: "Foundations recommendation" });
  await page.goto(path);
  await submitPractice(page, false);
  await expect(nudge).toHaveCount(0);
  await page.getByRole("button", { name: "Start New Attempt" }).click();
  await submitPractice(page, true);
  await expect(nudge).toHaveCount(0);
  await page.getByRole("button", { name: "Revise Justification" }).click();
  await submitPractice(page, true);
  await expect(nudge).toContainText("Because you skipped ahead via the Optional Skills Check");
  await page.reload();
  await expect(nudge).toBeVisible();

  await nudge.getByRole("link", { name: "Review Foundations" }).click();
  await expect(page).toHaveURL("/learn?level=FOUNDATIONS");
  await expect(page.getByRole("heading", { level: 1, name: "Foundations Lessons" })).toBeVisible();
  await expect(nudge).toHaveCount(0);
  await page.goto("/learn/G1?level=INTERMEDIATE");
  await expect(nudge).toBeVisible();
  await nudge.getByRole("button", { name: "Dismiss" }).press("Enter");
  await expect(nudge).toHaveCount(0);
  expect(await page.evaluate(id => localStorage.getItem(`raterready:dismissed-foundations-nudge:${id}`), learner.id)).toBe("true");
  await page.reload();
  await expect(nudge).toHaveCount(0);
  await page.goto(path);
  await expect(nudge).toHaveCount(0);
  expect(await learner.db.candidateProfile.findUnique({ where: { userId: learner.id } })).toMatchObject({ selectedLevel: "INTERMEDIATE" });
});

test("counts three revisions across Generalist and Technical exercises for a learner who started in Foundations", async ({ page, learner }) => {
  test.setTimeout(90000);
  await page.getByRole("button", { name: "Choose Foundations", exact: true }).click();
  await expect(page).toHaveURL("/dashboard?notice=level-saved");
  await page.getByRole("combobox", { name: "Learning Level", exact: true }).selectOption("INTERMEDIATE");
  await page.getByRole("button", { name: "Save Learning Level" }).click();
  await expect.poll(() => learner.db.candidateProfile.findUnique({ where: { userId: learner.id } }))
    .toMatchObject({ selectedLevel: "INTERMEDIATE", startedIntermediateFromDiagnostic: false });
  const [generalist] = await intermediatePaths(learner.db, "GENERALIST");
  const [technicalFirst, technicalSecond] = await intermediatePaths(learner.db, "TECHNICAL_PREVIEW");
  const nudge = page.getByRole("complementary", { name: "Foundations recommendation" });
  for (const path of [generalist, technicalFirst]) {
    await page.goto(path);
    await submitPractice(page, true);
    await expect(nudge).toHaveCount(0);
  }
  await page.goto(technicalSecond);
  await submitPractice(page, true);
  await expect(nudge).toContainText("Stepping back to review the Foundations track");
  await page.goto("/learn?level=INTERMEDIATE");
  await expect(nudge).toBeVisible();
});
