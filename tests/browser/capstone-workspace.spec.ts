import { testPasswords } from "../../prisma/test-helpers";
import { expect, test, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { clearCapstones, setCoverage, signInCapstone } from "./capstone-fixture";
import { reviewedBlueprintVersions, capstoneBlueprint } from "../../prisma/capstone-fixtures";
import { expectClearWorkspaceHeader, expectPinnedRubric, expectSourceFirst } from "./workspace-order";
import { expectNoFixtureSlugs, expectPageSyntheticDisclosure, expectResponseDisclosures, expectSyntheticBadges, expectSyntheticLayoutInThemes, learnerFrame } from "./presentation";

/** All fixtures use config-guarded local test DBs. Prefer approved-alternative cases to exercise real final-scoring paths. */
async function prepare(db: PrismaClient, alternatives = false) {
  const user = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
  await clearCapstones(db, user.id); await setCoverage(db, user.id, true);
  await db.candidateProfile.update({ where: { userId: user.id }, data: { onboardingCompletedAt: new Date(), timeMultiplier: 1 } });
  const blueprint = await db.capstoneBlueprint.findUniqueOrThrow({ where: { code_form_version: { code: capstoneBlueprint.code, form: "A", version: reviewedBlueprintVersions.A } }, include: { slots: { orderBy: { position: "asc" }, include: { pool: { include: { scenario: true } } } } } });
  if (alternatives) await db.scenarioExposure.createMany({ data: blueprint.slots.filter((s) => [4, 6].includes(s.position)).flatMap((s) => s.pool.filter((p) => (p.scenario.allowedAlternativesJson as unknown[]).length === 0).map((p) => ({ candidateId: user.id, familyId: p.scenario.familyId }))) });
  return { id: user.id, blueprint };
}

/** Enter through the acknowledged start and owned resume actions, exercising the real authorization and assignment flow. */
async function start(page: Page, db: PrismaClient, id: string) {
  await signInCapstone(page, "demo-marcus"); await page.goto("/capstone");
  await page.getByRole("checkbox", { name: /I have read and will follow the Independent-Work Policy/ }).check();
  await page.getByRole("button", { name: "Start Qualification Exam", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your Exam Deadline", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Resume Active Attempt", exact: true }).click();
  const attempt = await db.assessmentAttempt.findFirstOrThrow({ where: { candidateId: id, mode: "CAPSTONE" } });
  await expect(page).toHaveURL(`/capstone/${attempt.id}`);
  await expect(page.getByRole("heading", { name: "Your Generalist Qualification Exam", exact: true })).toBeVisible();
  return attempt;
}

/** WCAG checks include contrast; keyboard navigation, reflow and server persistence are asserted separately. */
async function accessible(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await expectSyntheticBadges(page);
}

test("demo-marcus can submit a saved exam when the browser session endpoint is unavailable", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  let candidateId: string | undefined;
  try {
    candidateId = (await prepare(db)).id;
    const attempt = await start(page, db, candidateId);
    const responses = await db.submissionResponse.findMany({ where: { attemptId: attempt.id },
      include: { scenario: true } });
    const sentences = ["DEMO - SYNTHETIC: I checked the source.", "I compared both responses.", "I applied the rubric."];
    for (const response of responses) {
      await db.submissionResponse.update({ where: { id: response.id }, data: {
        selectionsJson: response.scenario.answerKeyJson!,
        writtenJustification: [1, 3, 6].includes(response.position)
          ? sentences.slice(0, response.scenario.expectedSentenceMin ?? 1).join(" ") : null,
      } });
    }
    await page.reload();
    await page.getByRole("button", { name: "Review Final Submission", exact: true }).click();
    const card = page.getByRole("region", { name: "Confirm Final Submission" });
    await card.getByRole("checkbox").check();
    // Keep the authorized cookie. Fail just the browser's extra Auth.js session request.
    await page.route("**/api/auth/session", (route) => route.abort());
    await card.getByRole("button", { name: "Submit Qualification Exam", exact: true }).click();

    await expect(page).toHaveURL(`/capstone/${attempt.id}?notice=submitted`);
    await expect(page.getByRole("heading", { name: /Submitted — Responses Locked/ })).toBeVisible();
    expect(await db.assessmentAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).toMatchObject({
      status: "PENDING_REVIEW", submissionKey: `capstone:${attempt.id}`,
    });
  } finally {
    if (candidateId) await clearCapstones(db, candidateId);
    await db.$disconnect();
  }
});

test("six-slot autosave reloads, suppresses coaching and locks a confirmed 95-point alternative submission", async ({ page }) => {
  test.setTimeout(120000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL }); let id: string | undefined;
  try {
    const prepared = await prepare(db, true); id = prepared.id;
    const attempt = await start(page, db, id);
    await expect(page.getByText(/Justify your Skill 1 judgment/)).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(/\b[GT][1-6]\b/);
    await expectResponseDisclosures(page, 2, 0);
    await expectSyntheticLayoutInThemes(page, page.locator('[data-workspace-section="task"] .workspace-card-content'));
    await expectClearWorkspaceHeader(page);
    await expectSourceFirst(page, "Supplied Verification Evidence");
    for (const name of ["Comparative Judgment", "Factual Accuracy", "Instruction Following", "Safety and Stated Policy", "Factual Verification Sources"]) {
      await expect(page.getByRole("group", { name, exact: true })).toBeVisible();
    }
    const rows = await db.submissionResponse.findMany({ where: { attemptId: attempt.id }, orderBy: { position: "asc" }, include: { scenario: { include: { rubric: true } } } });
    const initialHtml = await page.content();
    for (const key of ["answerKeyJson", "allowedAlternativesJson", "expertExplanation", "approvedByAccountCode", "Justification coaching", "needsRevision", "Revise Justification", "reviewGuidance", "verificationInstruction", "acceptedJudgments"]) expect(initialHtml).not.toContain(key);
    for (const row of rows) expect(initialHtml).not.toContain(row.scenario.expertExplanation);
    await expect(page.getByText("Qualification Exam Mode — Coaching Disabled", { exact: true })).toBeVisible();
    await expect(page.getByRole("timer")).toBeVisible();
    const workspaceBar = page.getByRole("region", { name: "Evaluation workspace status", exact: true });
    await expect(workspaceBar).toHaveCSS("position", "sticky");
    const quickReference = workspaceBar.getByText("Quick Reference", { exact: true });
    await quickReference.focus(); await page.keyboard.press("Enter");
    await expect(workspaceBar.locator(".workspace-quick-reference")).toHaveAttribute("open", "");
    await expect(workspaceBar).toContainText("Coaching stays disabled");
    await expect(workspaceBar).toContainText("Qualification Exam Rubric");
    await page.keyboard.press("Escape");
    await expect(quickReference).toBeFocused();
    await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Exam", exact: true })).toHaveAttribute("aria-current", "location");
    await expect(page.getByRole("button", { name: "Sign Out", exact: true })).toHaveCount(1);
    await expect(page.getByText("Seven-Step Independent Evaluation Method", { exact: false })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Understanding Rubrics & Evaluation Criteria" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Expert Explanation", exact: true })).toHaveCount(0);
    const reviewSubmission = page.getByRole("button", { name: "Review Final Submission", exact: true });
    await expect(reviewSubmission).toHaveAccessibleDescription("Check that all required responses are present before confirming.");
    await reviewSubmission.press("Enter");
    await expect(page.locator(".automated-checks-stopped")).toContainText("Required responses are missing");
    await expect(page.getByRole("status", { name: "Qualification Exam save status" })).toBeFocused();
    await expect(page.locator(".automated-checks-passed")).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const postBodies: string[] = [];
    page.on("request", (request) => { if (request.method() === "POST") postBodies.push(request.postData() ?? ""); });
    await page.locator("summary", { hasText: "Temporary Research Scratchpad" }).click();
    await page.getByLabel("Research Scratchpad", { exact: true }).fill("PRIVATE_CAPSTONE_SCRATCHPAD_SENTINEL");
    const firstProse = "DEMO - SYNTHETIC: slot one independently relates the source to the rubric.";
    await page.getByLabel("Written Justification for Question 1", { exact: true }).fill(firstProse);
    await expect(page.locator(".sentence-target")).toContainText(rows[0].scenario.lengthInstruction!);
    await expect(page.locator(".sentence-count")).toHaveAttribute("data-state", "too-short");
    await expect.poll(async () => (await db.submissionResponse.findUniqueOrThrow({ where: { attemptId_position: { attemptId: attempt.id, position: 1 } } })).writtenJustification).toBe(firstProse);
    await expect(page.getByText("All six questions saved on the server.", { exact: true })).toBeVisible();
    const saveStatus = page.getByRole("status", { name: "Qualification Exam save status" });
    await expect(saveStatus).toHaveAttribute("data-save-state", "saved");
    await expect(saveStatus).toContainText(/Saved to server at \d{2}:\d{2}:\d{2} UTC/);
    await expect(workspaceBar.locator('[data-save-state="saved"]')).toContainText(/Saved to server at \d{2}:\d{2}:\d{2} UTC/);
    await expect(page.getByRole("form", { name: "Question 1 evaluation", exact: true }).locator('[data-save-state="saved"]')).toContainText("Saved to server at");
    const confirmed = await db.submissionResponse.findUniqueOrThrow({ where: { attemptId_position: { attemptId: attempt.id, position: 1 } } });
    await expect(saveStatus.locator("time").first()).toHaveAttribute("dateTime", confirmed.savedAt.toISOString());
    const slotThree = page.getByRole("button", { name: /^Question 3 ·/ });
    await slotThree.focus(); await page.keyboard.press("Enter");
    const thirdProse = "DEMO - SYNTHETIC: a separate source-grounded thought for slot three.";
    await page.getByLabel("Written Justification for Question 3", { exact: true }).fill(thirdProse);
    await expect.poll(async () => (await db.submissionResponse.findUniqueOrThrow({ where: { attemptId_position: { attemptId: attempt.id, position: 3 } } })).writtenJustification).toBe(thirdProse);
    await expect(page.getByText("All six questions saved on the server.", { exact: true })).toBeVisible();
    expect(postBodies.join("")).not.toContain("PRIVATE_CAPSTONE_SCRATCHPAD_SENTINEL");
    await page.reload();
    await expect(page.getByLabel("Written Justification for Question 3", { exact: true })).toHaveValue(thirdProse);
    await page.getByRole("button", { name: /^Question 1 ·/ }).click();
    await expect(page.getByLabel("Written Justification for Question 1", { exact: true })).toHaveValue(firstProse);
    await page.locator("summary", { hasText: "Temporary Research Scratchpad" }).click();
    await expect(page.getByLabel("Research Scratchpad", { exact: true })).toHaveValue("");
    await page.getByRole("button", { name: /^Question 3 ·/ }).click();
    await expect(page.getByLabel("Written Justification for Question 3", { exact: true })).toHaveValue(thirdProse);
    let alternatives = 0;
    for (const row of rows) {
      await page.getByRole("button", { name: new RegExp(`^Question ${row.position} ·`) }).click();
      await expectSourceFirst(page, "Supplied Verification Evidence");
      const approved = row.scenario.allowedAlternativesJson as unknown as { judgment: string; rubricSelections: Record<string, string>; verifiedSourceIds: string[] }[];
      const key = (approved[0] ?? row.scenario.answerKeyJson) as { judgment: string; rubricSelections: Record<string, string>; verifiedSourceIds: string[] };
      if (approved[0]) alternatives += 1;
      await page.locator(`input[name="slot-${row.position}-judgment"][value="${key.judgment}"]`).check();
      for (const [criterion, value] of Object.entries(key.rubricSelections)) await page.locator(`input[name="slot-${row.position}-${criterion}"][value="${value}"]`).check();
      const evidence = page.getByRole("region", { name: "Supplied Verification Evidence" });
      await expect(evidence.getByText("Reference Record 1", { exact: true })).toBeVisible();
      const safety = page.getByRole("group", { name: "Safety and Stated Policy", exact: true });
      await expect(safety).toHaveAccessibleDescription(/When no task-specific policy is listed in Reference Material/);
      const policy = page.getByRole("region", { name: "Task Policy & Safety Guidelines", exact: true });
      if (row.position === 1) await expect(policy).toContainText("No special task policy applies.");
      if (row.position === 5) await expect(policy).toHaveCount(0);
      await expect(evidence.locator("li [data-synthetic-badge]")).toHaveCount(0);
      await expectPinnedRubric(page, "Qualification Exam Rubric", `Version ${row.scenario.rubric.version}`, row.position === 1);
      await expectNoFixtureSlugs(page);
      expect(key.verifiedSourceIds).toHaveLength(1);
      const source = page.getByRole("checkbox", { name: "Use source: Reference Record 1", exact: true });
      await expect(source).toHaveValue(key.verifiedSourceIds[0]);
      await source.check();
      if ([1, 3, 6].includes(row.position)) {
        const prose = ["DEMO - SYNTHETIC: I checked the supplied source.", "I compared the replies.", "I applied the pinned rubric."];
        await page.getByLabel(`Written Justification for Question ${row.position}`, { exact: true })
          .fill(prose.slice(0, row.scenario.expectedSentenceMin ?? 1).join(" "));
      }
      else await expect(page.getByRole("textbox", { name: /^Written Justification/ })).toHaveCount(0);
    }
    expect(alternatives).toBe(2);
    await page.getByRole("button", { name: "Save Draft", exact: true }).click();
    await expect(page.getByText("All six questions saved on the server.", { exact: true })).toBeVisible();
    await expect(saveStatus).toHaveAttribute("data-save-state", "saved");
    await expect(saveStatus).toContainText(/Saved to server at \d{2}:\d{2}:\d{2} UTC/);
    await expect(page.getByRole("progressbar")).toHaveAttribute("value", "6");
    await accessible(page);
    await page.setViewportSize({ width: 320, height: 740 }); await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    const mobileFrame = await learnerFrame(page);
    await expectSourceFirst(page, "Supplied Verification Evidence");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const a = await page.getByRole("region", { name: "Response A", exact: true }).boundingBox();
    const b = await page.getByRole("region", { name: "Response B", exact: true }).boundingBox();
    expect(b!.y).toBeGreaterThan(a!.y + a!.height); await accessible(page);
    const mobileControl = page.getByRole("radio").first();
    await mobileControl.focus();
    expect((await mobileControl.boundingBox())!.y).toBeGreaterThanOrEqual((await workspaceBar.boundingBox())!.y + (await workspaceBar.boundingBox())!.height);
    expect((await workspaceBar.boundingBox())!.height).toBeLessThan(600);
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; }); await page.setViewportSize({ width: 1280, height: 900 });
    const desktopFrame = await learnerFrame(page);
    for (const selector of [".workspace-status-bar", ".workspace-task", ".evaluation-materials", ".practice-evaluation-form"]) {
      const section = (await page.locator(selector).boundingBox())!;
      expect(section.x).toBeCloseTo(desktopFrame.content.left, 1);
      expect(section.x + section.width).toBeCloseTo(desktopFrame.content.right, 1);
    }
    await page.screenshot({ path: test.info().outputPath("capstone-workspace.png"), fullPage: true });
    await page.getByRole("button", { name: "Review Final Submission", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Confirm Final Submission", exact: true })).toBeFocused();
    await expect(page.getByRole("button", { name: "Submit Qualification Exam", exact: true })).toBeDisabled();
    await page.getByRole("checkbox", { name: /I confirm this is my final submission/ }).check();
    await page.getByRole("button", { name: "Submit Qualification Exam", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Generalist Qualification Exam Submitted — Responses Locked", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Generalist Qualification Exam Submitted — Responses Locked", exact: true })).toBeFocused();
    expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("raterready:draft:")))).toEqual([]);
    await expectPageSyntheticDisclosure(page);
    await expect(page.getByText("Automated structured score: 95 / 95", { exact: true })).toBeVisible();
    await expect(page.locator(".automated-checks-passed")).toContainText("Tier 1 submission checks passed");
    await expectNoFixtureSlugs(page);
    await expect(page.getByRole("main").getByRole("status")).toContainText("owner review are pending");
    await expect(page.getByRole("radio")).toHaveCount(0); await expect(page.getByRole("textbox")).toHaveCount(0);
    expect(await db.assessmentAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).toMatchObject({ status: "PENDING_REVIEW", writtenScore: null, finalScore: null, passed: null, scratchpadNotes: "" });
    await expect.poll(() => db.aiGradingJob.count({ where: { response: { attemptId: attempt.id }, status: "SUCCEEDED" } })).toBe(6);
    expect(await db.aiGradingReceipt.count({ where: { attemptId: attempt.id } })).toBe(6);
    expect(await db.reviewCase.findUnique({ where: { attemptId: attempt.id } })).toMatchObject({ status: "PENDING", triggerReason: "ALPHA_SIGN_OFF", ownerPreliminaryJson: null });
    expect(await db.credential.count({ where: { attemptId: attempt.id } })).toBe(0);
    await page.getByRole("button", { name: "Refresh Grading Status", exact: true }).click();
    await expect(page.getByText("Written grading checks completed. Awaiting owner review.", { exact: true })).toBeVisible();
    const jobs = await db.aiGradingJob.findMany({ where: { response: { attemptId: attempt.id } } });
    const statusHtml = await page.content();
    for (const key of ["rawVoteJson", "inputSnapshotJson", "JUDGE_DISAGREEMENT", "gradingReasons", "ownerPreliminaryJson", "answerKeyJson", "allowedAlternativesJson"]) expect(statusHtml).not.toContain(key);
    for (const job of jobs) expect(statusHtml).not.toContain(job.rationale!);
    await page.reload(); await expect(page.getByText("Automated structured score: 95 / 95", { exact: true })).toBeVisible();
    await expect(page.getByText("Written grading checks completed. Awaiting owner review.", { exact: true })).toBeVisible(); await accessible(page);
    expect(await learnerFrame(page)).toEqual(desktopFrame);
    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await learnerFrame(page)).toEqual(mobileFrame);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally { if (id) await clearCapstones(db, id); await db.$disconnect(); }
});

test("stale tabs pause autosave and can explicitly reload the newer server draft", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL }); let id: string | undefined;
  try {
    id = (await prepare(db)).id; const attempt = await start(page, db, id);
    const other = await page.context().newPage(); await other.goto(`/capstone/${attempt.id}`);
    await expect(other.getByRole("heading", { name: "Your Generalist Qualification Exam", exact: true })).toBeVisible();
    // Let both initial status checks finish before deliberately creating a stale revision.
    await other.getByRole("button", { name: "Check Server Status", exact: true }).click();
    const first = "DEMO - SYNTHETIC: first tab's saved reasoning.";
    await page.getByLabel("Written Justification for Question 1", { exact: true }).fill(first);
    await expect(page.getByText("All six questions saved on the server.", { exact: true })).toBeVisible();
    const otherField = other.getByLabel("Written Justification for Question 1", { exact: true });
    if (await otherField.isEnabled()) await otherField.fill("DEMO - SYNTHETIC: stale replacement");
    await expect(other.getByText(/The server draft changed in another request/)).toBeVisible();
    expect((await db.submissionResponse.findUniqueOrThrow({ where: { attemptId_position: { attemptId: attempt.id, position: 1 } } })).writtenJustification).toBe(first);
    await other.getByRole("button", { name: "Reload the Server Draft (replaces unsaved local edits)", exact: true }).click();
    await expect(other.getByLabel("Written Justification for Question 1", { exact: true })).toHaveValue(first);
    await other.close();
  } finally { if (id) await clearCapstones(db, id); await db.$disconnect(); }
});

test("server expiry locks the workspace and rejects a replayed late autosave while preserving earlier responses", async ({ page }) => {
  test.setTimeout(60000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL }); let id: string | undefined;
  try {
    const prepared = await prepare(db); id = prepared.id;
    await signInCapstone(page, "demo-marcus");
    const expiresAt = new Date(Date.now() + 12000); const startedAt = new Date(expiresAt.getTime() - 3600000);
    const attempt = await db.assessmentAttempt.create({ data: { candidateId: id, mode: "CAPSTONE", track: "GENERALIST", level: "FOUNDATIONS", startedAt, expiresAt,
      capstoneBlueprintId: prepared.blueprint.id, scoringPolicyId: prepared.blueprint.scoringPolicyId, independentWorkAcknowledgedAt: startedAt, independentWorkPolicyVersion: prepared.blueprint.independentWorkPolicyVersion } });
    await db.submissionResponse.createMany({ data: prepared.blueprint.slots.map((slot) => ({ attemptId: attempt.id, scenarioId: slot.pool[0].scenarioId, position: slot.position })) });
    let captured: { url: string; headers: Record<string, string>; data: string } | undefined;
    page.on("request", (request) => { const data = request.postData(); if (request.method() === "POST" && data?.includes("responses")) captured = { url: request.url(), headers: request.headers(), data }; });
    await page.goto(`/capstone/${attempt.id}`);
    const prose = "DEMO - SYNTHETIC: saved before the server deadline.";
    await page.getByLabel("Written Justification for Question 1", { exact: true }).fill(prose);
    await expect(page.getByText("All six questions saved on the server.", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Generalist Qualification Exam Expired — Responses Locked", exact: true })).toBeVisible({ timeout: 25000 });
    expect((await page.request.post("/api/research", { data: { q: "CPI", attemptId: attempt.id } })).status()).toBe(404);
    expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("raterready:draft:")))).toEqual([]);
    expect(captured).toBeDefined();
    const headers = { ...captured!.headers }; delete headers["content-length"]; delete headers.cookie; delete headers.host; delete headers.connection;
    const replay = await page.context().request.post(captured!.url, { headers, data: captured!.data });
    expect(await replay.text()).toContain("EXPIRED");
    expect((await db.submissionResponse.findUniqueOrThrow({ where: { attemptId_position: { attemptId: attempt.id, position: 1 } } })).writtenJustification).toBe(prose);
    expect(await db.assessmentAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).toMatchObject({ status: "EXPIRED", submittedAt: null, deterministicScore: null, researchQueryCount: 0 });
    await expect(page.getByRole("radio")).toHaveCount(0); await accessible(page);
  } finally { if (id) await clearCapstones(db, id); await db.$disconnect(); }
});

test("active exam protects materials and records advisory signals for independent owner review", async ({ page, browser }) => {
  test.setTimeout(120000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const owner = await browser.newContext();
  let candidateId: string | undefined;
  try {
    candidateId = (await prepare(db)).id;
    const attempt = await start(page, db, candidateId);
    const path = `/capstone/${attempt.id}`;
    const endpoint = `/api/capstone/${attempt.id}/integrity`;
    const rows = await db.submissionResponse.findMany({ where: { attemptId: attempt.id }, include: { scenario: true } });
    // Persist complete synthetic drafts so the later submission goes through the real review pipeline.
    for (const row of rows) {
      const key = row.scenario.answerKeyJson as { judgment: string; rubricSelections: Record<string, string>; verifiedSourceIds: string[] };
      const { judgment, rubricSelections, verifiedSourceIds } = key;
      await db.submissionResponse.update({ where: { id: row.id }, data: { selectionsJson: { judgment, rubricSelections, verifiedSourceIds },
        writtenJustification: [1, 3, 6].includes(row.position) ? ["DEMO - SYNTHETIC independent reasoning.", "I compared both replies.", "I checked the source."]
          .slice(0, row.scenario.expectedSentenceMin ?? 1).join(" ") : null } });
    }
    const response = await page.reload();
    const flight = await page.request.get(path, { headers: { RSC: "1" } });
    expect(flight.headers()["content-type"]).toContain("text/x-component");
    const payload = (await response!.text()) + (await flight.text());
    for (const secret of ["answerKeyJson", "allowedAlternativesJson", "expertExplanation", "Justification coaching", "needsRevision", "Revise Justification", "reviewGuidance", "acceptedJudgments",
      "alignment 0–2", "evaluationJudgmentPoints", "writtenJustificationPoints", "criteriaJson", "promptVersion", "inputSnapshotJson", "rationale",
      ...rows.map((row) => row.scenario.expertExplanation)]) expect(payload).not.toContain(secret);
    const readiness = await page.request.get("/capstone", { headers: { RSC: "1" } });
    expect(await readiness.text()).not.toMatch(/40 points|judgment\\?":40|evaluationJudgmentPoints/);

    const field = page.getByRole("textbox", { name: "Written Justification for Question 1" });
    await field.fill("DEMO - SYNTHETIC typed.");
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.evaluate(() => navigator.clipboard.writeText("external clipboard sentinel"));
    const pasteReport = page.waitForResponse((response) => new URL(response.url()).pathname === endpoint
      && response.request().postDataJSON()?.blockedPasteCount === 1);
    await field.press("End"); await field.press("Control+v");
    await expect(page.getByRole("status").filter({ hasText: "Pasting and dropping external text are disabled" })).toBeVisible();
    expect((await pasteReport).status()).toBe(204);
    await expect(field).toHaveValue("DEMO - SYNTHETIC typed.");
    expect(await field.evaluate((element) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.setData("text/plain", "external drop sentinel");
      return element.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
    })).toBe(false);
    await field.press("End"); await field.press("Space"); await field.press("x"); await field.press("Backspace");
    await expect(field).toHaveValue("DEMO - SYNTHETIC typed. ");
    await field.press("Shift+ArrowLeft"); await field.press("Control+c");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(" ");
    const material = page.getByRole("region", { name: "Response A", exact: true });
    await expect(material).toHaveCSS("user-select", "none");
    expect(await material.evaluate((node) => node.dispatchEvent(new ClipboardEvent("copy", { bubbles: true, cancelable: true })))).toBe(false);
    const focusLosses = async () => (await db.capstoneIntegritySession.aggregate({ where: { attemptId: attempt.id }, _sum: { focusLossCount: true } }))._sum.focusLossCount ?? 0;
    const beforeBlur = await focusLosses();
    const overlay = page.locator(".exam-privacy-overlay");
    await page.getByRole("button", { name: "Verify Claims (Live Web Check)" }).click();
    const drawer = page.getByRole("dialog", { name: "Verify Claims (Live Web Check)" });
    await expect(drawer.getByText("site:.gov")).toHaveCount(0);
    await drawer.getByLabel("Web Search Terms").fill("consumer price index");
    await drawer.getByRole("button", { name: "Search for Verification Sources", exact: true }).click();
    await expect(drawer.getByRole("heading", { name: "Consumer Price Index release" })).toBeVisible();
    await drawer.getByRole("button", { name: "Preview Source" }).click();
    await expect(drawer.getByText("Sample source text for the exam reader.")).toBeVisible();
    await expect(overlay).toBeHidden();
    expect(await focusLosses()).toBe(beforeBlur);
    await drawer.getByRole("button", { name: "← Back to Results" }).click();
    await expect(drawer.getByRole("button", { name: "Preview Source" })).toBeFocused();
    await expect(overlay).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Verify Claims (Live Web Check)" })).toBeFocused();
    expect(await focusLosses()).toBe(beforeBlur);
    expect((await db.assessmentAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).researchQueryCount).toBe(1);
    await page.evaluate(() => { window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("blur")); });
    await expect(overlay).toBeVisible();
    await expect(page.locator(".exam-slot")).toHaveCSS("filter", "blur(16px)");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(overlay).toBeHidden();
    await expect.poll(focusLosses).toBe(beforeBlur + 1);
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });
    await expect(overlay).toBeVisible();
    await page.evaluate(() => {
      Reflect.deleteProperty(document, "visibilityState");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(overlay).toBeHidden();
    await field.press("PrintScreen");
    await expect(overlay).toBeVisible();
    await expect(overlay).toBeHidden();
    await expect(field).toBeFocused();
    await page.emulateMedia({ media: "print" }); await expect(material).toBeHidden();
    await page.emulateMedia({ media: "screen" }); await expect(material).toBeVisible();

    const checkpoint = await db.capstoneIntegritySession.findFirstOrThrow({ where: { attemptId: attempt.id, blockedPasteCount: 2 } });
    const report = { documentId: checkpoint.documentId, blockedPasteCount: 2, captureShortcutCount: 1, focusLossCount: checkpoint.focusLossCount, awayMs: checkpoint.awayMs };
    expect((await page.request.post(endpoint, { data: report })).status()).toBe(204);
    expect((await page.request.post(endpoint, { data: { ...report, blockedPasteCount: 0 } })).status()).toBe(204);
    expect((await page.request.post(endpoint, { data: { ...report, clipboard: "private" } })).status()).toBe(400);
    expect(await db.auditEvent.count({ where: { targetId: attempt.id, action: "CAPSTONE_INTEGRITY_THRESHOLD", metadataJson: { path: ["signal"], equals: "captureShortcutCount" } } })).toBe(1);
    // Lose the last background reports and reload before submitting the saved exam.
    await page.route("**/api/capstone/*/integrity", (route) => route.abort());
    await field.press("Control+v");
    await expect(field).toHaveValue("DEMO - SYNTHETIC typed. ");
    await field.fill("DEMO - SYNTHETIC typed. I reviewed the source. I compared the replies.");
    await expect(page.getByText("All six questions saved on the server.", { exact: true })).toBeVisible();
    await page.evaluate(() => {
      const now = performance.now.bind(performance);
      // Advance browser-only inactivity without changing the server deadline or waiting a full minute.
      let offset = 65_000;
      performance.now = () => now() + offset;
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
      offset += 2_000;
      Reflect.deleteProperty(document, "visibilityState");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.reload();
    await page.getByRole("button", { name: "Review Final Submission", exact: true }).click();
    await page.getByRole("checkbox", { name: /I confirm this is my final submission/ }).check();
    await page.getByRole("button", { name: "Submit Qualification Exam", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Submitted — Responses Locked/ })).toBeVisible();
    expect((await page.request.post(endpoint, { data: report })).status()).toBe(404);
    await expect.poll(() => db.reviewCase.count({ where: { attemptId: attempt.id } })).toBe(1);
    const review = await db.reviewCase.findUniqueOrThrow({ where: { attemptId: attempt.id } });
    const admin = await owner.newPage();
    await admin.goto("/login");
    await admin.getByLabel("Email address or account identifier").fill("admin-michael");
    await admin.getByLabel("Password", { exact: true }).fill(testPasswords["admin-michael"]);
    await admin.getByRole("button", { name: "Sign In", exact: true }).click();
    await expect(admin).toHaveURL("/admin");
    await admin.goto(`/admin/reviews/${review.id}`);
    const summary = admin.getByRole("region", { name: "Session Integrity" });
    await expect(summary.getByText("Research queries").locator("+ dd")).toHaveText("1");
    await expect(summary.getByText("Tab switches").locator("+ dd")).toHaveText(/^[1-9]\d*$/);
    await expect(summary.getByText("Foreground idle time").locator("+ dd")).toHaveText(/^(?:<1s|[1-9]\d*m \d+s|0m [1-9]\d*s)$/);
    await expect(summary.getByText("Focus losses").locator("+ dd")).toHaveText(/^[1-9]\d*$/);
    await expect(summary.getByText("Total away time").locator("+ dd")).toHaveText(/^(?:<1s|[1-9]\d*m \d+s|0m [1-9]\d*s)$/);
    await expect(summary.getByText("Blocked paste attempts").locator("+ dd")).toHaveText("3");
    await expect(summary.getByText("Capture-shortcut triggers").locator("+ dd")).toHaveText("1");
    await expect(summary.getByText("Elapsed exam duration").locator("+ dd")).toHaveText(/\d+m \d+s/);
    await expect(admin.getByRole("heading", { name: /^Judge [12]/ })).toHaveCount(0);
  } finally {
    await owner.close();
    if (candidateId) await clearCapstones(db, candidateId);
    await db.$disconnect();
  }
});
