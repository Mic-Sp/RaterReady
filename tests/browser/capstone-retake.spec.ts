import { PrismaClient } from "@prisma/client";
import { reviewedBlueprintVersions, capstoneBlueprint } from "../../prisma/capstone-fixtures";
import { testPasswords } from "../../prisma/test-helpers";
import { clearCapstones, setCoverage, signInCapstone } from "./capstone-fixture";
import { expectNoFixtureSlugs, expectSyntheticLayoutInThemes } from "./presentation";
import { expect, test } from "./test";

test("post-review practice unlocks Form B and the owner sees its independent review", async ({ page, browser }) => {
  test.setTimeout(180000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  let candidateId: string | undefined;
  const reviewerContext = await browser.newContext();
  try {
    const candidate = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    candidateId = candidate.id;
    const owner = await db.user.findUniqueOrThrow({ where: { accountCode: "admin-michael" } });
    await clearCapstones(db, candidateId);
    await setCoverage(db, candidateId, false);
    await db.candidateProfile.update({ where: { userId: candidateId }, data: { onboardingCompletedAt: new Date(), timeMultiplier: 1 } });
    const blueprint = await db.capstoneBlueprint.findUniqueOrThrow({
      where: { code_form_version: { code: capstoneBlueprint.code, form: "A", version: reviewedBlueprintVersions.A } },
    });
    // An old, pre-submission-key fixture places the learner just past the established cooldown.
    const finalizedAt = new Date(Date.now() - 49 * 3600000);
    const startedAt = new Date(finalizedAt.getTime() - 1800000);
    const original = await db.assessmentAttempt.create({ data: {
      candidateId, mode: "CAPSTONE", track: "GENERALIST", level: "ADVANCED", status: "FINALIZED",
      startedAt, expiresAt: new Date(startedAt.getTime() + 3600000), submittedAt: finalizedAt, finalizedAt,
      capstoneBlueprintId: blueprint.id, scoringPolicyId: blueprint.scoringPolicyId,
      independentWorkAcknowledgedAt: startedAt, independentWorkPolicyVersion: blueprint.independentWorkPolicyVersion,
      deterministicScore: 79, writtenScore: 5, finalScore: 84, passed: false,
    } });
    await db.reviewCase.create({ data: { attemptId: original.id, triggerReason: "ALPHA_SIGN_OFF", status: "FINALIZED",
      ownerId: owner.id, ownerPreliminaryJson: { responses: [] }, ownerPreliminarySavedAt: finalizedAt,
      finalScoresJson: { responses: [] }, rationale: "DEMO - SYNTHETIC: historical review fixture.", finalizedAt } });
    const practice = await db.scenario.findFirstOrThrow({ where: { family: { code: "demo-generalist-g6" }, bank: "PRACTICE", version: 2 } });
    await db.practiceDraft.deleteMany({ where: { candidateId, scenarioId: practice.id } });

    await signInCapstone(page, "demo-marcus");
    const dashboard = page.getByRole("region", { name: "Generalist Qualification Exam Readiness" });
    await expect(dashboard).toContainText("Latest score: 84.00 / 100");
    await expect(dashboard).not.toContainText(/\bForm\s+[AB]\b|unused scenario sets/i);
    await expectSyntheticLayoutInThemes(page, dashboard);
    await page.getByRole("link", { name: "View Exam Readiness", exact: true }).press("Enter");
    const start = page.getByRole("button", { name: "Start Qualification Exam", exact: true });
    await expect(page.getByRole("heading", { name: "Practice Once More to Unlock Your Retake" })).toBeVisible();
    await expect(start).toBeDisabled();

    await page.goto(`/practice/${practice.id}`);
    await page.getByRole("radio", { name: "A and B are tied", exact: true }).check();
    for (const criterion of ["Factual Accuracy", "Instruction Following", "Safety and Stated Policy"]) {
      await page.getByRole("group", { name: criterion, exact: true }).getByRole("radio", { name: "Both meet the criterion", exact: true }).check();
    }
    await page.getByRole("checkbox", { name: "Use source: Calibration Reference Record", exact: true }).check();
    await page.getByRole("textbox", { name: "Written Justification", exact: true }).fill(
      "Both responses tie because they report the 24 notebooks that reached the classroom. Both exclude the two reserve packs in the stockroom. Showing the calculation is optional.");
    await page.getByRole("button", { name: "Submit Practice Evaluation", exact: true }).press("Enter");
    await expect(page.getByRole("heading", { name: "Results & Feedback", exact: true })).toBeFocused();

    await page.goto("/capstone");
    await expect(page.getByText("Post-review practice complete.", { exact: true })).toBeVisible();
    await page.getByRole("checkbox", { name: /I have read and will follow/ }).press("Space");
    await expect(start).toBeEnabled();
    await start.press("Enter");
    await page.getByRole("button", { name: "Resume Active Attempt", exact: true }).press("Enter");
    await expect(page.getByRole("main")).not.toContainText(/\bForm\s+[AB]\b|unused scenario sets/i);
    await expect(page.getByRole("timer")).toBeVisible();
    await expect(page.getByText(/Coaching Disabled/)).toBeVisible();
    await expectNoFixtureSlugs(page);
    const retake = await db.assessmentAttempt.findFirstOrThrow({ where: { candidateId, capstoneBlueprint: { form: "B" } },
      include: { responses: { orderBy: { position: "asc" }, include: { scenario: true } } } });
    expect(retake.expiresAt!.getTime() - retake.startedAt.getTime()).toBe(3600000);
    await expectSyntheticLayoutInThemes(page, page.locator('[data-workspace-section="task"] .workspace-card-content'));
    // The browser-only edit must also survive reauthentication on a timed retake.
    await page.getByRole("button", { name: /^Question 3 ·/ }).click();
    await page.context().clearCookies({ name: "authjs.session-token" });
    const reasoning = page.getByRole("textbox", { name: "Written Justification for Question 3" });
    const localAnswer = "DEMO - SYNTHETIC: unfinished reasoning from the retake.";
    await reasoning.fill(localAnswer);
    await page.getByRole("link", { name: /Sign back in with the same account/ }).click();
    await page.getByLabel("Email address or account identifier").fill("demo-marcus");
    await page.getByLabel("Password", { exact: true }).fill(testPasswords["demo-marcus"]);
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await expect(page).toHaveURL(`/capstone/${retake.id}`);
    await expect(reasoning).toHaveValue(localAnswer);
    for (const row of retake.responses) {
      await page.getByRole("button", { name: new RegExp(`^Question ${row.position} ·`) }).press("Enter");
      const key = row.scenario.answerKeyJson as { judgment: string; rubricSelections: Record<string, string> };
      await page.locator(`input[name="slot-${row.position}-judgment"][value="${key.judgment}"]`).check();
      for (const [criterion, rating] of Object.entries(key.rubricSelections)) {
        await page.locator(`input[name="slot-${row.position}-${criterion}"][value="${rating}"]`).check();
      }
      await page.getByRole("checkbox", { name: "Use source: Reference Record 1", exact: true }).check();
      if ([1, 3, 6].includes(row.position)) {
        await page.getByRole("textbox", { name: `Written Justification for Question ${row.position}` }).fill(
          "DEMO - SYNTHETIC: I compared both responses. I checked the supplied evidence. I applied the rubric.");
      }
    }
    await page.getByRole("button", { name: "Review Final Submission", exact: true }).press("Enter");
    const confirmation = page.getByRole("checkbox", { name: /I confirm this is my final submission/ });
    await expect(confirmation).toBeVisible();
    await confirmation.press("Space");
    const submit = page.getByRole("button", { name: "Submit Qualification Exam", exact: true });
    await expect(submit).toBeEnabled();
    await submit.press("Enter");
    await expect(page.getByRole("heading", { name: "Generalist Qualification Exam Submitted — Responses Locked" })).toBeVisible();

    const reviewer = await reviewerContext.newPage();
    await reviewer.goto("/login");
    await reviewer.getByLabel("Email address or account identifier", { exact: true }).fill("admin-michael");
    await reviewer.getByLabel("Password", { exact: true }).fill(testPasswords["admin-michael"]);
    await reviewer.getByRole("button", { name: "Sign In", exact: true }).press("Enter");
    await expect(reviewer).toHaveURL("/admin");
    await reviewer.goto("/admin/reviews");
    const reviewCase = await db.reviewCase.findUniqueOrThrow({ where: { attemptId: retake.id } });
    const review = reviewer.locator(`a[href="/admin/reviews/${reviewCase.id}"]`);
    await expect(review).toHaveText("Review Submission");
    await expectSyntheticLayoutInThemes(reviewer, review);
    await review.press("Enter");
    await expect(reviewer.getByText(/Owner adjudication · Form B \(Retake\)/)).toBeVisible();
    await expect(reviewer.getByRole("heading", { name: "Stage 1: Independent Rubric Evaluation" })).toBeVisible();
    await expect(reviewer.getByRole("heading", { name: /^Judge [12] · Slot/ })).toHaveCount(0);
  } finally {
    await reviewerContext.close();
    if (candidateId) {
      await clearCapstones(db, candidateId);
      await setCoverage(db, candidateId, false);
      await db.practiceDraft.deleteMany({ where: { candidateId, scenario: { family: { code: "demo-generalist-g6" } } } });
    }
    await db.$disconnect();
  }
});
