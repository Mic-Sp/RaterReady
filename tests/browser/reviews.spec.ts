import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";
import { clearCapstones, setCoverage } from "./capstone-fixture";
import { expectNoFixtureSlugs, expectPageSyntheticDisclosure, expectResponseDisclosures, expectSyntheticBadges, expectSyntheticLayoutInThemes } from "./presentation";

/** Exercise real Credentials sessions; no browser-selected role or synthetic auth endpoint exists. */
async function signIn(page: Page, account: "admin-michael" | "demo-marcus") {
  await page.goto("/login"); await page.getByLabel("Email address or account identifier", { exact: true }).fill(account);
  await page.getByLabel("Password", { exact: true }).fill(testPasswords[account]); await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(account === "admin-michael" ? "/admin" : "/dashboard");
}

/** Includes contrast and WCAG 2.2 AA; keyboard and zoom/reflow assertions supplement axe. */
async function accessible(page: Page, hasSyntheticContent = true) {
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  if (hasSyntheticContent) await expectSyntheticBadges(page);
}

/** Trusted local fixture pins boundary subtotals before locking submission; no production endpoint accepts totals. */
async function submittedFixture(db: PrismaClient, subtotal: number) {
  const user = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
  await clearCapstones(db, user.id); await setCoverage(db, user.id, true);
  await db.candidateProfile.update({ where: { userId: user.id }, data: { onboardingCompletedAt: new Date() } });
  const blueprint = await db.capstoneBlueprint.findFirstOrThrow({ where: { code: "demo-generalist-capstone", form: "A", status: "PUBLISHED" },
    include: { slots: { orderBy: { position: "asc" }, include: { pool: { take: 1, include: { scenario: true } } } } } });
  const startedAt = new Date();
  const attempt = await db.assessmentAttempt.create({ data: { candidateId: user.id, mode: "CAPSTONE", track: "GENERALIST", level: "FOUNDATIONS",
    startedAt, expiresAt: new Date(startedAt.getTime() + 3600000), independentWorkAcknowledgedAt: startedAt,
    independentWorkPolicyVersion: blueprint.independentWorkPolicyVersion, capstoneBlueprintId: blueprint.id, scoringPolicyId: blueprint.scoringPolicyId } });
  await db.submissionResponse.createMany({ data: blueprint.slots.map((slot) => ({ attemptId: attempt.id, position: slot.position,
    scenarioId: slot.pool[0].scenarioId, selectionsJson: slot.pool[0].scenario.answerKeyJson!,
    writtenJustification: slot.writtenPrompt ? `DEMO - SYNTHETIC: independent slot ${slot.position} reasoning grounded in the supplied evidence and frozen rubric.` : null })) });
  await db.scenarioExposure.createMany({ data: blueprint.slots.map((slot) => ({ candidateId: user.id, familyId: slot.pool[0].scenario.familyId })), skipDuplicates: true });
  await db.assessmentAttempt.update({ where: { id: attempt.id }, data: { status: "PENDING_REVIEW", submittedAt: new Date(),
    submissionKey: `browser-review:${attempt.id}`, deterministicScore: subtotal } });
  execFileSync(process.execPath, ["--conditions=react-server", "--env-file=.env", "--import", "tsx", "scripts/grade-written.ts", attempt.id], {
    env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL, DIRECT_URL: process.env.TEST_DATABASE_URL, ENABLE_LIVE_ZDR_GRADING: "false" }, stdio: "pipe",
  });
  const review = await db.reviewCase.findUniqueOrThrow({ where: { attemptId: attempt.id } });
  return { user, attempt, review };
}

for (const [subtotal, total, passed] of [[95, 100, true], [79, 84, false]] as const) {
  test(`rubric-first adjudication to finalized ${total}-point candidate result is accessible and role-protected`, async ({ page, browser }) => {
    test.setTimeout(180000);
    const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
    let id: string | undefined;
    const candidateContext = await browser.newContext(); const candidate = await candidateContext.newPage();
    try {
      const fixture = await submittedFixture(db, subtotal); id = fixture.user.id;
      const path = `/admin/reviews/${fixture.review.id}`;
      const jobs = await db.aiGradingJob.findMany({ where: { response: { attemptId: fixture.attempt.id } } });
      await signIn(candidate, "demo-marcus");
      expect((await candidate.goto(path))?.status()).toBe(403);
      expect((await candidate.goto("/admin/reviews/unknown-review"))?.status()).toBe(403);
      await candidate.goto("/opportunities");
      const progress = candidate.getByRole("list", { name: "Progress toward queue access" });
      await expect(progress.locator('[aria-current="step"]')).toContainText("Owner Review");
      await expect(candidate.getByText("Sample Preview", { exact: true })).toHaveCount(2);
      await expect(candidate.getByRole("link", { name: "Check My Exam Status", exact: true })).toHaveAttribute("href", "/capstone");
      expect(await candidate.content()).not.toContain("app.dataannotation.tech");
      await signIn(page, "admin-michael");
      await expect(page.getByRole("heading", { level: 1 }).locator("svg.icon-badge[aria-hidden=true]")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Pending Review Queue", exact: true })).toBeVisible();
      await expect(page.getByText(/Estimated synthetic fixture spend is \$0\.00/)).toBeHidden();
      await accessible(page);
      await page.goto("/admin/reviews");
      const pendingCase = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: `Adjudicate ${fixture.attempt.id}`, exact: true }) });
      await expect(pendingCase.getByRole("heading")).toContainText("Form A");
      await page.getByRole("link", { name: `Adjudicate ${fixture.attempt.id}`, exact: true }).click();
      await expect(page.getByRole("heading", { name: "Stage 1: Independent Rubric Evaluation", exact: true })
        .locator("svg.icon-badge[aria-hidden=true]")).toBeVisible();
      await expect(page.locator(".independent-rubric-card")).toHaveCount(3);
      await expect(page.locator(".judge-comparison-card")).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Reviewer Console", exact: true })).toHaveAttribute("aria-current", "location");
      await expect(page.getByRole("button", { name: "Sign Out", exact: true })).toHaveCount(1);
      await page.goto(`${path}?stage=ADJUDICATION`);
      await expect(page.getByRole("heading", { name: "Stage 1: Independent Rubric Evaluation", exact: true })).toBeVisible();
      const lockedHtml = await page.content();
      for (const job of jobs) {
        expect(lockedHtml).not.toContain(job.rationale!);
        // Also inspect the unique prose after the synthetic prefix, so badge spans cannot disguise an early leak.
        expect(lockedHtml).not.toContain(job.rationale!.replace("DEMO - SYNTHETIC: ", ""));
        expect(lockedHtml).not.toContain(job.modelVersion);
      }
      for (const field of ["rawVoteJson", "gradingReasons", "answerKeyJson", "allowedAlternativesJson", "finalScoresJson"]) expect(lockedHtml).not.toContain(field);
      await expect(page.getByRole("heading", { name: /^Judge [12] · Slot/ })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: /^Frozen Written Rubric/ })).toHaveCount(3);
      await expect(page.getByRole("region", { name: "Reference Material", exact: true })).toHaveCount(3);
      await expect(page.getByRole("region", { name: "Candidate Justification to Review", exact: true })).toHaveCount(3);
      await expectResponseDisclosures(page, 6, 1);
      if (passed) await expectSyntheticLayoutInThemes(page, page.locator(".workspace-card-header .synthetic-block"));
      await accessible(page);
      await page.setViewportSize({ width: 320, height: 740 }); await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const a = await page.getByRole("region", { name: "Response A", exact: true }).first().boundingBox();
      const b = await page.getByRole("region", { name: "Response B", exact: true }).first().boundingBox();
      expect(b!.y).toBeGreaterThan(a!.y + a!.height); await accessible(page);
      await page.evaluate(() => { document.documentElement.style.fontSize = ""; }); await page.setViewportSize({ width: 1280, height: 900 });
      for (const slot of [1, 3, 6]) {
        await page.getByLabel(`Rubric alignment · slot ${slot} (0–2)`, { exact: true }).selectOption("2");
        await page.getByLabel(`Evidence & reasoning · slot ${slot} (0–2)`, { exact: true }).selectOption("2");
        await page.getByLabel(`Clarity · slot ${slot} (0–1)`, { exact: true }).selectOption("1");
      }
      const save = page.getByRole("button", { name: "Save independent scores and unlock AI votes", exact: true });
      await save.focus(); await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { name: "Stage 2: AI Vote Comparison & Final Disposition", exact: true })).toBeVisible();
      await expect(page.locator(".judge-comparison-card")).toHaveCount(3);
      expect(await page.locator(".judge-comparison-card").first().evaluate((card) => getComputedStyle(card).backgroundColor)).toBe("rgb(238, 242, 255)");
      await page.reload();
      await expect(page.getByRole("heading", { name: /^Judge [12] · Slot/ })).toHaveCount(6);
      await expect(page.getByText("Owner Preliminary Scores", { exact: true })).toHaveCount(3);
      await expect(page.getByText("Judges agree on every criterion.", { exact: true })).toHaveCount(3);
      // The judge card owns the disclosure for its rationale.
      for (const job of jobs) await expect(page.getByText(`Rationale: ${job.rationale!.replace(/^DEMO - SYNTHETIC: /, "")}`, { exact: true }).first()).toBeVisible();
      await expect(page.getByText(/^Model version:/)).toHaveCount(6); await expect(page.getByText(/^Prompt version:/)).toHaveCount(6);
      await accessible(page);
      await page.setViewportSize({ width: 320, height: 740 }); await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await accessible(page);
      await page.evaluate(() => { document.documentElement.style.fontSize = ""; }); await page.setViewportSize({ width: 1280, height: 900 });
      const finalize = page.getByRole("button", { name: "Finalize owner review", exact: true });
      const rationale = page.getByRole("textbox", { name: "Written adjudication rationale (required)", exact: true });
      await finalize.click(); await expect(rationale).toBeFocused();
      expect((await db.reviewCase.findUniqueOrThrow({ where: { id: fixture.review.id } })).status).toBe("IN_REVIEW");
      await rationale.fill("   "); await finalize.click();
      const error = page.getByRole("form", { name: "Final owner disposition", exact: true }).getByRole("alert");
      await expect(error).toContainText("Enter a non-empty written adjudication rationale");
      await expect(error).toBeFocused();
      await accessible(page);
      await rationale.fill("DEMO - SYNTHETIC: The final owner criteria reflect independent rubric evaluation and specific evidence across all three written prompts.");
      await finalize.focus(); await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { name: "Finalized Owner Review", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Finalize owner review", exact: true })).toHaveCount(0);
      const finalized = await db.assessmentAttempt.findUniqueOrThrow({ where: { id: fixture.attempt.id } });
      expect(finalized.status).toBe("FINALIZED"); expect(finalized.finalScore?.toNumber()).toBe(total); expect(finalized.passed).toBe(passed);
      expect(await db.credential.count({ where: { attemptId: fixture.attempt.id } })).toBe(passed ? 1 : 0);
      await accessible(page); await page.getByRole("link", { name: "Return to reviewer console", exact: true }).click();
      await expect(page.getByRole("link", { name: `View finalized review ${fixture.attempt.id}`, exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: `Adjudicate ${fixture.attempt.id}`, exact: true })).toHaveCount(0);
      await candidate.goto(`/capstone/${fixture.attempt.id}`);
      await expect(candidate.getByRole("heading", { name: "Your Finalized Generalist Qualification Exam Result", exact: true })).toBeVisible();
      await expectNoFixtureSlugs(candidate);
      await expect(candidate.getByText(`${passed ? "Passed" : "Not yet passed"} · ${total.toFixed(2)} / 100`, { exact: true })).toBeVisible();
      await expect(candidate.getByText("5.00 / 5", { exact: true })).toBeVisible();
      for (const competency of ["G1", "G2", "G3", "G4", "G5", "G6"]) await expect(candidate.getByRole("link", { name: new RegExp(`^Practice Skill ${competency.slice(1)}:`) })).toHaveAttribute("href", `/practice?competency=${competency}`);
      const resultHtml = await candidate.content();
      for (const field of ["answerKeyJson", "allowedAlternativesJson", "ownerPreliminaryJson", "rawVoteJson", "gradingReasons"]) expect(resultHtml).not.toContain(field);
      for (const job of jobs) {
        expect(resultHtml).not.toContain(job.rationale!);
        expect(resultHtml).not.toContain(job.rationale!.replace("DEMO - SYNTHETIC: ", ""));
      }
      await accessible(candidate);
      await candidate.setViewportSize({ width: 320, height: 740 }); await candidate.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      expect(await candidate.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await accessible(candidate);
      await candidate.evaluate(() => { document.documentElement.style.fontSize = ""; }); await candidate.setViewportSize({ width: 1280, height: 900 });
      await candidate.goto("/dashboard");
      const dashboardReadiness = candidate.getByRole("region", { name: "Generalist Qualification Exam Readiness" });
      await expect(dashboardReadiness).not.toContainText(/\bForm\s+[AB]\b|unused scenario sets/i);
      await expect(dashboardReadiness).toContainText(`Latest score: ${total.toFixed(2)} / 100 · ${passed ? "Passed" : "Not yet passed"}.`);
      await expect(dashboardReadiness.getByRole("link", { name: "View Score and Feedback", exact: true })).toHaveAttribute("href", `/capstone/${fixture.attempt.id}`);
      await accessible(candidate);
      if (passed) {
        const credential = await db.credential.findUniqueOrThrow({ where: { attemptId: fixture.attempt.id } });
        expect(credential.publicShareEnabled).toBe(false);
        await expect(candidate.getByRole("heading", { name: "Your Earned Credentials", exact: true })).toBeVisible();
        await expectPageSyntheticDisclosure(candidate);
        await expect(candidate.getByText("Preliminary pilot credential · demonstration", { exact: true })).toBeVisible();
        const anonymous = await browser.newContext(); const verification = await anonymous.newPage();
        try {
          const verifyPath = `/verify/${credential.publicSlug}`;
          const privateResponse = await verification.goto(verifyPath);
          expect(privateResponse?.status()).toBe(404); expect(privateResponse?.headers()["cache-control"]).toContain("no-store");
          await expect(verification.getByRole("heading", { name: "Credential Unavailable", exact: true })).toBeVisible();
          const unavailable = await verification.locator("main").innerHTML();
          for (const unknown of [randomUUID(), "not-a-credential-code"]) {
            expect((await verification.goto(`/verify/${unknown}`))?.status()).toBe(404);
            expect(await verification.locator("main").innerHTML()).toBe(unavailable);
          }
          await accessible(verification, false);
          const enable = candidate.getByRole("button", { name: "Enable Public Verification", exact: true });
          await candidate.getByLabel("Public Display Name (Optional)", { exact: true }).fill("River Lane");
          await enable.focus(); await candidate.keyboard.press("Enter");
          await expect(candidate.getByRole("button", { name: "Disable Public Verification", exact: true })).toBeVisible();
          await candidate.context().grantPermissions(["clipboard-read", "clipboard-write"]);
          await candidate.getByRole("button", { name: "Copy Verification Link" }).click();
          await expect(candidate.getByText("Verification link copied.")).toBeVisible();
          const url = new URL(verifyPath, candidate.url()).href;
          expect(await candidate.evaluate(() => navigator.clipboard.readText())).toBe(url);
          const linkedin = new URL((await candidate.getByRole("link", { name: "Add to LinkedIn" }).getAttribute("href"))!);
          expect(linkedin.searchParams.get("certUrl")).toBe(url);
          await verification.goto(verifyPath);
          await expect(verification.getByText("River Lane", { exact: true })).toBeVisible();
          const imageUrl = (await verification.locator('meta[property="og:image"]').getAttribute("content"))!;
          const preview = await verification.request.get(imageUrl);
          expect(preview.status()).toBe(200);
          expect(preview.headers()["content-type"]).toContain("image/png");
          expect((await preview.body()).subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
          for (const colorScheme of ["light", "dark"] as const) {
            await verification.emulateMedia({ colorScheme });
            await expect(verification.locator("html")).toHaveAttribute("data-theme", colorScheme);
            await accessible(verification);
          }
          await expect(verification.getByRole("heading", { name: "Verification & Provenance", exact: true })).toBeVisible();
          await expect(verification.getByText("PRELIMINARY PILOT CREDENTIAL", { exact: true })).toBeVisible();
          await expect(verification.locator(".certificate-competencies li")).toHaveCount(6);
          await expect(verification.getByRole("complementary", { name: "Credential Scope" })).toContainText("Synthetic example");
          expect((await verification.locator(".verification-certificate").boundingBox())!.width).toBeGreaterThan(850);
          const competencies = verification.getByRole("region", { name: "Verified Competencies" });
          const provenance = verification.getByRole("region", { name: "Verification & Provenance" });
          expect((await competencies.boundingBox())!.y).toBe((await provenance.boundingBox())!.y);
          await anonymous.grantPermissions(["clipboard-read", "clipboard-write"]);
          const copyCode = verification.getByRole("button", { name: "Copy code", exact: true });
          await copyCode.focus();
          await verification.keyboard.press("Enter");
          await expect(verification.getByRole("status")).toHaveText("Verification code copied.");
          expect(await verification.evaluate(() => navigator.clipboard.readText())).toBe(credential.publicSlug);
          await expect(verification.locator(".verification-certificate")).toHaveCSS("border-top-width", "5px");
          await expect(verification.getByText(/skills listed are specific to RaterReady/)).toBeVisible();
          await expect(verification.getByText(/unproctored browser-based assessment/)).toBeVisible();
          await expect(verification.getByText(/third-party AI lab or platform endorsement, proctored identity verification, or guaranteed employment/)).toBeVisible();
          const publicHtml = await verification.content();
          for (const hidden of ["Marcus Vance", "Michael Anthony Sprague", fixture.attempt.id, credential.id, "answerKeyJson", "rationale", "candidateId"]) expect(publicHtml).not.toContain(hidden);
          await accessible(verification);
          for (const width of [1024, 900, 768, 640]) {
            await verification.setViewportSize({ width, height: 900 });
            expect(await verification.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
            await accessible(verification);
          }
          await verification.setViewportSize({ width: 1280, height: 900 });
          await verification.locator(".verification-certificate").screenshot({ path: test.info().outputPath("public-pilot-certificate.png") });
          await verification.setViewportSize({ width: 320, height: 740 }); await verification.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
          expect(await verification.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await accessible(verification);
          expect((await provenance.boundingBox())!.y).toBeGreaterThan((await competencies.boundingBox())!.y);
          await candidate.getByRole("button", { name: "Disable Public Verification", exact: true }).click();
          await expect(candidate.getByRole("button", { name: "Enable Public Verification", exact: true })).toBeVisible();
          await verification.reload(); expect(await verification.locator("main").innerHTML()).toBe(unavailable);
          await candidate.getByRole("button", { name: "Enable Public Verification", exact: true }).click();
          await expect(candidate.getByRole("button", { name: "Disable Public Verification", exact: true })).toBeVisible();
          await page.goto("/admin");
          const inventory = page.getByRole("listitem").filter({ has: page.getByRole("form", { name: `Lifecycle controls ${credential.publicSlug}`, exact: true }) });
          const status = inventory.getByLabel("Credential lifecycle status", { exact: true });
          const reason = inventory.getByRole("textbox", { name: "Written lifecycle reason (required)", exact: true });
          const save = inventory.getByRole("button", { name: "Save credential status", exact: true });
          await status.selectOption("SUSPENDED"); await save.click(); await expect(reason).toBeFocused();
          await reason.fill("   "); await save.click();
          await expect(inventory.getByRole("status")).toContainText("non-empty written reason");
          for (const next of ["SUSPENDED", "ACTIVE", "REVOKED", "ACTIVE"] as const) {
            await status.selectOption(next); await reason.fill(`DEMO - SYNTHETIC: owner lifecycle reason for ${next}.`); await save.click();
            await expect.poll(async () => (await db.credential.findUniqueOrThrow({ where: { id: credential.id } })).status).toBe(next);
            expect((await verification.reload())?.status()).toBe(next === "ACTIVE" ? 200 : 404);
            if (next === "REVOKED") expect((await verification.request.get(imageUrl)).status()).toBe(404);
            if (next === "ACTIVE") await expect(verification.getByRole("heading", { name: "Verification & Provenance", exact: true })).toBeVisible();
            else expect(await verification.locator("main").innerHTML()).toBe(unavailable);
          }
          await accessible(page);
          await candidate.reload(); await candidate.getByRole("button", { name: "Disable Public Verification", exact: true }).click();
          await expect(candidate.getByRole("button", { name: "Enable Public Verification", exact: true })).toBeVisible();
          await verification.reload(); expect(await verification.locator("main").innerHTML()).toBe(unavailable);
          expect(await db.credential.count({ where: { attemptId: fixture.attempt.id } })).toBe(1);
          const lifecycle = await db.auditEvent.findMany({ where: { targetId: credential.id, action: "CREDENTIAL_STATUS_CHANGED" } });
          expect(lifecycle).toHaveLength(4);
          expect(lifecycle.every((a) => (a.metadataJson as { reason: string }).reason.includes("owner lifecycle reason"))).toBe(true);
          expect(await db.auditEvent.count({ where: { targetId: credential.id, action: "CREDENTIAL_SHARING_CHANGED" } })).toBe(4);
        } finally { await anonymous.close(); }
      }
      await candidate.goto("/capstone");
      await expect(candidate.getByRole("heading", { name: passed ? "You've Passed the Exam" : "Your Next Attempt Opens Soon", exact: true })).toBeVisible();
      await accessible(candidate);
      if (!passed) {
        const practice = candidate.getByRole("link", { name: "Open Generalist Practice" });
        await expect(practice).toHaveAttribute("href", "/practice");
        await expect(candidate.getByRole("main")).not.toContainText(/\bForm\s+[AB]\b|unused scenario sets/i);
        await expect(candidate.getByText("Latest finalized score · 84.00 / 100.")).toBeVisible();
        await expectSyntheticLayoutInThemes(candidate, practice);
        await practice.focus();
        await candidate.keyboard.press("Enter");
        await expect(candidate).toHaveURL(/\/practice(?:\?|$)/);
        await candidate.goto("/opportunities");
        await expect(candidate.getByRole("heading", { name: "Unlock Your Opportunity Queue", exact: true })).toBeVisible();
        await expect(progress.locator('[aria-current="step"]')).toContainText("Qualification Exam");
        expect(await candidate.content()).not.toContain("app.dataannotation.tech"); await accessible(candidate);
        await candidate.goto("/opportunities/referral-demo");
        await expect(candidate.getByRole("heading", { name: "Opportunity Queue Locked", exact: true })).toBeVisible();
        await candidate.goto(`/capstone/${fixture.attempt.id}`);
        await candidate.getByLabel("Grading concern", { exact: true }).selectOption("FACTUAL_VERIFICATION");
        await candidate.getByRole("textbox", { name: "Appeal reason and evidence note", exact: true }).fill("DEMO - SYNTHETIC: Please recheck how the supplied evidence affected the category score.");
        await candidate.getByRole("button", { name: "Submit grading appeal", exact: true }).click();
        await expect(candidate.getByText("Your open appeal is recorded. A duplicate open appeal cannot be created for this attempt.", { exact: true })).toBeVisible();
        await expect(candidate.getByRole("button", { name: "Submit grading appeal", exact: true })).toHaveCount(0);
        const open = await db.assessmentAppeal.findFirstOrThrow({ where: { attemptId: fixture.attempt.id, status: "OPEN" } });
        await expect(candidate.getByText(/three business days/)).toBeVisible(); await accessible(candidate);
        expect((await candidate.goto(`/admin/appeals/${open.publicReference}`))?.status()).toBe(403);
        await page.goto("/admin"); await page.getByRole("link", { name: `Inspect appeal ${open.publicReference}`, exact: true }).click();
        await expect(page.getByRole("heading", { name: "Candidate Appeal Evidence", exact: true })).toBeVisible();
        const rationale = page.getByRole("textbox", { name: "Written appeal disposition rationale (required)", exact: true });
        await page.getByRole("button", { name: "Resolve appeal", exact: true }).click(); await expect(rationale).toBeFocused();
        await rationale.fill("   "); await page.getByRole("button", { name: "Resolve appeal", exact: true }).click();
        await expect(page.getByRole("form", { name: "Resolve grading appeal", exact: true }).getByRole("alert")).toContainText("non-empty rationale");
        await rationale.fill("DEMO - SYNTHETIC: original rubric and evidence support the current grade.");
        await page.getByRole("button", { name: "Resolve appeal", exact: true }).click();
        await expect(page.getByText("Disposition: Grade upheld", { exact: true })).toBeVisible(); await accessible(page);
        await candidate.goto(`/capstone/${fixture.attempt.id}`);
        await expect(candidate.getByText("Disposition: Grade upheld", { exact: true })).toBeVisible();
        await expect(candidate.getByText("Owner disposition rationale: original rubric and evidence support the current grade.", { exact: true })).toBeVisible();
        await candidate.getByLabel("Grading concern", { exact: true }).selectOption("FACTUAL_VERIFICATION");
        await candidate.getByRole("textbox", { name: "Appeal reason and evidence note", exact: true }).fill("DEMO - SYNTHETIC: Additional evidence supports a one-point category correction.");
        await candidate.getByRole("button", { name: "Submit grading appeal", exact: true }).click();
        await expect(candidate.getByText("Your open appeal is recorded. A duplicate open appeal cannot be created for this attempt.", { exact: true })).toBeVisible();
        await expect(candidate.getByRole("button", { name: "Submit grading appeal", exact: true })).toHaveCount(0);
        const revision = await db.assessmentAppeal.findFirstOrThrow({ where: { attemptId: fixture.attempt.id, status: "OPEN" } });
        await page.goto(`/admin/appeals/${revision.publicReference}`);
        await page.getByLabel("Appeal disposition", { exact: true }).selectOption("ADJUSTED");
        await page.getByLabel("Evaluation judgment points (0–40)", { exact: true }).fill("40");
        await page.getByLabel("Rubric application points (0–30)", { exact: true }).fill("30");
        await page.getByLabel("Factual verification points (0–25)", { exact: true }).fill("10");
        await page.getByRole("textbox", { name: "Written appeal disposition rationale (required)", exact: true }).fill("DEMO - SYNTHETIC: reviewed evidence supports the corrected category points.");
        await accessible(page);
        await page.setViewportSize({ width: 320, height: 740 }); await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await accessible(page);
        await page.evaluate(() => { document.documentElement.style.fontSize = ""; }); await page.setViewportSize({ width: 1280, height: 900 });
        await page.getByRole("button", { name: "Resolve appeal", exact: true }).click();
        await expect(page.getByText("Disposition: Score adjusted", { exact: true })).toBeVisible();
        await candidate.reload();
        await expect(candidate.getByText("Passed · 85.00 / 100", { exact: true })).toBeVisible();
        await expect(candidate.getByText(/Original finalized score: 84.00/)).toBeVisible();
        expect((await db.assessmentAttempt.findUniqueOrThrow({ where: { id: fixture.attempt.id } })).finalScore?.toNumber()).toBe(84);
        const issued = await db.credential.findUniqueOrThrow({ where: { attemptId: fixture.attempt.id } });
        expect(issued.publicShareEnabled).toBe(false);
        await candidate.goto("/dashboard");
        const opportunityAccess = candidate.getByRole("region", { name: "Remote Opportunity Access" });
        await expect(opportunityAccess.getByText("Your Opportunity Queue Is Open", { exact: true })).toBeVisible();
        await opportunityAccess.getByRole("link", { name: "Check Curated Opportunity Queue", exact: true }).click();
        await expect(candidate.getByRole("heading", { name: "Available Curated Listings", exact: true })).toBeVisible();
        for (const text of ["Organization:", "Link type:", "Source attribution:", "Last verified:", "Eligibility notes:", "About These Links", "Permission note:", "Referral disclosure:"])
          expect((await candidate.getByRole("main").innerText()).includes(text)).toBe(true);
        expect(await candidate.content()).not.toMatch(/NO_FORMAL_PARTNERSHIP|example\.org/);
        await expect(candidate.getByRole("link", { name: "Open direct public application (external)", exact: true })).toHaveAttribute("href", "https://app.dataannotation.tech/users/sign_up");
        await accessible(candidate);
        await candidate.setViewportSize({ width: 320, height: 740 }); await candidate.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
        expect(await candidate.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await accessible(candidate);
        await candidate.evaluate(() => { document.documentElement.style.fontSize = ""; }); await candidate.setViewportSize({ width: 1280, height: 900 });
        await candidate.getByRole("link", { name: "Preview synthetic personal referral", exact: true }).click();
        await expect(candidate.getByText(/permission is simulated/)).toBeVisible();
        await expect(candidate.getByText(/No real referrer receives compensation/)).toBeVisible(); await accessible(candidate);
        await page.goto("/admin");
        const lifecycle = page.getByRole("form", { name: `Lifecycle controls ${issued.publicSlug}`, exact: true });
        await lifecycle.getByLabel("Credential lifecycle status", { exact: true }).selectOption("SUSPENDED");
        await lifecycle.getByLabel("Written lifecycle reason (required)", { exact: true }).fill("DEMO - SYNTHETIC: opportunity gate restriction check.");
        await lifecycle.getByRole("button", { name: "Save credential status", exact: true }).click();
        await expect.poll(async () => (await db.credential.findUniqueOrThrow({ where: { id: issued.id } })).status).toBe("SUSPENDED");
        await candidate.goto("/opportunities");
        await expect(candidate.getByRole("heading", { name: "Unlock Your Opportunity Queue", exact: true })).toBeVisible();
        await expect(progress.locator('[aria-current="step"]')).toContainText("Queue Unlocked");
        await expect(candidate.getByText(/The queue opens when your credential is active/)).toBeVisible();
        await lifecycle.getByLabel("Credential lifecycle status", { exact: true }).selectOption("ACTIVE");
        await lifecycle.getByLabel("Written lifecycle reason (required)", { exact: true }).fill("DEMO - SYNTHETIC: gate reinstatement check.");
        await lifecycle.getByRole("button", { name: "Save credential status", exact: true }).click();
        await expect.poll(async () => (await db.credential.findUniqueOrThrow({ where: { id: issued.id } })).status).toBe("ACTIVE");
        const listing = await db.opportunityListing.findUniqueOrThrow({ where: { code: "demo-permitted-personal-referral" } });
        try {
          const listingSummary = page.getByRole("region", { name: "Synthetic Examples" }).locator("summary", { hasText: "Remote response-review contributor" });
          await listingSummary.press("Enter");
          const curation = page.getByRole("form", { name: `Opportunity curation ${listing.code}`, exact: true });
          const saveListing = curation.getByRole("button", { name: "Save Remote response-review contributor — personal referral example", exact: true });
          const date = curation.getByLabel("Example check date (UTC calendar date)", { exact: true });
          await expect(date).toHaveAccessibleDescription(/Use the date you checked this example/);
          await curation.getByLabel("Listing availability", { exact: true }).selectOption("false");
          await saveListing.click();
          await expect.poll(async () => (await db.opportunityListing.findUniqueOrThrow({ where: { code: listing.code } })).active).toBe(false);
          await expect(curation.getByRole("status")).toHaveText("Saved");
          await expect(curation.getByLabel("Listing availability", { exact: true })).toHaveValue("false");
          await page.reload();
          await listingSummary.press("Enter");
          await expect(curation.getByLabel("Listing availability", { exact: true })).toHaveValue("false");
          await expect(date).toHaveValue(listing.lastVerifiedAt.toISOString().slice(0, 10));
          await candidate.reload(); await expect(candidate.getByRole("heading", { name: "Available Curated Listings", exact: true })).toBeVisible();
          await expect(candidate.getByRole("link", { name: "Preview synthetic personal referral", exact: true })).toHaveCount(0);
          await curation.getByLabel("Listing availability", { exact: true }).selectOption("true");
          await saveListing.click();
          await expect.poll(async () => (await db.opportunityListing.findUniqueOrThrow({ where: { code: listing.code } })).active).toBe(true);
          await expect(curation.getByRole("status")).toHaveText("Saved");
          await expect(curation.getByLabel("Listing availability", { exact: true })).toHaveValue("true");
          await page.reload();
          await listingSummary.press("Enter");
          await expect(curation.getByLabel("Listing availability", { exact: true })).toHaveValue("true");
          await candidate.reload();
          await expect(candidate.getByRole("link", { name: "Preview synthetic personal referral", exact: true })).toBeVisible();
          expect(await db.auditEvent.count({ where: { targetId: listing.id, action: "OPPORTUNITY_CURATION_CHANGED" } })).toBeGreaterThan(0);
        } finally { await db.opportunityListing.update({ where: { id: listing.id }, data: { active: listing.active, lastVerifiedAt: listing.lastVerifiedAt } }); }
        expect(await db.auditEvent.count({ where: { targetId: revision.id, action: "GRADING_APPEAL_RESOLVED" } })).toBe(1);
      }
    } finally { await candidateContext.close(); if (id) await clearCapstones(db, id); await db.$disconnect(); }
  });
}
