import { PrismaClient } from "@prisma/client";
import { capstoneBlueprint, reviewedBlueprintVersions } from "../../prisma/capstone-fixtures";
import { clearCapstones } from "./capstone-fixture";
import { enterTour, finishTour, tourStep } from "./tour-fixture";
import { expect, test } from "./test";

test.setTimeout(120000);
test.use({ actionTimeout: 15000 });

async function fixture(db: PrismaClient, active: boolean) {
  const { id } = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-elena" } });
  await clearCapstones(db, id);
  await db.candidateProfile.update({ where: { userId: id }, data: { onboardingCompletedAt: new Date(), selectedLevel: "ADVANCED" } });
  const blueprint = await db.capstoneBlueprint.findUniqueOrThrow({
    where: { code_form_version: { code: capstoneBlueprint.code, form: "A", version: reviewedBlueprintVersions.A } },
    include: { slots: { include: { pool: { take: 1 } } } },
  });
  // Keep the elapsed attempt IN_PROGRESS so even a lazy readiness write is observable.
  const expiresAt = new Date(Date.now() + (active ? 1800000 : 3000));
  const startedAt = new Date(expiresAt.getTime() - 3600000);
  const attempt = await db.assessmentAttempt.create({ data: {
    candidateId: id, mode: "CAPSTONE", track: "GENERALIST", level: "FOUNDATIONS", startedAt, expiresAt,
    capstoneBlueprintId: blueprint.id, scoringPolicyId: blueprint.scoringPolicyId,
    independentWorkAcknowledgedAt: startedAt, independentWorkPolicyVersion: blueprint.independentWorkPolicyVersion,
    responses: { create: blueprint.slots.map(slot => ({ scenarioId: slot.pool[0].scenarioId, position: slot.position })) },
  } });
  // Insert responses while the DB permits it, then let the immutable deadline elapse.
  if (!active) await new Promise(resolve => setTimeout(resolve, Math.max(0, expiresAt.getTime() - Date.now() + 100)));
  return { id, attempt };
}

async function snapshot(db: PrismaClient, candidateId: string) {
  return {
    profile: await db.candidateProfile.findUniqueOrThrow({ where: { userId: candidateId }, include: { moduleProgress: true, practiceProgress: true } }),
    attempts: await db.assessmentAttempt.findMany({ where: { candidateId }, orderBy: { id: "asc" }, include: { responses: { orderBy: { id: "asc" } } } }),
    exposures: await db.scenarioExposure.count({ where: { candidateId } }),
    jobs: await db.aiGradingJob.count({ where: { response: { attempt: { candidateId } } } }),
    drafts: await db.practiceDraft.findMany({ where: { candidateId }, orderBy: { scenarioId: "asc" } }),
  };
}

test("tour leaves expired attempts, grading, practice, engagement and browser drafts untouched", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const { id } = await fixture(db, false);
  try {
    const scenario = await db.scenario.findFirstOrThrow({ where: { bank: "PRACTICE" }, include: { rubric: true } });
    const draft = `raterready:draft:${id}:${encodeURIComponent(`${scenario.track}:${scenario.id}:${scenario.version}:${scenario.rubric.version}`)}`;
    const activity: string[] = [];
    page.on("request", request => {
      if (request.method() === "POST" && new URL(request.url()).pathname === "/api/learning-activity") activity.push(request.url());
    });
    await page.goto("/login");
    await page.evaluate(key => {
      localStorage.setItem(key, JSON.stringify({ revision: 1, values: { writtenJustification: "DEMO - SYNTHETIC saved draft" } }));
      localStorage.setItem("raterready_prompt_lab_v1", '["clarity"]');
    }, draft);
    const storage = () => page.evaluate(() => ({ ...localStorage }));
    const original = await storage();
    const before = await snapshot(db, id);
    await enterTour(page, "demo-elena");
    await tourStep(page, 0);
    await page.getByRole("button", { name: "Pause" }).click();
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await finishTour(page);
    expect(activity).toEqual([]);
    expect(await storage()).toEqual(original);
    expect(await snapshot(db, id)).toEqual(before);
  } finally { await clearCapstones(db, id); await db.$disconnect(); }
});

test("active attempts block the shared link and header, including on the timed workspace", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const { id, attempt } = await fixture(db, true);
  try {
    await enterTour(page, "demo-elena");
    await expect(page).toHaveURL("/dashboard?tour=1");
    await expect(page.locator("main [data-tour=dashboard-next]")).toBeVisible();
    await expect(page.locator(".tour-trigger, .tour-card")).toHaveCount(0);
    await page.goto("/capstone/" + attempt.id);
    await expect(page.locator(".capstone-exam")).toBeVisible();
    await expect(page.locator(".tour-trigger, .tour-card")).toHaveCount(0);
  } finally { await page.close(); await clearCapstones(db, id); await db.$disconnect(); }
});

test("diagnostic and practice workspaces exclude tour entry even with no active exam", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const scenario = await db.scenario.findFirstOrThrow({ where: { family: { code: "demo-generalist-g6" }, bank: "PRACTICE", version: 2 } });
    await enterTour(page, "demo-elena");
    await tourStep(page, 0);
    await page.keyboard.press("Escape");
    for (const path of ["/diagnostic", "/practice/" + scenario.id]) {
      const response = await page.goto(path + "?tour=1");
      expect(response?.status()).toBe(200);
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.locator(".tour-trigger, .tour-card")).toHaveCount(0);
    }
  } finally { await db.$disconnect(); }
});
