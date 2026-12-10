import { randomUUID } from "node:crypto";
import { CLOSED_ALPHA_TERMS_VERSION } from "../../src/lib/registration";
import { testPasswords } from "../../prisma/test-helpers";
import { expect, test, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { reviewedBlueprintVersions, capstoneBlueprint } from "../../prisma/capstone-fixtures";
import { clearCapstones, setCoverage, signInCapstone as signIn } from "./capstone-fixture";
import { expectNoFixtureSlugs, expectSyntheticBadges } from "./presentation";

/** Include contrast and landmarks alongside explicit keyboard and form-state assertions. */
async function accessible(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await expectSyntheticBadges(page);
}

test("readiness shows the start checklist and keeps policy and exam details accessible", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  let id: string | undefined;
  try {
    const user = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-elena" } }); id = user.id;
    await clearCapstones(db, id); await setCoverage(db, id, false);
    await db.candidateProfile.update({ where: { userId: id }, data: { onboardingCompletedAt: new Date(), timeMultiplier: 1 } });
    await signIn(page, "demo-elena");
    await page.getByRole("link", { name: "View Exam Readiness", exact: true }).click();
    const examNote = page.getByRole("region", { name: "Before You Start" }).locator(".exam-tools-note");
    for (const label of ["Stay in this browser tab.", "Verify Claims (Live Web Check)", "Preview source", "Research scratchpad"]) {
      await expect(examNote).toContainText(label);
    }
    await expect(page.getByText("60 minutes · 6 scenarios (3 with short written answers) · Pass at 85%.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Complete the Required Practice", exact: true })).toBeVisible();
    await expect(page.getByText("0 of 18 scenarios practiced", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Practice Skill 1" })).toHaveAttribute("href", "/practice?competency=G1&level=FOUNDATIONS");
    await expect(page.getByRole("checkbox", { name: /I have read and will follow the Independent-Work Policy/ })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Start Qualification Exam", exact: true })).toBeDisabled();
    await expect(page.getByRole("heading", { name: "What Happens After You Submit" })).toBeVisible();
    const examDetails = page.locator("summary", { hasText: "Exam Details" });
    await examDetails.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Exam Setup", exact: true })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(/\bForm\s+[AB]\b|unused scenario sets/i);
    await expectNoFixtureSlugs(page);
    await expect(page.getByText("Passing threshold: 85%", { exact: true })).toBeVisible();
    await expect(page.getByText(/Complete one Generalist practice submission after your first attempt is reviewed/)).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    const policy = page.locator("summary", { hasText: "Read the Independent-Work Policy" });
    await policy.click();
    const bullets = page.locator(".exam-policy").getByRole("listitem");
    await expect(bullets).toHaveCount(4);
    for (const rule of [/ChatGPT, Claude, Gemini/, /Traditional search engines/, /Ordinary notes/]) {
      await expect(bullets.filter({ hasText: rule })).toBeVisible();
    }
    await accessible(page);
    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await accessible(page);
    await page.getByRole("link", { name: "Return to Dashboard", exact: true }).click();
    await expect(page).toHaveURL("/dashboard");
  } finally { if (id) await clearCapstones(db, id); await db.$disconnect(); }
});

test("Intermediate diagnostic placement opens the first attempt with six accepted scenarios", async ({ page }) => {
  test.setTimeout(90_000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  let id: string | undefined;
  try {
    const demo = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    const accountCode = `exam-placement-${randomUUID()}`;
    const candidate = await db.user.create({ data: { accountCode, name: "Placement test learner",
      role: "CANDIDATE", passwordHash: demo.passwordHash, email: `${accountCode}@example.invalid`, emailVerifiedAt: new Date(),
      closedAlphaConsentVersion: CLOSED_ALPHA_TERMS_VERSION, closedAlphaConsentAcceptedAt: new Date(),
      candidateProfile: { create: { onboardingCompletedAt: new Date(), selectedLevel: "FOUNDATIONS" } },
    } });
    id = candidate.id;
    await setCoverage(db, id, ["INTERMEDIATE"]);
    await page.goto("/login");
    await page.getByLabel("Email address or account identifier").fill(candidate.email!);
    await page.getByLabel("Password", { exact: true }).fill(testPasswords["demo-marcus"]);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const dashboard = page.getByRole("region", { name: "Generalist Qualification Exam Readiness" });
    await expect(dashboard.getByText("6 of 18 scenarios practiced", { exact: true })).toBeVisible();
    await expect(dashboard).toContainText("6 of 12 required practice completions");
    await page.goto("/diagnostic");
    await page.getByRole("button", { name: "Start Optional Skills Check" }).click();
    for (const [index, choice] of [2, 1, 3, 0].entries()) {
      await page.getByRole("group", { name: new RegExp(`^Question ${index + 1} ·`) }).getByRole("radio").nth(choice).check();
    }
    await page.getByRole("button", { name: "Get advisory feedback" }).click();
    await expect(page.getByRole("region", { name: "Suggested Starting Level" })).toContainText("Intermediate");
    await page.goto("/dashboard");
    await expect(dashboard).toContainText("Diagnostic placement: Intermediate.");
    await expect(dashboard).toContainText("6 of 6 required practice completions");
    await expect(dashboard.getByText("6 of 18 scenarios practiced", { exact: true })).toBeVisible();
    await dashboard.getByRole("link", { name: "View Exam Readiness" }).press("Enter");
    await expect(page.getByRole("heading", { name: "You're Eligible to Start" })).toBeVisible();
    await expect(page.getByText("6 of 18 scenarios practiced", { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await accessible(page);
    }
    const consent = page.getByRole("checkbox", { name: /I have read and will follow/ });
    await consent.press("Space");
    await expect(page.getByRole("button", { name: "Start Qualification Exam" })).toBeEnabled();
  } finally {
    if (id) {
      await clearCapstones(db, id);
      await setCoverage(db, id, false);
      await db.diagnosticSession.deleteMany({ where: { candidateId: id } });
      await db.candidateProfile.delete({ where: { userId: id } });
      await db.user.delete({ where: { id } });
    }
    await db.$disconnect();
  }
});

test("explicit acknowledgment starts one accommodated timer, survives reload/clock tampering and resumes unchanged", async ({ page }) => {
  test.setTimeout(90000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  let id: string | undefined;
  try {
    const user = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } }); id = user.id;
    await clearCapstones(db, id); await setCoverage(db, id, true);
    await db.candidateProfile.update({ where: { userId: id }, data: { onboardingCompletedAt: new Date(), timeMultiplier: 1.5 } });
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, "demo-marcus"); await page.goto("/capstone");
    await expect(page.getByRole("heading", { name: "You're Eligible to Start", exact: true })).toBeVisible();
    await expect(page.getByText("12 of 18 scenarios practiced", { exact: true })).toBeVisible();
    await expect(page.getByText("Your time limit: 90 minutes.", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Browse Generalist Practice" })).toHaveAttribute("href", "/practice");
    const acknowledgment = page.getByRole("checkbox", { name: /I have read and will follow the Independent-Work Policy/ });
    const start = page.getByRole("button", { name: "Start Qualification Exam", exact: true });
    await expect(start).toHaveAccessibleDescription("The timer starts immediately and cannot be paused.");
    await expect(acknowledgment).not.toBeChecked();
    await expect(start).toBeDisabled();
    expect(await db.assessmentAttempt.count({ where: { candidateId: id, mode: "CAPSTONE" } })).toBe(0);
    await acknowledgment.focus();
    await page.keyboard.press("Space");
    await expect(acknowledgment).toBeChecked();
    await expect(start).toBeEnabled(); await accessible(page);
    await page.keyboard.press("Tab");
    await expect(start).toBeFocused();
    await expect(start).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Your Exam Deadline", exact: true })).toBeVisible();
    const attempt = await db.assessmentAttempt.findFirstOrThrow({ where: { candidateId: id, mode: "CAPSTONE" } });
    expect(attempt.expiresAt!.getTime() - attempt.startedAt.getTime()).toBe(5400000);
    const reference = page.getByTestId("capstone-attempt-id");
    await expect(reference).toHaveText(attempt.id);
    await page.clock.setFixedTime(new Date("2099-01-01T00:00:00.000Z"));
    await page.reload(); await expect(reference).toHaveText(attempt.id);
    await page.getByRole("button", { name: "Resume Active Attempt", exact: true }).click();
    await expect(page).toHaveURL(`/capstone/${attempt.id}`);
    await expect(page.getByRole("heading", { name: "Your Generalist Qualification Exam", exact: true })).toBeVisible();
    const resumed = await db.assessmentAttempt.findUniqueOrThrow({ where: { id: attempt.id } });
    expect(resumed.startedAt).toEqual(attempt.startedAt); expect(resumed.expiresAt).toEqual(attempt.expiresAt);
    expect(resumed.independentWorkAcknowledgedAt).toEqual(attempt.startedAt);
    expect(await db.assessmentAttempt.count({ where: { candidateId: id, mode: "CAPSTONE" } })).toBe(1);
    const html = await page.content();
    for (const name of ["answerKeyJson", "allowedAlternativesJson", "expertExplanation"]) expect(html).not.toContain(name);
    await expect(page.getByRole("button", { name: "Submit Qualification Exam", exact: true })).toHaveCount(0);
    await accessible(page); await page.screenshot({ path: test.info().outputPath("capstone-timer.png"), fullPage: true });
  } finally {
    if (id) { await clearCapstones(db, id); await db.candidateProfile.update({ where: { userId: id }, data: { timeMultiplier: 1 } }); }
    await db.$disconnect();
  }
});

test("a near-deadline historical fixture auto-locks through server refresh and displays its cooldown", async ({ page }) => {
  test.setTimeout(60000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  let id: string | undefined;
  try {
    const user = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } }); id = user.id;
    await clearCapstones(db, id);
    await db.candidateProfile.update({ where: { userId: id }, data: { timeMultiplier: 1, onboardingCompletedAt: new Date() } });
    await signIn(page, "demo-marcus");
    const blueprint = await db.capstoneBlueprint.findUniqueOrThrow({ where: { code_form_version: { code: capstoneBlueprint.code, form: "A", version: reviewedBlueprintVersions.A } }, include: { slots: { include: { pool: { take: 1, include: { scenario: { select: { familyId: true } } } } } } } });
    // Construct an elapsed-in-progress historical fixture, never shorten an existing immutable deadline.
    const expiresAt = new Date(Date.now() + 10000);
    const startedAt = new Date(expiresAt.getTime() - 3600000);
    const attempt = await db.assessmentAttempt.create({ data: { candidateId: id, mode: "CAPSTONE", track: "GENERALIST", level: "FOUNDATIONS", startedAt, expiresAt,
      capstoneBlueprintId: blueprint.id, scoringPolicyId: blueprint.scoringPolicyId, independentWorkAcknowledgedAt: startedAt, independentWorkPolicyVersion: blueprint.independentWorkPolicyVersion } });
    await db.submissionResponse.createMany({ data: blueprint.slots.map((slot) => ({ attemptId: attempt.id, scenarioId: slot.pool[0].scenarioId, position: slot.position })) });
    await db.scenarioExposure.createMany({ data: blueprint.slots.map((slot) => ({ candidateId: id!, familyId: slot.pool[0].scenario.familyId })) });
    await page.goto("/capstone");
    await expect(page.getByRole("heading", { name: "Your Exam Deadline", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your Next Attempt Opens Soon", exact: true })).toBeVisible({ timeout: 30000 });
    await expect(page.getByText(/Your previous timer ended at/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Resume Active Attempt", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Start Qualification Exam", exact: true })).toBeDisabled();
    expect(await db.assessmentAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).toMatchObject({ status: "EXPIRED", passed: null, finalScore: null });
    await page.reload(); await expect(page.getByRole("heading", { name: "Your Next Attempt Opens Soon", exact: true })).toBeVisible();
    await accessible(page);
  } finally { if (id) await clearCapstones(db, id); await db.$disconnect(); }
});
