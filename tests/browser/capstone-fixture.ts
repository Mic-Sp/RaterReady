import { expect, type Page } from "@playwright/test";
import { PrismaClient, type LearningLevel } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";
import { practiceBank } from "../../prisma/practice-bank";

/** Disposable-local-database fixtures only; there are no application delete/reset endpoints. */
export async function clearCapstones(db: PrismaClient, candidateId: string) {
  // Operational fixtures may be removed; append-only raw grading receipts remain in this disposable database.
  await db.credential.deleteMany({ where: { attempt: { candidateId, mode: "CAPSTONE" } } });
  await db.assessmentAppeal.deleteMany({ where: { attempt: { candidateId, mode: "CAPSTONE" } } });
  await db.aiGradingJob.deleteMany({ where: { response: { attempt: { candidateId, mode: "CAPSTONE" } } } });
  await db.reviewCase.deleteMany({ where: { attempt: { candidateId, mode: "CAPSTONE" } } });
  await db.submissionResponse.deleteMany({ where: { attempt: { candidateId, mode: "CAPSTONE" } } });
  await db.assessmentAttempt.deleteMany({ where: { candidateId, mode: "CAPSTONE" } });
  await db.scenarioExposure.deleteMany({ where: { candidateId, family: { code: { startsWith: "demo-capstone-" } } } });
}

/** Install accepted local practice receipts at the requested levels, or clear them for locked-gate tests. */
export async function setCoverage(db: PrismaClient, candidateId: string, ready: boolean | readonly LearningLevel[]) {
  await db.submissionResponse.deleteMany({ where: { attempt: { candidateId, mode: "PRACTICE", track: "GENERALIST" } } });
  await db.assessmentAttempt.deleteMany({ where: { candidateId, mode: "PRACTICE", track: "GENERALIST" } });
  await db.practiceProgress.deleteMany({ where: { candidateId } });
  const levels = ready === true ? ["FOUNDATIONS", "INTERMEDIATE"] : ready || [];
  for (const fixture of practiceBank.filter(item => levels.includes(item.difficulty))) {
    const scenario = await db.scenario.findFirstOrThrow({ where: { family: { code: fixture.familyCode }, bank: "PRACTICE", version: fixture.version } });
    const now = new Date();
    await db.assessmentAttempt.create({ data: { candidateId, mode: "PRACTICE", track: "GENERALIST", level: scenario.difficulty, status: "SUBMITTED", startedAt: now, submittedAt: now, deterministicScore: 95,
      responses: { create: { scenarioId: scenario.id, position: 1, selectionsJson: fixture.answerKeyJson } } } });
    await db.practiceProgress.create({ data: { candidateId, competency: scenario.competencies[0], level: scenario.difficulty } });
  }
}

/** Exercise the real Credentials UI, never a test-only authentication route. */
export async function signInCapstone(page: Page, account: "demo-marcus" | "demo-elena") {
  await page.goto("/login");
  await page.getByLabel("Email address or account identifier", { exact: true }).fill(account);
  await page.getByLabel("Password", { exact: true }).fill(testPasswords[account]);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL("/dashboard", { timeout: 20000 });
}
