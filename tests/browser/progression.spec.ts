import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "./test";
import { expectSyntheticLayoutInThemes } from "./presentation";
import { testPasswords } from "../../prisma/test-helpers";
import { CLOSED_ALPHA_TERMS_VERSION } from "../../src/lib/registration";
import { learningLevels } from "../../src/lib/learning-content";

/** Submit an owned practice response without requiring a particular score. */
async function submitEvaluation(page: Page, min: number | null, exerciseRevision = false) {
  const form = page.locator(".practice-evaluation-form");
  for (const group of await form.locator("fieldset:has(input[type=radio])").all()) {
    await group.locator("input[type=radio]").first().check();
  }
  const evidence = await page.getByRole("region", { name: "Supplied Verification Evidence" }).locator("li p").first().innerText();
  const justification = page.getByLabel("Written Justification", { exact: true });
  if (exerciseRevision) {
    const weak = "I think this response is better. I prefer it to the other response.";
    await justification.fill(weak);
    await page.getByRole("button", { name: "Submit Practice Evaluation", exact: true }).click();
    await expect(page.getByText("Needs revision", { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "What’s Next" })).toHaveCount(0);
    await expectSyntheticLayoutInThemes(page, page.getByRole("region", { name: "Results & Feedback" }), async () => {
      await expect(page.getByRole("button", { name: "Revise Justification" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Justification Coaching" })).toBeVisible();
    });
    await page.reload();
    await page.getByRole("button", { name: "Revise Justification" }).press("Enter");
    await expect(justification).toBeFocused();
    await expect(justification).toHaveValue(weak);
    await expect(form.locator("input[type=radio]:checked")).toHaveCount(await form.locator("fieldset:has(input[type=radio])").count());
  }
  const reasoning = `I prefer A because it matches this record: ${evidence.replace(/[.!?]+/g, " ")}. B gives a different account of that detail.`;
  await justification.fill(min === 3 ? reasoning + " The other reply misses a required detail." : reasoning);
  await page.getByRole("button", { name: "Submit Practice Evaluation", exact: true }).click();
}

test("Generalist and Technical practice progress in competency order and only Advanced recommends the exam", async ({ page }) => {
  test.setTimeout(240000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  let learnerId: string | undefined;
  try {
    const demo = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    const accountCode = `progression-${randomUUID()}`;
    const learner = await db.user.create({ data: {
      accountCode, name: "Local progression learner", role: "CANDIDATE", email: `${accountCode}@example.invalid`,
      passwordHash: demo.passwordHash, emailVerifiedAt: new Date(), closedAlphaConsentVersion: CLOSED_ALPHA_TERMS_VERSION,
      closedAlphaConsentAcceptedAt: new Date(), candidateProfile: { create: { onboardingCompletedAt: new Date() } },
    } });
    learnerId = learner.id;
    await page.goto("/login");
    await page.getByLabel("Email address or account identifier", { exact: true }).fill(accountCode);
    await page.getByLabel("Password", { exact: true }).fill(testPasswords["demo-marcus"]);
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await expect(page).toHaveURL("/dashboard");

    for (const [index, level] of learningLevels.entries()) {
      await page.goto("/practice");
      await expect(page.getByLabel("Scenario Difficulty")).toHaveValue(level.code);
      await expect(page.getByRole("article")).toHaveCount(6);
      await expect(page.getByRole("region", { name: "Recommended Next" })).toContainText("Your next unpracticed");
      const recommended = await page.getByRole("link", { name: "Open Recommended Scenario" }).getAttribute("href");
      expect(recommended).toMatch(/^\/practice\/[^/]+$/);
      // Earlier reading is seeded in the local test DB. The final lesson exercises the real Server Action.
      const earlier = await db.curriculumLesson.findMany({ where: { level: level.code, competency: { not: "G6" } }, select: { competency: true } });
      await db.moduleProgress.createMany({ data: earlier.map(({ competency }) => ({ candidateId: learner.id, level: level.code, competency })) });
      await page.goto(`/learn/G6?level=${level.code}`);
      await page.getByRole("button", { name: "Complete & continue", exact: true }).press("Enter");
      await expect(page).toHaveURL(recommended!);
      await page.goto("/dashboard");
      const dashboardNext = page.getByRole("region", { name: "What’s Next" });
      const continuePractice = dashboardNext.getByRole("link", { name: "Continue Practice", exact: true });
      await expect(continuePractice).toHaveAttribute("href", recommended!);
      await continuePractice.click();
      const visited = new Set<string>();
      for (let count = 0; count < 6; count++) {
        await expect(page.getByRole("region", { name: "Your Independent Evaluation" })).toBeVisible();
        const scenarioId = new URL(page.url()).pathname.split("/").pop()!;
        expect(visited.has(scenarioId)).toBe(false);
        visited.add(scenarioId);
        const scenario = await db.scenario.findUniqueOrThrow({ where: { id: scenarioId } });
        expect(scenario).toMatchObject({ difficulty: level.code, competencies: [`G${count + 1}`] });
        await submitEvaluation(page, scenario.expectedSentenceMin, index === 0 && count === 0);
        const next = page.getByRole("region", { name: "What’s Next" });
        await expect(next).toBeVisible();
        if (count < 5) {
          await expect(next.getByRole("link", { name: "Check Exam Readiness" })).toHaveCount(0);
          await next.getByRole("link", { name: "Next Practice Scenario", exact: true }).click();
        }
      }
      const lastPractice = page.url();
      const upcoming = learningLevels[index + 1];
      const resultNext = page.getByRole("region", { name: "What’s Next" });
      if (upcoming) {
        await expect(resultNext.getByRole("button", { name: `Continue to ${upcoming.title}` })).toBeVisible();
        if (index === 0) await expectSyntheticLayoutInThemes(page, page.locator('[data-workspace-section="task"] .workspace-card-content'));
        await page.goto("/dashboard");
        await expect(dashboardNext.getByRole("button", { name: `Continue to ${upcoming.title}` })).toBeVisible();
        await expect(dashboardNext.getByRole("link", { name: "Check Exam Readiness" })).toHaveCount(0);
        await page.goto("/practice");
        await expect(page.getByRole("region", { name: "Recommended Next" }).getByRole("button", { name: `Continue to ${upcoming.title}` })).toBeVisible();
        // Access and eligibility at the direct exam route remain independent of guidance.
        await page.goto("/capstone");
        await expect(page.getByRole("heading", { name: "Generalist Qualification Exam", exact: true })).toBeVisible();
        await expect(page.getByText(`${(index + 1) * 6} of 18 scenarios practiced`, { exact: true })).toBeVisible();
        await expect(page.getByRole("heading", { name: index === 0 ? "Complete the Required Practice" : "You're Eligible to Start", exact: true })).toBeVisible();
        await page.goto(lastPractice);
        await resultNext.getByRole("button", { name: `Continue to ${upcoming.title}` }).press("Enter");
        await expect(page).toHaveURL(`/learn?level=${upcoming.code}`);
      } else {
        await expect(resultNext.getByRole("link", { name: "Check Exam Readiness" })).toHaveAttribute("href", "/capstone");
        await page.goto("/dashboard");
        await expect(dashboardNext.getByRole("link", { name: "Check Exam Readiness" })).toHaveAttribute("href", "/capstone");
        await page.goto("/practice");
        await expect(page.getByRole("region", { name: "Recommended Next" }).getByRole("link", { name: "Check Exam Readiness" })).toHaveAttribute("href", "/capstone");
      }
    }
    expect(await db.moduleProgress.count({ where: { candidateId: learner.id } })).toBe(18);
    const generalist = { candidateId: learner.id, mode: "PRACTICE" as const, track: "GENERALIST" as const };
    expect(await db.assessmentAttempt.count({ where: { ...generalist, status: "SUBMITTED" } })).toBe(18);

    expect(await db.assessmentAttempt.count({ where: { ...generalist, status: "NEEDS_REVISION" } })).toBe(1);

    await page.goto("/technical-preview");
    await page.locator(".practice-catalog").getByRole("link", { name: "Open Scenario" }).first().click();
    const technicalNext = page.getByRole("link", { name: "Next Unpracticed Exercise" });
    for (let number = 1; number <= 6; number++) {
      await expect(page.getByRole("region", { name: "Evaluation workspace status" }).locator(".competency-tag")).toHaveText(`Technical Skill ${number} · Untimed`);
      await expect(page.getByRole("region", { name: "Your Independent Evaluation" })).toBeVisible();
      const scenario = await db.scenario.findUniqueOrThrow({ where: { id: new URL(page.url()).pathname.split("/").pop()! } });
      await submitEvaluation(page, scenario.expectedSentenceMin);
      await expect(page.getByRole("heading", { name: "Results & Feedback" })).toBeVisible();
      if (number === 1) {
        await expect(technicalNext).toBeVisible();
        const href = await technicalNext.getAttribute("href");
        await page.reload();
        await expect(technicalNext).toHaveAttribute("href", href!);
      }
      if (number < 6) await technicalNext.press("Enter");
    }
    await expect(technicalNext).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Check Exam Readiness" })).toHaveCount(0);
    expect(await db.assessmentAttempt.count({ where: { ...generalist, track: "TECHNICAL_PREVIEW" } })).toBe(6);
    expect(await db.assessmentAttempt.count({ where: { ...generalist, status: "SUBMITTED" } })).toBe(18);
  } finally {
    if (learnerId) {
      const where = { candidateId: learnerId };
      await db.submissionResponse.deleteMany({ where: { attempt: where } });
      await db.assessmentAttempt.deleteMany({ where });
      await db.practiceDraft.deleteMany({ where });
      await db.practiceProgress.deleteMany({ where });
      await db.scenarioExposure.deleteMany({ where });
      await db.moduleProgress.deleteMany({ where });
      await db.candidateProfile.delete({ where: { userId: learnerId } });
      await db.user.delete({ where: { id: learnerId } });
    }
    await db.$disconnect();
  }
});
